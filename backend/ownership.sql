-- Preserve all legacy projects, but do not automatically assign them to a user.
BEGIN;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id BIGINT;
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS projects_owner_name_uidx ON projects (owner_id, name);
CREATE INDEX IF NOT EXISTS projects_owner_created_idx ON projects (owner_id, created_at DESC);
COMMIT;
