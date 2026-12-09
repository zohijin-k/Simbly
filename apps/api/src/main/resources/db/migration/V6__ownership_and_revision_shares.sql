-- Existing local records stay quarantined; never assign them to the first login.
ALTER TABLE builds ADD COLUMN owner_key text NOT NULL DEFAULT 'legacy';
CREATE INDEX build_owner_idx ON builds(owner_key, archived, created_at DESC);
CREATE TABLE component_owners (component_id text PRIMARY KEY REFERENCES component_versions(id), owner_key text NOT NULL);
CREATE INDEX component_owner_idx ON component_owners(owner_key);
CREATE TABLE build_shares (
  token_hash text PRIMARY KEY,
  build_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  FOREIGN KEY(build_id,revision_id) REFERENCES build_revisions(build_id,id)
);
CREATE INDEX share_build_idx ON build_shares(build_id);
CREATE TABLE optimization_quotas (owner_key text NOT NULL, minute bigint NOT NULL, count integer NOT NULL, PRIMARY KEY(owner_key,minute));
