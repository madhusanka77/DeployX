import { runJenkinsGate } from './jenkins-engine.js';
import express from 'express';
import pool from './db.js';
import { getInstallations, getRepositories } from './github.js';
import { startBuild, validateBuild, isBuilding, listBuilds } from './build-engine.js';
import { startPublication, isPublishing, cloudConfigured, listPublications } from './cloud-engine.js';
import { validSignature, matchesPush, uuidPattern } from './webhook-validation.js';
import { setTimeout as sleep } from 'node:timers/promises';
let running = false;
export const isAutoRunning = () => running;
const columns = `id, owner_id, name, repository, branch, framework, install_command AS install,
  build_command AS build, output_directory AS output, updated_at AS "updatedAt"`;

export async function startAutoDeploy() {
  if (process.env.DEPLOYX_AUTO_DEPLOY !== 'true') return;
  const config = {
    secret: process.env.GITHUB_WEBHOOK_SECRET || '',
    projectId: process.env.DEPLOYX_AUTO_PROJECT_ID || '',
    installationId: process.env.DEPLOYX_AUTO_INSTALLATION_ID || '',
    repository: process.env.DEPLOYX_TRUSTED_VITE_REPOSITORY || '',
    branch: process.env.DEPLOYX_TRUSTED_VITE_BRANCH || 'main',
  };
  const port = Number(process.env.WEBHOOK_PORT || 5001);
  if (config.secret.length < 32 || !uuidPattern.test(config.projectId) || !/^\d+$/.test(config.installationId) ||
      !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(config.repository) || !Number.isInteger(port) || port < 1024 || port > 65535 || port === Number(process.env.PORT || 5000)) {
    throw new Error('Invalid auto-deploy configuration; check webhook environment variables.');
  }
  // One local backend instance; interrupted work needs explicit review, not automatic retry.
  await pool.query("UPDATE webhook_jobs SET status='failed', finished_at=NOW(), message='Backend restarted during automatic deployment' WHERE status='running'");
  const project = async () => {
    const { rows } = await pool.query(`SELECT ${columns} FROM projects WHERE id=$1 AND owner_id IS NOT NULL`, [config.projectId]);
    const p = rows[0];
    if (!p || p.framework !== 'vite' || p.repository.toLowerCase() !== config.repository.toLowerCase() || p.branch !== config.branch) throw new Error('Auto-deploy project configuration no longer matches');
    return p;
  };
  const authorizedRepo = async (p, event) => {
    const installations = await getInstallations();
    const installation = installations.find(i => String(i.id) === config.installationId);
    if (!installation || installation.suspended_at || String(installation.account?.id) !== String(p.owner_id) || installation.account?.type !== 'User') throw new Error('GitHub installation owner or authorization no longer matches');
    const repos = await getRepositories(installation.id);
    const repo = repos.find(r => String(r.id) === String(event.repository_id) && r.url.toLowerCase() === config.repository.toLowerCase());
    if (!repo || validateBuild(p, repo)) throw new Error('Trusted repository access or build configuration no longer matches');
    return repo;
  };
  const waitFor = async (list, owner, id, active) => {
    // The existing engines persist their terminal state before clearing their active flags.
    while (active()) await sleep(1500);
    const result = (await list(owner)).find(job => job.id === id);
    if (!result) throw new Error('Job history is unavailable');
    return result;
  };
  const tick = async () => {
    if (running || isBuilding() || isPublishing()) return;
    running = true;
    let event;
    try {
      const result = await pool.query(`UPDATE webhook_jobs SET status='running' WHERE delivery_id=(
        SELECT delivery_id FROM webhook_jobs WHERE status='queued' ORDER BY received_at, delivery_id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) RETURNING *`);
      event = result.rows[0];
      if (!event) return;
      if (event.project_id !== config.projectId || String(event.installation_id) !== config.installationId) throw new Error('Queued event is outside the current auto-deploy configuration');
      const p = await project();
      const repo = await authorizedRepo(p, event);
      if (!cloudConfigured()) throw new Error('Cloudflare credentials missing');
      console.log('[AutoDeploy] Jenkins validation requested:', event.commit_sha.slice(0,12));
      const gate = await runJenkinsGate(event.commit_sha);
      await pool.query("UPDATE webhook_jobs SET message=$2 WHERE delivery_id=$1", [event.delivery_id, `Jenkins #${gate.number} SUCCESS; starting build`]);
      console.log('[AutoDeploy] Jenkins gate passed:', gate.number);
      // Re-check authorization/configuration after the potentially long gate.
      const checked = await project();
      if (String(checked.owner_id) !== String(p.owner_id) || new Date(checked.updatedAt).toISOString() !== new Date(p.updatedAt).toISOString()) throw new Error('Project configuration changed during Jenkins validation');
      await authorizedRepo(checked, event);
      console.log('[AutoDeploy] Build requested:', event.commit_sha.slice(0,12));
      const buildId = await startBuild(p.owner_id, p, repo, event.commit_sha);
      if (!buildId) throw new Error('Build engine busy');
      const build = await waitFor(listBuilds, p.owner_id, buildId, isBuilding);
      if (build.status !== 'built' || build.commit !== event.commit_sha) throw new Error('Automatic build failed or branch advanced; see Build Logs');
      const current = await project();
      if (String(current.owner_id) !== String(p.owner_id) || new Date(current.updatedAt).toISOString() !== build.configUpdatedAt) throw new Error('Project configuration changed during build');
      await authorizedRepo(current, event);
      const publicationId = await startPublication(p.owner_id, current, build);
      if (!publicationId) throw new Error('Publishing engine busy');
      const publication = await waitFor(listPublications, p.owner_id, publicationId, isPublishing);
      if (publication.status !== 'live') throw new Error('Automatic publishing failed; see Deployments');
      await pool.query("UPDATE webhook_jobs SET status='succeeded', finished_at=NOW(), message=$2 WHERE delivery_id=$1", [event.delivery_id, `Published; Jenkins #${gate.number} SUCCESS`]);
      console.log('[AutoDeploy] Production deployment successful:', event.commit_sha.slice(0,12));
    } catch (error) {
      // Do not log remote response bodies, tokens or command output here.
      const message = error.message?.match(/^(Jenkins gate|Auto-deploy|Queued event|GitHub installation|Trusted repository|Cloudflare credentials|Build engine|Job history|Automatic build|Project configuration|Publishing engine|Automatic publishing)/) ? error.message.slice(0,200) : 'Automatic deployment failed; check service connectivity and logs';
      console.error('[AutoDeploy]', message);
      if (event) await pool.query("UPDATE webhook_jobs SET status='failed', finished_at=NOW(), message=$2 WHERE delivery_id=$1", [event.delivery_id, message]).catch(() => console.error('[AutoDeploy] Could not save failure status'));
    } finally { running = false; }
  };
  await project(); // Fail early if configured project does not exist.
  const receiver = express();
  receiver.disable('x-powered-by');
  receiver.get('/health', (_req,res) => res.json({status:'ready'}));
  receiver.post('/webhooks/github', express.raw({type:'application/json', limit:'2mb', inflate:false}), async (req,res) => {
    if (!validSignature(config.secret, req.body, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    const eventName = req.get('x-github-event');
    if (eventName === 'ping') return res.sendStatus(200);
    if (eventName !== 'push') return res.sendStatus(204);
    const delivery = req.get('x-github-delivery');
    if (!uuidPattern.test(delivery || '')) return res.sendStatus(400);
    let payload;
    try { payload = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
    if (!matchesPush(payload, config)) return res.sendStatus(204);
    try {
      const result = await pool.query(`INSERT INTO webhook_jobs(delivery_id,project_id,installation_id,repository_id,commit_sha,status)
        VALUES($1,$2,$3,$4,$5,'queued') ON CONFLICT DO NOTHING`, [delivery,config.projectId,config.installationId,payload.repository.id,payload.after]);
      return res.status(202).json({status:result.rowCount ? 'queued' : 'duplicate'});
    } catch { return res.sendStatus(503); }
  });
  receiver.use((_req,res) => res.sendStatus(404));
  receiver.use((error,_req,res,_next) => res.sendStatus(error.status === 413 ? 413 : 400));
  await new Promise((resolve,reject) => { const server = receiver.listen(port,'127.0.0.1',resolve); server.once('error',reject); });
  setInterval(() => { void tick(); }, 2000);
  console.log(`GitHub webhook receiver ready: http://127.0.0.1:${port}/webhooks/github`);
}
