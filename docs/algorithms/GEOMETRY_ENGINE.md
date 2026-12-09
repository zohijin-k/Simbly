# Geometry Engine 1.0.0

Phase 5 introduces `packages/engine-reference/src/geometry.ts`, a pure TypeScript module. It has no filesystem, network, browser, Three.js or AI dependency. `checkGeometry(input, dataset)` is the public operation; `transformBox`, `intersection` and `broadPhase` are independently executable. The existing optimization, performance and snapshot engines are unchanged.

Inputs include an authoritative component snapshot and selections, nullable Build Revision ID, Catalog Version and a pinned Geometry Dataset. Parameters are an explicit safety margin, optional front radiator assumptions, installation transforms and typed contact regions. Coordinates are integer µm, right handed, rear/bottom/left origin, +X front, +Y up, +Z side panel. Rotations apply X then Y then Z integer quarter turns. Arbitrary-angle OBB geometry is unsupported rather than rounded into exact evidence. Dimensions and coordinates are bounded to ±1,000,000,000 µm; fractional, unsafe, negative dimension and invalid inputs fail closed.

## Rules and evidence

- GPU length, GPU thickness, cooler height and RAM/cooler envelope: signed `limit - dimension - userMargin`. Equality passes; one µm excess fails. Incompatible/Compatible requires Verified or authored Fixture evidence; Unverified/UserProvided measurements return Warning with a separate numeric outcome.
- Motherboard and PSU form factor checks cover identifiers only. Brackets, screw positions and cable routing remain outside that rule.
- A front radiator makes the ordinary GPU length rule Unknown. The conditional rule additionally requires the documented baseline fan convention and reference thickness. Intrusion is `max(0, radiator + fan + offset - includedBaselineFan)`. User assumptions remain Warning. No universal subtraction is applied to the real catalog; none of the reviewed cases has sufficient baseline evidence.
- Terra's GPU thickness and CPU cooler height share a sliding spine. Those individual checks stay Unknown without a per-position clearance table. A separately evidenced length limit remains usable.
- All rules are emitted even when components or facts are missing. Missing data does not pass. No whole-PC compatibility certification is returned.

AABB collision uses eight transformed corners and a sweep on X, followed by full three-axis intersection. Touching surfaces and zero-volume intersections are not penetration. Every positive penetration is a Warning: ApproximateCollision, not a physical collision assertion. Slot insertion can exclude only an intersection entirely contained in its explicit, evidenced contact region. A MountSurface relationship does not exclude a positive-volume overlap. The enclosure exterior is a wire envelope, not a filled solid. Multiple quantities have no fabricated per-unit placements.

Actual catalog mount coordinates are unavailable. Physical collision checking therefore remains Unknown for the current assembled real builds. Rendering positions, exploded transforms, selection, visibility and camera state are not physics inputs. Real external dimensions are shown where acquired; other parts use clearly labeled symbolic glyphs. A drawn case exterior does not establish interior clearance.

## Reproduction

Reports carry Build Revision (or UnsavedDraft), catalog/geometry/engine/ruleset versions, applied rule IDs, evidence, parameters and a canonical reproduction input. The CLI adds SHA-256 and the evaluated authoritative component snapshots. Selections and installation transforms are sorted; object key order does not affect results. The reproduction input embeds the exact geometry facts, so an exported report remains inspectable after the current pointer changes.

`POST /api/v1/geometry-evaluations` resolves draft selections through the existing BuildService and rejects client-supplied specs. `POST /api/v1/builds/{buildId}/revisions/{revisionId}/geometry` reads the immutable stored revision. It neither changes nor appends data to that revision. An evaluation can pin `geometryVersion`; omitting it explicitly selects the current overlay. This is a new evaluation of historical components under the selected geometry, not a claim that geometry was present at the original revision's save time.

The independently executable CLI accepts stdin:

```json
{"operation":"geometry","snapshot":{"schemaVersion":"1.0.0","dataClass":"real","catalogVersion":"...","priceDatasetVersion":"...","installations":[]},"buildRevisionId":null,"geometryVersion":"geometry-...","parameters":{"safetyMarginUm":0,"frontRadiator":null,"placements":[],"allowedContacts":[]}}
```

Run with `node packages/engine-reference/dist/engine-reference/src/cli.js`. Snapshot validation precedes geometry evaluation. Dataset checksums, original evidence, source permissions, normalization and aggregate survey are verified before use. Fixture catalogs show an illustrative UI only; the real-data geometry API does not silently reinterpret fixtures as real parts.

## Validation and limits

Unit tests cover ±1 µm, transform axes, signed coordinates, evidence downgrades, missing facts, conditional radiator conventions, SFF coupling, declared contact-region boundaries and immutable inputs. Broad phase is compared with exhaustive pair enumeration across 300 deterministic generated scenes. Pipeline tests cover source gates, dry-run, activation/rollback, idempotent reactivation, immutable preflight and corruption. Browser tests cover authoritative saved revisions, report export, display-state independence, context loss and unavailable WebGL fallback.

This release uses conservative orthogonal AABBs. Cable bend, connector insertion, detailed fins/heatsinks, screws, manufacturing tolerances, mesh-level contact, CFD and thermal performance are unmodeled. Real purchase/assembly certification is outside the evidence coverage.
