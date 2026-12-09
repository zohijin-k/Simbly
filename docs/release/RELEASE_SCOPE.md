# Simbly 0.2.0-rc.3 · first public release scope decision

This is an internal release candidate. **Overall readiness: Blocked for public production.**
No public catalog is published and no external deployment or user billing was performed.

| Feature | Scope status | Final readiness | Evidence boundary |
|---|---|---|---|
| Catalog/search and core compatibility | Limited Support | Ready for Limited Release (internal) | 97 source-backed rows; incomplete field/SKU validation and upstream rights |
| Builder / budgets / locks | Supported | Ready for Limited Release | Actual DB/browser regression; Unknown retained |
| User prices / owned / additional cost | Supported | Ready for Limited Release | Versioned user assertions; missing prices stay missing; no market claim |
| Revision / Branch / restore / What-if | Supported | Ready for Limited Release | Immutable snapshots, concurrent conflict/failure tests, owner checks |
| Constraint solver / Pareto | Limited Support | Ready for Limited Release | Bounded search; exhaustive comparisons and original 315-run artifact preserved |
| Blender CPU empirical profiles | Limited Support | Ready for Limited Release | 23 condition profiles, 18 mapped CPUs; only matching domain/sample gate used |
| GPU rendering / gaming FPS | Unsupported | Unsupported | No exact board mapping / no licensed game measurements |
| Geometry dimension checks | Limited Support | Ready for Limited Release | Prior 24 priority verified fields; individual field evidence, no whole-PC verification |
| Assembly rendering | Experimental | Experimental | Parametric boxes/approximate positions, accessible table/fallback; no precise mounting/cabling |
| OIDC / sessions / ownership | Supported in configured secure environment | Ready for Limited Release | Signed local OIDC + real Spring/Postgres/browser; external provider/HTTPS lifecycle pending |
| Guest / migration | Supported | Ready for Limited Release | Local drafts + session-owned server builds; explicit account claim, retries/other session tests |
| Read-only revision share / revoke / duplicate | Supported | Ready for Limited Release | Random capability, redacted prices/owned, selected revision only, expiry, copy ownership |
| JSON current-build import via create API | Limited Support | Ready for Limited Release | Strict schema/size/depth/reference; arbitrary history archive import unsupported |
| Saved comparisons / account-synced settings | Unsupported | Unsupported | Comparison is derived; theme/drafts are browser-local |
| Live prices / inventory / checkout | Unsupported | Unsupported | No provider contract/credentials |
| Fixture / synthetic / raw HTML / admin CLI / test issuer | Development Only | Development Only | Excluded from public package; production fixtures disabled |
| Public data publication | Limited Support (workflow implemented) | Blocked | Permissions and verified reference PC incomplete; no successful public publication claimed |
| Remote CI / external HTTPS staging / production | Unsupported in this workspace | Blocked | No Git/remote, cloud account/issuer/domain/secret/cost approval |

Supported is a functional scope label, not a declaration that the whole product is production ready.
Public marketing must not call all 97 parts verified, CPU profiles whole-system performance, observation
percentiles predictive bounds, approximate shapes manufacturer CAD, user prices market minima, or solver
candidates universally optimal. Relevant analysis screens retain limitations, alongside /legal/data,
/legal/supported, /legal/limitations and draft privacy/terms pages.

Unchanged version context: catalog `real-pc-2.1.1-n2-f07f8282ff17`, benchmark
`blender-2026-11-25-cpu-v3` / empirical-scene-1.1.0, constraint `constraints-1.0.0`, core `simbly-1.1.0`,
geometry dataset `geometry-1-2041d4be22f00269` / engine geometry-1.0.0 / rules spatial-1.0.0.
Product candidate `0.2.0-rc.3` is a packaging version; API artifact remains 0.1.0 and contracts 1.0.0.

Phase 7 support decision: positive production dataset packaging/import/rollback remains unaccepted. No public buying support or external staging is claimed. See [release register](RELEASE_BLOCKERS.md).
