BEGIN;
CREATE TABLE IF NOT EXISTS webhook_jobs (
  delivery_id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  installation_id BIGINT NOT NULL,
  repository_id BIGINT NOT NULL,
  commit_sha TEXT NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
  status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  message TEXT,
  UNIQUE(project_id, commit_sha)
);
CREATE INDEX IF NOT EXISTS webhook_jobs_queue_idx ON webhook_jobs(status, received_at);
COMMIT;
