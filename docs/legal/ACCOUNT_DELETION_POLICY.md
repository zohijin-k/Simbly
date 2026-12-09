# Account Deletion Policy · Unapproved Draft

Current account unlink blocks account build access and revokes shares; it does not erase immutable snapshots,
browser-local drafts, previously duplicated builds or backups. No complete self-service physical-deletion implementation
or approved service deadline exists. This gap blocks public release.

Required design/review: verify requester identity; enumerate issuer/subject-derived keys, builds/revisions/prices/custom
components/shares/quotas; reconcile immutable triggers with authorized erasure and referential integrity; define backup
expiry and restore-time re-erasure; avoid deleting another owner's copies; log a minimal deletion receipt. Execute on a
disposable staging account and backups, then publish the actual request contact and processing period. No user data
was deleted by this task. Browser draft deletion must be explained separately.
