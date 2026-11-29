import { createHistory, saveHistory, listHistory } from './history.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

const exec = promisify(execFile);
const image = 'node:24-alpine';
let active = false;
const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(path|pathext|systemroot|windir|comspec|home|userprofile|homedrive|homepath|appdata|localappdata|temp|tmp|lang|lc_all|programfiles|programfiles\(x86\))$/i.test(key)));
const gitEnv = { ...safeEnv, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_COUNT: '0' };
const run = (program, args, timeout, env = safeEnv) => exec(program, args, { timeout, maxBuffer: 1024 * 1024, windowsHide: true, env });

// This fixed worker copies static assets only. It never executes repository code.
function copyStatic(source, target) {
  const fs = require('node:fs');
  const p = require('node:path');
  const extensions = new Set('html htm css js mjs json webmanifest png jpg jpeg gif svg webp avif ico bmp woff woff2 ttf otf eot pdf mp4 webm mp3 ogg wav txt xml'.split(' '));
  const skip = new Set(['node_modules', 'readme.txt', 'license.txt', 'package.json', 'package-lock.json', 'tsconfig.json', 'composer.json']);
  let count = 0, bytes = 0, scanned = 0;
  function walk(dir, dest, depth = 0) {
    if (depth > 30) throw new Error('Directory nesting limit exceeded');
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (++scanned > 20000) throw new Error('Source file count limit exceeded');
      if (entry.name.startsWith('.') || skip.has(entry.name.toLowerCase())) continue;
      const from = p.join(dir, entry.name), to = p.join(dest, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Symbolic links are not supported');
      if (entry.isDirectory()) { fs.mkdirSync(to, { recursive: true }); walk(from, to, depth + 1); }
      else if (entry.isFile() && extensions.has(p.extname(entry.name).slice(1).toLowerCase())) {
        const size = fs.statSync(from).size;
        if (++count > 5000 || (bytes += size) > 100 * 1024 * 1024) throw new Error('Static artifact size or file count limit exceeded');
        fs.copyFileSync(from, to);
      }
    }
  }
  const root = fs.lstatSync(source, { throwIfNoEntry: false });
  if (!root?.isDirectory() || root.isSymbolicLink()) throw new Error('Invalid artifact source directory');
  const index = fs.lstatSync(p.join(source, 'index.html'), { throwIfNoEntry: false });
  if (!index?.isFile() || index.isSymbolicLink() || index.size === 0) throw new Error('A non-empty root index.html is required');
  walk(source, target);
  if (!fs.existsSync(p.join(target, 'index.html'))) throw new Error('index.html missing from artifact');
  console.log(JSON.stringify({ count, bytes }));
}
export const workerScript = `(${copyStatic.toString()})(process.argv[1], process.argv[2]);`;
export function listBuilds(owner) {
  return listHistory('build', owner);
}
export function isBuilding() { return active; }
// The React source is copied into a disposable Docker volume before any npm command runs.
function prepareVite(source, target) {
  const fs = require('node:fs');
  const p = require('node:path');
  let count = 0, bytes = 0;
  const skip = new Set(['node_modules', 'dist', 'coverage']);
  function walk(dir, dest, depth = 0) {
    if (depth > 30) throw new Error('Source nesting limit exceeded');
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (++count > 20000) throw new Error('Source entry limit exceeded');
      if (entry.name.startsWith('.') || skip.has(entry.name.toLowerCase())) continue;
      const from = p.join(dir, entry.name), to = p.join(dest, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Source symbolic links are not supported');
      if (entry.isDirectory()) {
        fs.mkdirSync(to, { mode: 0o755 }); walk(from, to, depth + 1);
      } else if (entry.isFile()) {
        if ((bytes += fs.statSync(from).size) > 100 * 1024 * 1024) throw new Error('Source size limit exceeded');
        fs.copyFileSync(from, to);
        fs.chmodSync(to, 0o644);
      } else throw new Error('Unsupported source entry');
      fs.chownSync(to, 1000, 1000);
    }
  }
  walk(source, target);
  for (const name of ['package.json', 'package-lock.json']) {
    if (!fs.lstatSync(p.join(target, name), { throwIfNoEntry: false })?.isFile()) throw new Error(`${name} is required`);
  }
  const pkg = JSON.parse(fs.readFileSync(p.join(target, 'package.json'), 'utf8'));
  if (pkg.scripts?.build !== 'vite build') throw new Error('This prototype requires the standard build script: vite build');
  fs.chownSync(target, 1000, 1000);
}
export const prepareViteScript = `(${prepareVite.toString()})(process.argv[1], process.argv[2]);`;

