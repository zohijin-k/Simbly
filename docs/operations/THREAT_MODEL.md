# Threat model · actual Phase 6 boundaries

Browser → same-origin Next proxy → Spring JSON API → JDBC/PostgreSQL; Spring → bounded Node CLI.
OIDC authorization-code login is delegated to a configured issuer using Spring Security. No password,
email, custom JWT implementation, public admin import, arbitrary URL fetch or user-specified subprocess exists.

| Threat | Actual control | Verification / residual |
|---|---|---|
| Anonymous/cross-account Build/Revision/Branch access | Server-derived owner on every service read/write/restore/fork; 404 on mismatch; list filtering | SecurityAcceptance + signed OIDC browser test |
| Guest migration theft/retry | Session-only guest identity, account required, DB advisory lock + transaction; no body ID accepted | Two guest sessions, repeated claim, actual login |
| Session theft/fixation | Spring session-ID rotation, HttpOnly, SameSite Lax, Secure in staging/production, 30m inactivity, logout invalidation | Session/logout tests; real HTTPS cookie test blocked |
| Authentication abuse | Provider handles password/MFA/recovery; IP request limit, safe OIDC failures | Local signed issuer tested; external provider review pending |
| CSRF / CORS | Spring session CSRF, masked token from session endpoint, Origin allowlist; no cross-origin CORS grant | Missing token and external origin 403 |
| SQL injection | Parameterized JDBC; sort/field/category allowlists; hardcoded recovery tables | Existing malformed IDs, filters and references |
| XSS | React escapes user data, no dangerous HTML; security headers, no external scripts/fonts | axe/browser flows; CSP nonce rollout remains review item |
| Malicious JSON/import | Actual 256 KiB read cap including chunked, depth 48, string 32 KiB, number 128, duplicate-key rejection, fields/types/refs | Too large/deep/duplicate/invalid inputs tested; arbitrary history import unsupported |
| Unrestricted optimization | 3s/100k nodes/3 results/500 components/200 price inputs; 2 engine processes; bounded wait/output, owner-scoped cancellation; DB owner quotas guest6/account20 per minute | Solver/reference tests, API quotas; process deadlines. Distributed instances unsupported |
| Session churn bypass | Per-IP HTTP limit 240/min plus owner quotas | Single-instance boundaries; proxy additionally limits requests; no distributed quota claim |
| Admin exposure/secrets | /admin and actuator denied; imports remain CLI; issuer secrets server-side; ops metrics require separate token | Denied endpoint/metrics tests; no role elevation via body/header |
| Share leakage/revocation | 256-bit random capability stored SHA256; pins one Revision; 30d expiry; prices/owned/workspace/other branches excluded; revocation checked each read/duplicate | Anonymous read, cross-account revoke denied, expired/revoked 404, immutable original |
| Invalid user components | Owner table separate from immutable snapshot, owner-scoped cooler identifier/search/reference | Regression + ownership scope; public share is deliberate disclosure of selected parts |
| Log exposure | No URI/query/body/cookie/Authorization/token values logged; generated request IDs; safe error classes | Structured staging/prod logs; log inspection; reverse-proxy access log disabled |
| DB corruption/concurrency | Transaction/row/advisory locks, FK/unique/indexes, immutable records; V6 additive migration | Existing fault/conflict/FK/idempotency plus independent DB restore |
| Dependency vulnerabilities | Exact npm lock, Maven patched properties, npm audit + OSV + SBOM in CI | See dependency audit; no zero-risk claim |

Production cannot disable security or enable fixtures. Dev/test preserve the explicitly local legacy
regression environment. Never expose it. Staging requires explicit internal-data opt-in while public
permissions are blocked. The gate and example proxy are independent protections, not an approval.

Missing acceptance: external OIDC lifecycle/MFA/provider outage/real HTTPS/Secure cookies; formal
penetration test; operator secrets/region/legal/retention selection. Account unlink revokes access but
immutable snapshots require a reviewed physical-erasure process before public release.
