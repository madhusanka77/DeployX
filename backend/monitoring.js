import { performance } from 'node:perf_hooks';

// Local prototype: bounded, per-owner counters. No request bodies, URLs or credentials stored.
export function createRequestTracker({ limit = 100, now = () => new Date().toISOString(), clock = () => performance.now() } = {}) {
  const owners = new Map();
  function record(owner, elapsed, status) {
    const key = String(owner);
    let value = owners.get(key);
    if (!value) value = { since: now(), total: 0, errors: 0, elapsed: 0 };
    owners.delete(key);
    owners.set(key, value);
    if (owners.size > limit) owners.delete(owners.keys().next().value);
    value.total++;
    value.errors += status >= 400 ? 1 : 0;
    value.elapsed += Math.max(0, elapsed);
  }
  function middleware(req, res, next) {
    const owner = req.session?.user?.id;
    if (owner != null && !/^\/monitoring\/?$/i.test(req.path) && req.method !== 'OPTIONS') {
      const started = clock();
      res.once('finish', () => record(owner, clock() - started, res.statusCode));
    }
    next();
  }
  function snapshot(owner) {
    const v = owners.get(String(owner));
    return { since: v?.since ?? null, total: v?.total ?? 0, errors: v?.errors ?? 0,
      averageMs: v?.total ? Math.round(v.elapsed / v.total * 10) / 10 : null };
  }
  return { middleware, snapshot, record };
}

export const requestTracker = createRequestTracker();

// All aggregates are scoped to the authenticated owner's existing projects.
export const HISTORY_SQL = `WITH owned AS (
  SELECT id FROM projects WHERE owner_id=$1
), jobs AS (
  SELECT h.kind, h.status, h.started_at, h.finished_at,
    COALESCE(h.details->>'operation','') AS operation
  FROM deployment_history h JOIN owned p ON p.id=h.project_id WHERE h.owner_id=$1
), publications AS (
  SELECT * FROM jobs WHERE kind='publication' AND operation <> 'rollback'
), dates AS (
  SELECT ((NOW() AT TIME ZONE 'UTC')::date - n)::date AS day FROM generate_series(0,6) AS g(n)
), daily AS (
  SELECT (started_at AT TIME ZONE 'UTC')::date AS day,
    COUNT(*) FILTER (WHERE status='live') AS successful,
    COUNT(*) FILTER (WHERE status='failed') AS failed
  FROM publications WHERE started_at >= (((NOW() AT TIME ZONE 'UTC')::date - 6)::timestamp AT TIME ZONE 'UTC')
  GROUP BY 1
)
SELECT
  (SELECT COUNT(*) FROM owned) AS projects,
  (SELECT COUNT(*) FROM publications) AS deployments,
  (SELECT COUNT(*) FROM publications WHERE status='live') AS published,
  (SELECT COUNT(*) FROM publications WHERE status='failed') AS failed,
  (SELECT COUNT(*) FROM publications WHERE status='publishing') AS publishing,
  (SELECT COUNT(*) FROM jobs WHERE kind='build') AS builds,
  (SELECT COUNT(*) FROM jobs WHERE kind='build' AND status='built') AS built,
  (SELECT COUNT(*) FROM jobs WHERE kind='build' AND status='failed') AS build_failed,
  (SELECT COUNT(*) FROM jobs WHERE kind='build' AND status='building') AS building,
  (SELECT AVG(EXTRACT(EPOCH FROM (finished_at-started_at))) FROM jobs
    WHERE kind='build' AND status='built' AND finished_at >= started_at) AS average_build_seconds,
  (SELECT COUNT(*) FROM jobs WHERE kind='publication' AND operation='rollback' AND status='live') AS rollbacks,
  (SELECT MAX(finished_at) FROM jobs WHERE kind='build' AND status='built') AS last_build,
  (SELECT MAX(finished_at) FROM publications WHERE status='live') AS last_publication,
  (SELECT jsonb_agg(jsonb_build_object('date',to_char(d.day,'YYYY-MM-DD'),
    'successful',COALESCE(a.successful,0),'failed',COALESCE(a.failed,0)) ORDER BY d.day)
    FROM dates d LEFT JOIN daily a ON a.day=d.day) AS activity`;

export const AUTO_SQL = `SELECT
  COUNT(*) FILTER (WHERE w.status='queued') AS queued,
  COUNT(*) FILTER (WHERE w.status='running') AS running,
  COUNT(*) FILTER (WHERE w.status='succeeded') AS succeeded,
  COUNT(*) FILTER (WHERE w.status='failed') AS failed,
  MAX(w.finished_at) FILTER (WHERE w.status='succeeded' AND w.message ~ '^Published; Jenkins #[0-9]+ SUCCESS$') AS last_jenkins_publication
  FROM webhook_jobs w JOIN projects p ON p.id=w.project_id WHERE p.owner_id=$1`;

export async function getMonitoring(pool, owner, { tracker = requestTracker, cloudReady = false, env = process.env } = {}) {
  if (owner == null) throw new Error('Authentication required');
  const { rows: [r] } = await pool.query(HISTORY_SQL, [owner]);
  const count = key => Number(r[key]);
  const successful = count('published'), failed = count('failed');
  const autoEnabled = env.DEPLOYX_AUTO_DEPLOY === 'true';
  let auto = null;
  if (autoEnabled) {
    const { rows: [a] } = await pool.query(AUTO_SQL, [owner]);
    auto = { queued: Number(a.queued), running: Number(a.running), succeeded: Number(a.succeeded), failed: Number(a.failed), lastJenkinsPublication: a.last_jenkins_publication };
  }
  const jenkinsConfigured = ['http://127.0.0.1:8080','http://localhost:8080'].includes(env.JENKINS_URL?.replace(/\/+$/, '')) && Boolean(env.JENKINS_USERNAME && env.JENKINS_API_TOKEN && env.JENKINS_JOB_NAME === 'DeployX-CI-CD');
  return {
    sampledAt: new Date().toISOString(),
    projects: count('projects'),
    deployments: { total: count('deployments'), successful, failed, publishing: count('publishing'),
      successRate: successful + failed ? Math.round(successful / (successful + failed) * 1000) / 10 : null,
      rollbacks: count('rollbacks') },
    builds: { total: count('builds'), successful: count('built'), failed: count('build_failed'), running: count('building'),
      averageSeconds: r.average_build_seconds == null ? null : Math.round(Number(r.average_build_seconds) * 10) / 10 },
    activity: r.activity,
    auto,
    requests: tracker.snapshot(owner),
    process: { uptimeSeconds: Math.floor(process.uptime()), memoryMiB: Math.round(process.memoryUsage().rss / 1048576 * 10) / 10 },
    services: { api: 'reachable', database: 'query succeeded', jenkinsConfigured, cloudConfigured: Boolean(cloudReady), autoEnabled,
      lastBuild: r.last_build, lastPublication: r.last_publication }
  };
}
