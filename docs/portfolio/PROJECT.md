# Simbly — DIY PC Design & Simulation Platform

**Build virtually. Buy confidently.** A PC design workspace that preserves the evidence and assumptions behind each build.

## Problem and product experience

Part lists change, while compatibility claims often hide missing specifications and price/performance assumptions.
Simbly combines a table builder and rule Inspector with immutable revisions, experiment branches, bounded optimization,
condition-specific CPU measurements and an honest spatial preview. Users can inspect why a candidate was rejected,
retain a baseline, change a part and compare the resulting cost and constraints before purchasing.

![Actual local Studio, authored fixture](../testing/phase7/screenshots/studio.png)

![Actual real-data schematic assembly, not CAD](../testing/phase7/regression/phase5/assembly-3d.png)

## Technical work and measured results

The core is an independent TypeScript CSP engine with exhaustive reference search, backtracking, forward checking,
MRV/degree ordering, safe cost bounds and complete-candidate Pareto filtering. Immutable database revisions preserve
versioned evidence and prices across branches. A separate data pipeline records source hashes and reaggregation; geometry
analysis is independent of rendering. Spring OIDC, per-resource ownership, revocable revision shares and resource caps
provide the local security boundary.

The original 315-run synthetic experiment measures 9 datasets and 7 strategies; small exhaustive p50 30.04 ms/511 nodes
versus optimized 6.23 ms/17 nodes. Forward-checking overhead can lose on unknown/multi-objective data, and large exhaustive
runs time out. These measurements do not characterize the full retail market. Internal data contains 97 sourced parts
and 2,627 Blender CPU measurements/23 condition profiles. Fully verified real PC builds: zero.

Architecture and decisions: [implemented diagrams](../architecture/IMPLEMENTED_ARCHITECTURE.md),
[solver](case-studies/01-constraint-solver.md), [branching](case-studies/02-build-branching.md),
[data](case-studies/03-hardware-data-platform.md), [geometry](case-studies/04-geometry-engine.md),
[production](case-studies/05-production-engineering.md), [benchmark evidence](BENCHMARK_REPORT.md).

## Role and attribution

Repository implementation scope: domain/constraints/solver, immutable revision/branch behavior, normalization/provenance,
spatial analysis, adapters, UI and release checks. Developer name, project dates, team/individual responsibility and actual
human contribution must be confirmed by the portfolio owner before publication; this draft does not invent them.
AI-assisted implementation/review was used in this work. External libraries provide framework/runtime primitives:
Next/React for UI, Spring Security for OIDC cryptographic/protocol validation, PostgreSQL/Flyway/JDBC for persistence,
Three.js for rendering, AJV for schema checks and Playwright/axe for automated browser/accessibility checks.
Those libraries are not presented as authored algorithms. No LLM makes runtime compatibility or solver decisions.

## Status and lessons

**0.2.0-rc.3 · Release Candidate · public release Blocked.** No Git repository URL or live-service URL exists in this workspace.
Do not publish placeholder links. GPU/FPS/live pricing/precise mounting remain unsupported. Policy and operations approval,
cleared data/reference builds, remote CI and HTTPS acceptance remain prerequisites.

The central lesson is that model completeness, evidence quality and bounded optimality are separate from an attractive UI.
Negative results—unknown mounting coordinates, unlicensed upstream scope, unsupported GPU mapping—shape product behavior
and release decisions. CPU empirical data should remain a scoped workload observation, not a fabricated general PC score.
