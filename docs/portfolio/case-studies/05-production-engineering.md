# Case Study 5 · Production Engineering

Local product flows lacked account isolation and a verifiable deployment boundary. The implementation keeps a modular
Spring API with a bounded Node engine rather than introducing distributed services. OIDC authorization code authentication
uses Spring Security token validation; issuer+subject hashing identifies account ownership, while random server-session
guest identities permit deliberate transactional migration. Existing legacy records are quarantined rather than claimed.

Every private build/revision/branch/read/restore path checks ownership. Shares store a hash of a 256-bit capability, expire
in 30 days, pin one revision and redact prices/owned/workspace/other history. Revocation is checked on read and duplication;
a duplicate belongs to its reader and does not mutate the original.

Actual request byte/depth/string/duplicate-key controls and source/owner request quotas bound malformed input and churn.
Optimization has time/node/result/domain limits and two subprocess slots with bounded queue/output/deadline and owner-scoped
cancellation. Per-instance source limiting behind a loopback proxy is not distributed per-human rate limiting.

Recovery exports 14 application tables from a repeatable-read transaction and restores a checked backup into a separately
migrated empty DB in one transaction; tests compare every table and reject corruption/nonempty targets. Failed migration
recovery is tested in an isolated DB. This does not establish production RTO/RPO or automated encrypted retention.

Phase 7 closes two local engineering gaps: immutable candidate packaging refuses reused versions, and the gate rechecks
archive bytes/current source plus artifact-bound evidence. Adversarial OIDC tests reject altered issuer/audience/nonce/state,
expired tokens and invalid signatures through the real filter chain. Their test-only provider is excluded from the package.

Public deployment remains blocked by rights/reference data, actual remote CI/HTTPS, operator/provider/legal/retention and
support-series/monitoring acceptance. A draft policy or an offline success flag is not operations approval. These limits
are part of [the release register](../../release/RELEASE_BLOCKERS.md), not hidden in a “production-ready” claim.
