import pool from './db.js';

// Only trusted, server-generated job fields are persisted. No session tokens or secrets.
function publicJob(job) {
  const { owner, ...details } = job;
  return details;
}

export async function createHistory(kind, job) {
  const result = await pool.query(`INSERT INTO deployment_history
    (id, project_id, owner_id, kind, status, started_at, finished_at, details)
    SELECT $1::uuid, p.id, p.owner_id, $4::text, $5::text, $6::timestamptz, $7::timestamptz, $8::jsonb
    FROM projects p WHERE p.id=$2 AND p.owner_id=$3`,
  [job.id, job.projectId, job.owner, kind, job.status, job.startedAt,
    job.finishedAt || null, JSON.stringify(publicJob(job))]);
  if (result.rowCount !== 1) throw new Error('Project ownership could not be verified for history.');
}

export async function saveHistory(kind, job) {
  const result = await pool.query(`UPDATE deployment_history SET status=$4,
    finished_at=$5, details=$6::jsonb WHERE id=$1 AND owner_id=$2 AND kind=$3`,
  [job.id, job.owner, kind, job.status, job.finishedAt || null, JSON.stringify(publicJob(job))]);
  if (result.rowCount !== 1) throw new Error('History record unavailable.');
}

export async function listHistory(kind, owner) {
  const result = await pool.query(`SELECT h.details FROM deployment_history h
    JOIN projects p ON p.id=h.project_id AND p.owner_id=h.owner_id
    WHERE h.owner_id=$1 AND h.kind=$2 ORDER BY h.started_at DESC, h.id DESC`,
  [owner, kind]);
  return result.rows.map(row => row.details);
}

// Single local backend instance only. Interrupted jobs must never be advertised as successful.
export async function recoverHistory() {
  const now = new Date().toISOString();
  await pool.query(`UPDATE deployment_history SET status='failed', finished_at=$1::text::timestamptz,
    details=details || jsonb_build_object('status','failed','finishedAt',$1::text,
      'logs',COALESCE(details->'logs','[]'::jsonb) || jsonb_build_array($2::text))
    WHERE status IN ('building','publishing')`,
    [now, `${now}  Backend restarted before completion. Rebuild or check Cloudflare before retrying.`]);
}
