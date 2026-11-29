import { createHistory, saveHistory, listHistory } from './history.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { lstat, mkdtemp, rm, readdir, readFile, realpath } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const exec = promisify(execFile);
let active = false;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export const isPublishing = () => active;
export function listPublications(owner) {
  return listHistory('publication', owner);
}
export function cloudConfigured() {
  return /^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID || '') && Boolean(process.env.CLOUDFLARE_API_TOKEN);
}
async function cf(endpoint, method = 'GET', body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/pages/projects${endpoint}`, {
    method, headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' },
    ...(body ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    const error = new Error(`Cloudflare API request failed (HTTP ${response.status}; codes ${(data.errors || []).map(e => Number(e.code) || 'unknown').join(', ')}).`);
    error.status = response.status; throw error;
  }
  return data.result;
}
async function checkArtifact(artifact) {
  const root = await realpath(path.join(homedir(), '.deployx-builds'));
  const expected = path.join(root, artifact);
  if (!(await lstat(expected)).isDirectory() || await realpath(expected) !== expected) throw new Error('Invalid local artifact directory. Rebuild the project.');
  let count = 0, bytes = 0;
  async function walk(dir, depth = 0) {
    if (depth > 30) throw new Error('Artifact depth limit exceeded.');
    for (const entry of await readdir(dir, {withFileTypes: true})) {
      if (++count > 20000 || entry.isSymbolicLink()) throw new Error('Invalid artifact entry.');
      if (entry.name.startsWith('.') || /^(?:_worker\.js|functions|wrangler\.(?:jsonc?|toml)|_routes\.json)$/i.test(entry.name)) throw new Error('Artifact contains unsupported configuration or executable Pages Functions.');
      const item = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(item, depth + 1);
      else if (entry.isFile()) {
        const size = (await lstat(item)).size;
        if (size > 25 * 1024 * 1024 || (bytes += size) > 100 * 1024 * 1024) throw new Error('Artifact exceeds upload limits.');
      } else throw new Error('Unsupported artifact entry.');
    }
  }
  const index = await lstat(path.join(expected, 'index.html'));
  if (!index.isFile() || index.size === 0) throw new Error('Missing index.html. Rebuild the project.');
  await walk(expected);
  return expected;
}
async function runWrangler(artifact, name, commit) {
  // Run the installed CLI via Node, never via a shell or a repository script.
  const packageDir = fileURLToPath(new URL('./node_modules/wrangler/', import.meta.url));
  const pkg = JSON.parse(await readFile(path.join(packageDir, 'package.json'), 'utf8'));
  const bin = path.resolve(packageDir, typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.wrangler);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(path|pathext|systemroot|windir|comspec|home|userprofile|homedrive|homepath|appdata|localappdata|temp|tmp|lang|lc_all|programfiles|programfiles\(x86\))$/i.test(k)));
  Object.assign(env, { CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN, CI: 'true', WRANGLER_SEND_METRICS: 'false' });
  const cwd = await mkdtemp(path.join(tmpdir(), 'deployx-publish-'));
  try {
    await exec(process.execPath, [bin, 'pages', 'deploy', artifact, '--project-name', name, '--branch', 'main', '--commit-hash', commit], { cwd, env, timeout: 300000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
  } catch (error) {
    // Do not emit CLI stdout, stderr, or child-process objects containing credentials.
    throw new Error(error.killed ? 'Wrangler upload timed out. Check Cloudflare dashboard before retrying.' : 'Wrangler upload failed. Check Pages dashboard, token permissions and artifact limits.');
  } finally { await rm(cwd, {recursive:true, force:true}).catch(() => {}); }
}
export async function startPublication(owner, project, build) {
  if (active) return null;
  if (!cloudConfigured() || !uuid.test(project.id) || !uuid.test(build?.artifact || '') || !/^[a-f0-9]{40}$/i.test(build?.commit || '')) throw new Error('Cloud credentials or build artifact are unavailable.');
  active = true;
  // A stable unique name is derived from the database ID, not a user-supplied cloud target.
  const name = `deployx-${project.id.replaceAll('-', '')}`;
  const job = { id: randomUUID(), owner: String(owner), projectId: project.id, projectName: project.name, cloudProject: name, buildId: build.id, commit: build.commit, status: 'publishing', logs: [], startedAt: new Date().toISOString(), url: null };
  try { await createHistory('publication', job); }
  catch (error) { active = false; throw error; }
  const log = async message => {
    job.logs.push(`${new Date().toISOString()}  ${message}`);
    await saveHistory('publication', job);
  };
  void (async () => {
    try {
      await log('Checking verified static artifact...');
      const artifact = await checkArtifact(build.artifact);
      await log('Preparing Cloudflare Pages project...');
      const endpoint = `/${name}`;
      let remote;
      try { remote = await cf(endpoint); }
      catch (error) {
        if (error.status !== 404) throw error;
        remote = await cf('', 'POST', { name, production_branch: 'main' });
        await log('Created a new Direct Upload project.');
      }
      if (remote.name !== name || remote.source || remote.production_branch !== 'main') throw new Error('Cloud project configuration is not compatible with Direct Upload.');
      const oldId = remote.canonical_deployment?.id;
      await log('Uploading static files with Wrangler...');
      await runWrangler(artifact, name, build.commit);
      await log('Upload completed; verifying production deployment via Pages API...');
      for (let attempt = 0; attempt < 12; attempt++) {
        remote = await cf(endpoint);
        const current = remote.canonical_deployment;
        if (current?.id && current.id !== oldId && current.environment === 'production' && current.latest_stage?.status === 'success') {
          if (!/^[a-z0-9-]+\.pages\.dev$/i.test(remote.subdomain || '')) throw new Error('Cloudflare returned an unexpected production hostname.');
          job.url = `https://${remote.subdomain}`;
          job.deploymentId = current.id;
          job.status = 'live'; job.logs.push(`${new Date().toISOString()}  Production deployment successful.`); return;
        }
        await delay(3000);
      }
      throw new Error('Upload finished, but production deployment could not be verified. Check the Cloudflare dashboard before retrying.');
    } catch (error) { job.status = 'failed'; job.logs.push(`${new Date().toISOString()}  Publishing failed: ${String(error.message || 'Unknown error').slice(0, 400)}`); }
    finally {
      job.finishedAt = new Date().toISOString();
      try { await saveHistory('publication', job); }
      catch { console.error('Could not save final publication history. Restart after restoring PostgreSQL connectivity.'); }
      finally { active = false; }
    }
  })();
  return job.id;
}

