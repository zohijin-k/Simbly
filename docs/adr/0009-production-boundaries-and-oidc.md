# ADR-0009 · Secure release boundary and OIDC

Accepted for internal release candidate · 2026-11-26 KST.

Retain the actual Next / Java21 Spring / PostgreSQL / TypeScript CLI modular architecture. Spring Security
OIDC authorization-code login delegates passwords, verification and recovery to a configured identity
provider; no bespoke crypto/password database or new auth service. Server session IDs rotate on login,
expire after 30m inactivity and are invalidated by logout/restart. Request CSRF protection is enabled
in secure profiles, including guests. Dev/test legacy regression remains loopback only.

Build ownership is a server-side hashed issuer/subject identity or random server-session guest identity;
all service reads/writes/list/fork/restore paths check it. Existing local builds keep `legacy` owner and
are never claimed by the first login. Explicit guest migration is transactional and retry-safe. Custom
component access uses a separate ownership table so immutable component payloads remain unchanged.
Shares are expiring 256-bit capabilities stored hashed, pin one revision, redact prices/owned/workspace,
can be revoked and copied into the reader's own build. There is no hidden public branch traversal.

Use one instance initially. Owner optimization quotas persist per minute in PostgreSQL; process pool,
search/node/output/body/input limits bound work. Local source-address quota is effectively a global
instance bucket behind the loopback Next proxy; no trusted-X-Forwarded-For identity or multi-instance
quota claim. An edge per-client limit may be configured after actual infrastructure selection.

Keep public dataset approvals separate from historical development approvals. Missing public clearance
or a verified reference configuration fails production startup/publication. Include no internal data,
fixtures, raw manufacturer pages or test issuer in public packages. New observations remain an internal
review artifact, not an implicit modification of old catalog/revision contexts.

Tradeoffs: provider/HTTPS availability requires external credentials and integration; sessions disappear
on restart; exact full PC/SKU/BIOS data still missing; account unlink does not yet physically erase immutable
snapshots. Those are explicit release blockers, not reasons to invent success. Consider persistent sessions,
erasure policy and framework major upgrades only with verified operational need and operator approval.
