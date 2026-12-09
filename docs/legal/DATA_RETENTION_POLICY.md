# Data Retention Policy · Unapproved Draft

Current behavior: browser drafts persist until cleared; PostgreSQL immutable revisions and archived builds are retained;
server sessions expire after 30m inactivity/restart; share links expire after 30d or revoke; backup files are explicit
operator-created files with mode 0600. No automated expiration/erasure/backup-encryption schedule is running.

Before public release the operator must choose actual guest/account/log/backup retention periods, storage region and
processors, implement scheduled cleanup and physical-erasure handling, test backup expiry and document applicable
legal holds. Do not infer a retention period from session/share TTL. Recovery backups contain private data and require
restricted access/encryption/retention decisions. No RTO/RPO or availability commitment is approved.