// Restore an existing Cloudflare production deployment; never accept a raw cloud target from the browser.
export async function startRollback(owner, project, target) {
  if (active) return null;
  const name = `deployx-${project.id.replaceAll('-', '')}`;
  if (!cloudConfigured() || !uuid.test(project.id) || !uuid.test(target?.id || '') ||
      target.projectId !== project.id || target.cloudProject !== name || target.status !== 'live' ||
      !uuid.test(target.deploymentId || '') || !/^[a-f0-9]{40}$/i.test(target.commit || '')) {
    throw new Error('Rollback target is not a verified publication for this project.');
  }
  active = true;
  const job = { id: randomUUID(), owner: String(owner), projectId: project.id, projectName: project.name,
    cloudProject: name, buildId: target.buildId, commit: target.commit, operation: 'rollback',
    rollbackOf: target.id, targetDeploymentId: target.deploymentId, status: 'publishing', logs: [],
    startedAt: new Date().toISOString(), url: null };
  try { await createHistory('publication', job); }
  catch (error) { active = false; throw error; }
  const log = async message => {
    job.logs.push(`${new Date().toISOString()}  ${message}`);
    await saveHistory('publication', job);
  };
  void (async () => {
    try {
      const endpoint = `/${name}`;
      const deploymentEndpoint = `${endpoint}/deployments/${target.deploymentId}`;
      await log('Checking previous successful production deployment...');
      const remote = await cf(endpoint);
      if (remote.name !== name || remote.source || remote.production_branch !== 'main') throw new Error('Cloud project is not compatible with Direct Upload.');
      const previous = await cf(deploymentEndpoint);
      if (previous.id !== target.deploymentId || previous.project_name !== name ||
          previous.environment !== 'production' || previous.latest_stage?.status !== 'success') {
        throw new Error('Target is no longer an available successful production deployment.');
      }
      if (previous.deployment_trigger?.metadata?.commit_hash && previous.deployment_trigger.metadata.commit_hash !== target.commit) {
        throw new Error('Cloud deployment commit does not match saved history.');
      }
      if (remote.canonical_deployment?.id !== target.deploymentId) {
        await log('Requesting Cloudflare production rollback...');
        await cf(`${deploymentEndpoint}/rollback`, 'POST');
      } else { await log('Selected deployment is already the production version.'); }
      await log('Verifying restored production deployment...');
      for (let attempt = 0; attempt < 12; attempt++) {
        const currentProject = await cf(endpoint);
        const current = currentProject.canonical_deployment;
        if (current?.id === target.deploymentId && current.environment === 'production' && current.latest_stage?.status === 'success') {
          if (!/^[a-z0-9-]+\.pages\.dev$/i.test(currentProject.subdomain || '')) throw new Error('Unexpected production hostname.');
          job.url = `https://${currentProject.subdomain}`;
          job.deploymentId = current.id;
          job.status = 'live';
          job.logs.push(`${new Date().toISOString()}  Production rollback successful.`);
          return;
        }
        await delay(3000);
      }
      throw new Error('Rollback could not be verified. Check Cloudflare before retrying.');
    } catch (error) {
      job.status = 'failed';
      job.logs.push(`${new Date().toISOString()}  Rollback failed: ${String(error.message || 'Unknown error').slice(0, 400)}`);
    } finally {
      job.finishedAt = new Date().toISOString();
      try { await saveHistory('publication', job); }
      catch { console.error('Could not save final rollback history. Check Cloudflare and PostgreSQL.'); }
      finally { active = false; }
    }
  })();
  return job.id;
}
