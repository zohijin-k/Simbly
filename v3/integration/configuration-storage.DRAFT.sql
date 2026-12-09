-- DESIGN DRAFT ONLY. Not a Flyway migration; not applied by any script.
-- Before implementation: server-derived owner, session CSRF, payload/size limits,
-- parent ownership, optimistic concurrency, rollback and retention review.
-- Separate from component/BOM build_revisions: no fabricated component IDs.
CREATE TABLE configuration_record_draft (
  id uuid PRIMARY KEY,
  owner_ref text NOT NULL, -- derived by server from authenticated/guest session
  client_record_id text NOT NULL,
  parent_id uuid REFERENCES configuration_record_draft(id),
  schema_version text NOT NULL,
  payload jsonb NOT NULL,
  content_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(owner_ref, client_record_id, content_hash)
);
-- Payload rows are append-only. Archive state is a separate mutable projection.
CREATE TABLE configuration_archive_draft (
  record_id uuid PRIMARY KEY REFERENCES configuration_record_draft(id),
  archived_at timestamptz
);
-- Add immutable UPDATE/DELETE trigger, owner isolation and parent consistency
-- inside the eventual reviewed migration; this draft deliberately cannot deploy.
