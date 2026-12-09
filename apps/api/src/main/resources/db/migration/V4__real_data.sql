-- Retain all immutable fixture records and triggers; allow separately versioned real records.
ALTER TABLE data_sources DROP CONSTRAINT data_sources_payload_check;
ALTER TABLE data_sources ADD CHECK (payload->>'dataClass' IN ('fixture','real'));
ALTER TABLE component_versions DROP CONSTRAINT component_versions_payload_check;
ALTER TABLE component_versions ADD CHECK (jsonb_typeof(payload->'isFixture')='boolean');
CREATE TABLE catalog_imports (dataset_version text PRIMARY KEY, imported_at timestamptz NOT NULL DEFAULT now(), manifest jsonb NOT NULL);
