# Observability

API emits generated X-Request-ID and safe error envelopes; request logs contain method, status and
elapsed milliseconds, no URI, query, body, cookie or token. Production/staging use Spring's structured
Logstash console formatter. Request ID is propagated in MDC. OIDC failures and engine failures log only
safe categories. Keep reverse-proxy access logs off or redact capability URLs/OAuth callback codes.

/health/live is process liveness. /health/ready checks DB, V6 migration, required dataset, actual engine
execution and auth configuration in deployed profiles; failures return a generic 503. It does not
claim external issuer availability, all file integrity on every poll or upstream legal clearance.

/api/v1/ops/metrics requires a separate operator token and is blocked by the edge template. It exposes
request count, 5xx count, aggregate latency, rate-limit count, heap usage, engine duration/timeout/busy,
optimization duration/soft timeouts, OIDC failures, and readiness DB-probe latency. DB probe latency is
not a trace of every SQL statement. External uptime probes, host CPU/disk alerts, per-query DB tracing,
import failure dashboards, long-term metric retention and on-call delivery are pending deployment.

Initial operator rules to configure after measuring deployed traffic: readiness failure, sustained 5xx,
engine timeouts/busy or disk exhaustion. These are proposed checks, not installed alerts or SLA bounds.
No external monitoring account has been created. Local performance/load raw measurements are in
`docs/testing/phase6/performance.json`; no maximum-concurrent-user claim is made.
