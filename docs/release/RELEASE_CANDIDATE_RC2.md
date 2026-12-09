# Release Candidate · 0.2.0-rc.2

Status: **Release Candidate / internal review only / public gate Blocked**. No deployed product or public URL.

| Field | Actual value |
|---|---|
| Version | 0.2.0-rc.2 |
| Commit SHA | null — supplied workspace has no Git repository |
| Source manifest SHA256 | `9ac664cd4d53e4d2219905722405f64a2705eae1ba8de6c5c400f69e663b78d3` |
| Build date | 2026-11-26T08:22:48.364Z |
| Platform | darwin-arm64 |
| Archive | `.runtime/releases/simbly-0.2.0-rc.2.tar.gz` |
| Archive bytes | 46402241 |
| Archive SHA256 | `e61222be88051f01edcb595d7570efc68358e089a82be8df38892f8a222d23a4` |
| Files checked | 2689 |
| Production dataset | Blocked / version null / 0 components |
| Runtime benchmark/geometry | null; development-only versions named separately, data excluded |
| Engine | simbly-1.1.0 / constraints-1.0.0 |
| API | 0.1.0 |
| Migrations | V1–V6 (exact filenames in release.json) |
| Final local tests | 169 product + 7 prototype; all required local checks passed |
| Public gate | Blocked |

Included: built API JAR, production Next standalone/static output, independent compiled core, JSON schemas,
required AJV runtime dependencies, migrations, blocked dataset manifests, deployment examples, fresh SBOMs and notices.
The source manifest is a file-hash inventory, not a source archive or Git commit. Documentation/generated outputs
are outside that fingerprint; archive inventory covers actual included files. No public rights evidence or approvals
are invented. Internal real catalogs/raw/fixtures/synthetic/test issuer/secrets are excluded.

Supported algorithms/Revision/Branch/OIDC/ownership/share paths are implemented and locally verified. CPU profiles and
geometry overlays remain internal development data; GPU/FPS/live prices/precise mounting are unsupported.
The packaged CLI was executed successfully from its own directory using an external authored synthetic test problem;
[raw result](../testing/phase7/packaged-cli-result.json) is a functional smoke result, not a new benchmark campaign.
Positive no-development-data API/runtime acceptance remains REL-03 and is not implied by this CLI smoke.

`npm run release:verify` verifies sidecar/full inventory/member checksums/path safety/source-manifest digest.
`npm run release:gate` additionally compares the current source inventory and hash-bound local/external evidence.
Repackaging this version is refused. Old rc.1 remains unchanged. New changes require a new candidate version and evidence.
See [gate](RELEASE_GATE.md), [blockers](RELEASE_BLOCKERS.md) and [handoff](EXTERNAL_HANDOFF.md).
