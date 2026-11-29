BEGIN;
CREATE TABLE IF NOT EXISTS deployment_history (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    owner_id BIGINT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('build', 'publication')),
    status TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    details JSONB NOT NULL,
    CHECK ((kind = 'build' AND status IN ('building','built','failed')) OR
           (kind = 'publication' AND status IN ('publishing','live','failed')))
);
CREATE INDEX IF NOT EXISTS deployx_history_owner_kind_time_idx
    ON deployment_history (owner_id, kind, started_at DESC);
CREATE INDEX IF NOT EXISTS deployx_history_project_idx ON deployment_history (project_id);
COMMIT;
