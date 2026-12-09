# Security Verification · Phase 7

2026-11-26 KST. **Local verification passed within the stated scope; deployed security acceptance remains Open.**
Actual Spring Security, PostgreSQL and signed local OIDC test issuer were used. No external identity-provider account,
remote HTTPS host or penetration test was used. See `docs/testing/phase7/oidc-flow.json`, `oidc-negative.json`, JUnit and
secure browser reporters. A mocked principal API test is distinct from the signed browser token round trip.

| Requirement | Executed evidence | Residual deployment acceptance |
|---|---|---|
| Issuer / audience / signature / token expiration | Signed provider emits wrong issuer/audience, bad signature, expired token; real login filter rejects all | Repeat with selected provider/key rotation/clock handling |
| State / nonce | Wrong state/nonce rejected; fresh contexts remain unauthenticated | HTTPS provider redirect/session lifecycle |
| Redirect URI | Local provider rejects attacker redirect; configured app redirect is fixed | Register exact HTTPS callback; no wildcard redirect |
| PKCE | Not explicitly enabled for confidential client_secret_basic registration; not claimed tested/enforced | Review provider/client requirements; configure/test if applicable |
| Session / logout | Login session rotation handled by framework; logout loses private access | Actual Secure cookie, 30m idle expiration timing and provider logout lifecycle not exercised |
| Resource ownership | Cross-account Build/Revision/Branch/restore/custom component denial; server-derived owner | Repeat with two actual provider accounts on staging |
| Administrative access | Public admin/actuator denied; private metrics token checked | Actual edge/private network/credential rotation review |
| Guest migration | Current session only, explicit account claim, idempotent retry, other-session isolation | Session behavior across real HTTPS edge/provider |
| Sharing | Selected revision, redacted prices/owned/branches, duplicate owner, revoke and expiry checks | Real public URL/log/cache and expiry lifecycle acceptance |
| CSRF / CORS | Missing token/external Origin rejected; secure profiles use session CSRF | Real hostname/edge headers/cookie origin matrix |
| Resource limits | 256KiB including chunked, duplicate/deep JSON, source HTTP and owner optimization quotas, bounded engine | Real proxy/instance resource exhaustion, load shedding and alert thresholds |
| Secrets / headers | Server-only config examples, safe app logs, frame/no-sniff/referrer headers | Secret store, rotation, TLS/HSTS, forwarded-header trust; CSP rollout remains review item |
| Dependencies | Fresh npm audit 0 advisories; Maven 1 matching package/2 conditionally not-affected advisories | Conditional VEX expiry 2026-12-26; supported framework-series decision open |

The current [official Spring advisories](https://spring.io/security/) were rechecked: SSE view fragments and XsltView
conditions define the retained two assessments. [Specific evaluation](DEPENDENCY_REVIEW.md) and
`deploy/dependency-vex.json` retain exact coordinates and expiry. No zero-Maven-vulnerability claim is made.
The application-context no-view/SSE test remains in the real API suite. Audit sources are time-specific evidence,
not a guarantee of vulnerability absence. Unreviewed findings fail the audit command.

Public release additionally requires privacy/physical-erasure and infrastructure/security/operations approval.
Gate records are hash-bound reviewed evidence; editable JSON alone is not an independent attestation.