export function validateBuild(project, repo) {
  const isVite = project.framework === 'vite';
  const trusted = (isVite ? process.env.DEPLOYX_TRUSTED_VITE_REPOSITORY : process.env.DEPLOYX_TRUSTED_REPOSITORY)?.trim();
  const trustedBranch = (isVite ? process.env.DEPLOYX_TRUSTED_VITE_BRANCH : process.env.DEPLOYX_TRUSTED_BRANCH) || 'main';
  if (!trusted || repo.private !== false || project.repository.toLowerCase() !== trusted.toLowerCase() || repo.url.toLowerCase() !== trusted.toLowerCase() || project.branch !== trustedBranch) return 'Only the configured trusted public repository and branch for this framework can be built.';
  if (isVite) {
    if (project.install !== 'npm ci' || project.build !== 'npm run build' || project.output !== 'dist') return 'React / Vite requires npm ci, npm run build and output directory dist.';
  } else if (project.framework !== 'static' || project.install || project.build || project.output !== '.') return 'Static HTML/CSS/JS requires blank commands and output directory .';
  return null;
}
export async function startBuild(owner, project, repo, expectedCommit = null) {
  if (active) return null;
  const invalid = validateBuild(project, repo);
  if (invalid) throw new Error(invalid);
  active = true;
  const job = { id: randomUUID(), owner: String(owner), projectId: project.id, projectName: project.name, configUpdatedAt: new Date(project.updatedAt).toISOString(), status: 'building', logs: [], startedAt: new Date().toISOString(), artifact: null };
  try { await createHistory('build', job); }
  catch (error) { active = false; throw error; }
  const log = async message => {
    job.logs.push(`${new Date().toISOString()}  ${message}`);
    await saveHistory('build', job);
  };
  const worker = async () => {
    let workspace, artifact, containerName, volumeName;
    try {
      await log('Checking Docker image...');
      await run('docker', ['image', 'inspect', image], 15000);
      await log('Cloning authorized public repository...');
      workspace = await mkdtemp(path.join(tmpdir(), 'deployx-'));
      const source = path.join(workspace, 'source');
      await run('git', ['-c', 'credential.helper=', 'clone', '--depth=1', '--single-branch', '--no-recurse-submodules', '--branch', project.branch, '--', repo.url + '.git', source], 120000, gitEnv);
      const { stdout: commit } = await run('git', ['-C', source, 'rev-parse', 'HEAD'], 10000, gitEnv);
      job.commit = commit.trim();
      if (expectedCommit && job.commit !== expectedCommit) throw new Error("Branch advanced since webhook; refusing to build a different commit.");
      if (expectedCommit) await log("Triggered automatically by GitHub push.");
      await log(`Checked out ${job.commit.slice(0, 12)}.`);
      const root = path.join(homedir(), '.deployx-builds');
      await mkdir(root, { recursive: true });
      artifact = path.join(root, job.id);
      await mkdir(artifact);
      if ([source, artifact].some(p => p.includes(','))) throw new Error('Build paths must not contain commas');
      containerName = `deployx-build-${job.id}`;
      let stdout;
      if (project.framework === 'vite') {
        volumeName = `deployx-vite-${job.id}`;
        await run('docker', ['volume', 'create', volumeName], 15000);
        const workMount = `type=volume,source=${volumeName},target=/work,volume-nocopy`;
        const common = ['run', '--rm', '--name', containerName, '--pull=never', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--memory=1024m', '--memory-swap=1024m', '--cpus=1', '--pids-limit=128', '--tmpfs', '/tmp:rw,nosuid,nodev,size=256m,mode=1777'];
        await log('Preparing isolated React source volume...');
        await run('docker', [...common, '--network=none', '--cap-add=CHOWN', '--mount', workMount, '--mount', `type=bind,source=${source},target=/src,readonly`, image, 'node', '-e', prepareViteScript, '/src', '/work'], 120000);
        const npmArgs = [...common, '--user', '1000:1000', '--workdir', '/work', '--env', 'HOME=/tmp', '--env', 'CI=true', '--env', 'npm_config_cache=/tmp/npm-cache', '--mount', workMount];
        await log('Installing locked dependencies: npm ci (lifecycle scripts disabled)...');
        await run('docker', [...npmArgs, '--network=bridge', image, 'npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org/'], 300000);
        await log('Running npm run build in Docker (network disabled)...');
        await run('docker', [...npmArgs, '--network=none', image, 'npm', '--ignore-scripts', 'run', 'build'], 180000);
        await log('Verifying and exporting dist/ with a separate static worker...');
        ({ stdout } = await run('docker', [...common, '--network=none', '--mount', `${workMount},readonly`, '--mount', `type=bind,source=${artifact},target=/out`, image, 'node', '-e', workerScript, '/work/dist', '/out'], 120000));
      } else {
        await log('Running fixed static build worker in Docker (no network)...');
        ({ stdout } = await run('docker', ['run', '--rm', '--name', containerName, '--pull=never', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--memory=256m', '--cpus=1', '--pids-limit=64', '--mount', `type=bind,source=${source},target=/src,readonly`, '--mount', `type=bind,source=${artifact},target=/out`, image, 'node', '-e', workerScript, '/src', '/out'], 120000));
      }
      const result = JSON.parse(stdout.trim());
      job.artifact = job.id;
      job.files = result.count;
      job.bytes = result.bytes;
      await log(`Verified index.html and packaged ${result.count} files (${result.bytes} bytes).`);
      job.status = 'built';
      job.logs.push(`${new Date().toISOString()}  Build successful. Artifact is ready for cloud publishing.`);
    } catch (error) {
      job.status = 'failed';
      job.artifact = null;
      // No credentials are passed to subprocesses; bound diagnostics to avoid oversized responses.
      const details = String(error.stderr || error.stdout || error.message || 'Build failed').slice(0, 1800);
      job.logs.push(`${new Date().toISOString()}  Build failed: ${details}`);
      if (containerName) await run('docker', ['rm', '-f', containerName], 15000).catch(() => {});
      if (artifact) await rm(artifact, { recursive: true, force: true }).catch(() => {});
    } finally {
      if (volumeName) await run('docker', ['volume', 'rm', volumeName], 15000).catch(() => {});
      if (workspace) await rm(workspace, { recursive: true, force: true }).catch(() => {});
      job.finishedAt = new Date().toISOString();
      try { await saveHistory('build', job); }
      catch { console.error('Could not save final build history. Restart after restoring PostgreSQL connectivity.'); }
      finally { active = false; }
    }
  };
  void worker();
  return job.id;
}
