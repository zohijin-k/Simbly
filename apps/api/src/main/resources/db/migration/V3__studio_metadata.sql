-- Removal from the workspace is archival; immutable historical records remain addressable.
ALTER TABLE builds ADD COLUMN archived boolean NOT NULL DEFAULT false;
ALTER TABLE build_branches ADD COLUMN archived boolean NOT NULL DEFAULT false;
CREATE TABLE revision_workspaces (
  revision_id uuid PRIMARY KEY REFERENCES build_revisions(id),
  payload jsonb NOT NULL
);
CREATE TRIGGER immutable_revision_workspace BEFORE UPDATE OR DELETE ON revision_workspaces FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE INDEX active_builds_idx ON builds(id) WHERE NOT archived;
