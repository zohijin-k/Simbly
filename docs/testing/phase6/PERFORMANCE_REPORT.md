# Phase 6 local performance and load report

Actual production Next standalone / Chromium / Spring / PostgreSQL on local loopback.
No network/CPU throttle or controlled production traffic; no SLA/max-users inference.

Single navigation LCP 60.0 ms; CLS 0.001562; JavaScript transfer 166,875 bytes, decoded 559,272 bytes.

INP: representative field measurement not performed. Event observations retained in raw JSON.

| Scenario | Concurrency | n | p50 ms | p95 ms | Errors |
|---|---:|---:|---:|---:|---:|
| search | 1 | 24 | 4.80 | 7.20 | 0 |
| search | 4 | 24 | 17.90 | 25.00 | 0 |
| search | 8 | 24 | 47.10 | 61.20 | 0 |
| build-save | 1 | 8 | 155.10 | 180.20 | 0 |
| build-create-eight-parts | 4 | 8 | 348.70 | 413.70 | 0 |
| revision-save-eight-parts | 4 | 8 | 278.70 | 300.20 | 0 |
| compatibility | 4 | 12 | 278.50 | 299.10 | 0 |
| cpu-performance | 4 | 8 | 248.40 | 258.30 | 0 |
| shared-revision-read | 8 | 24 | 22.10 | 27.00 | 0 |
| optimization | 4 | 4 | 203.40 | 400.00 | 0 |

Nearest-rank percentiles; small n makes p95 the observed maximum in several groups.
Search and share-read are distinct from CPU/subprocess optimization. Test HTTP quota1000/min;
production default240/min. Chunked oversized input returned413. Resource/timeout behavior is bounded,
not a proof of sustainable concurrent users. Raw performance.json/load.json are authoritative.
No cache added; original 315-run algorithm benchmark remains separate. Before/after UI observations
do not establish a speed improvement. Packaging-size.json records JAR size149,828,569 →34,095,814 bytes
after excluding development database binaries; subsequent signed OIDC/API/DB/browser smoke passed.
