# Implemented Architecture · Phase 7

2026-11-26 KST. Source of truth: current `apps/web/app`, `apps/api/src/main/java/dev/simbly`,
`packages/engine-reference/src`, Flyway V1–V6 and scripts. [Phase 0 architecture](SYSTEM_ARCHITECTURE.md)
is a historical plan; Rust/WASM, persistent job queue, public admin importer and OTel are not implemented modules.
The following diagrams distinguish actual local components from an unprovisioned deployment topology.

## System context

```mermaid
flowchart LR
  Person[PC designer] --> Browser[Browser: Studio and local drafts]
  Browser --> Next[Next same-origin frontend]
  Next --> API[Spring modular API]
  API --> PG[(PostgreSQL)]
  API --> CLI[Bounded Node CLI / independent engine]
  API -. configured OIDC .-> Issuer[Identity provider: local test or external pending]
  Maintainer[Maintainer CLI] --> Files[Versioned dataset files]
  Files --> API
```

## Component architecture

```mermaid
flowchart TB
  UI[Builder / Inspector / What-if / Optimize / Assembly] --> Adapter[Web API and draft storage]
  Adapter --> Boundary[RequestBoundary / Security / OwnerAccess]
  Boundary --> Builds[BuildService / data / sharing / optimization paths]
  Builds --> JDBC[JDBC transactions / Flyway]
  Builds --> Port[EnginePort: process pool and deadlines]
  Port --> IO[CLI: schema / JSON / filesystem adapter]
  IO --> Core[Constraints / solver / performance / geometry]
  UI --> Render[Lazy Three.js assembly renderer]
```

Rendering positions never feed physical mounting facts. Core has no UI/HTTP/DB dependency.
Node crypto hashing is used; “independent” does not mean an already portable browser WASM engine.

## Data flow

```mermaid
flowchart LR
  Input[Selections / prices / workspace] --> Check[Strict JSON and owner checks]
  Check --> Resolve[Resolve component versions from DB]
  Resolve --> Snapshot[Canonical snapshot and version context]
  Snapshot --> Engine[Evaluate via CLI]
  Snapshot --> TX[Single transaction]
  Engine --> TX
  TX --> Revision[(Immutable revision + workspace)]
  TX --> Head[Compare expected head and advance branch]
```

## Deployment topology

```mermaid
flowchart LR
  Internet[HTTPS browser] -. proposed .-> TLS[TLS edge: not provisioned]
  TLS -. loopback .-> Web[Standalone Next / Node]
  Web -. loopback .-> JVM[Spring / Java 21]
  JVM -. private .-> DB[(Separate PostgreSQL)]
  JVM -. bounded local process .-> Node[Node engine runtime]
  JVM -. OIDC .-> IdP[External issuer: pending]
  JVM -. operational export .-> Observe[Metrics / logs / external alerting pending]
```

Local test topology runs real processes over HTTP loopback. The diagram above is deployment configuration,
not an operating HTTPS environment. Single instance; in-memory sessions end on restart.

## Database ERD

```mermaid
erDiagram
  data_sources ||--o{ component_versions : source
  component_skus ||--o{ component_versions : versions
  component_versions ||--o{ component_specifications : fields
  component_versions ||--o{ price_observations : prices
  builds ||--o{ build_branches : branches
  builds ||--o{ build_revisions : history
  build_branches ||--o{ build_revisions : branch
  build_revisions ||--o{ revision_components : installations
  component_versions ||--o{ revision_components : version
  price_observations o|--o{ revision_components : observation
  build_revisions ||--o| revision_workspaces : settings
  component_versions ||--o| component_owners : private_owner
  build_revisions ||--o{ build_shares : selected_revision
```

Other application tables: `catalog_imports` records immutable import versions, `optimization_quotas` keys owner/minute.
`builds.owner_key` stores hashed account/session guest identity; there is no users/password table. Branch base/head and
revision parent use composite same-build FKs, deferred for atomic initial insertion. Snapshot JSONB complements
normalized installation records. V1 checks are evolved by later migrations; read V1–V6 together.

## Constraint solver

```mermaid
flowchart TD
  Problem[Catalog / requirements / options] --> Validate[Validate and build finite domains]
  Validate --> Prepare[Locks / exclusions / price and capacity filters]
  Prepare --> Strategy{Strategy}
  Strategy --> Exhaustive[Cartesian full-leaf reference]
  Strategy --> Walk[Backtracking / optional MRV and forward checking]
  Walk --> Limit{Time / node / cancel / frontier cap?}
  Limit -->|yes| Partial[Limited result; no optimality proof]
  Limit -->|no| Bound[Budget lower bound; cost-only incumbent bound]
  Bound --> Leaf[Full constraints and objective data]
  Exhaustive --> Leaf
  Leaf --> Frontier[Single optimum or complete-candidate Pareto dominance]
  Frontier --> End[Status / evidence / counters / termination reason]
```

## Build revision model

```mermaid
flowchart LR
  R1[main R1 immutable] --> R2[main R2 parent R1]
  R1 --> A1[experiment R3 parent R1]
  A1 --> A2[experiment R4 parent R3]
  R2 --> Restore[Restore R1 as new main R5]
  R1 -. copied content .-> Restore
```

Branch base remains fixed; expected-head/row lock protects concurrent updates. Restore creates history;
comparison does not rewrite source revisions. Owner validation precedes private access.

## Dataset publication

```mermaid
flowchart LR
  Raw[Retained source bytes + SHA] --> Rights[Separate public rights review]
  Rights --> Facts[Normalize / exact SKU / field evidence]
  Facts --> Bundle[Reviewed catalog + full reference context]
  Bundle --> Dry[Schema / duplicate / source / reproduction / constraint checks]
  Dry --> Immutable[Immutable files under writer lock]
  Immutable --> Pointer[History + atomic current pointer]
  Pointer --> Import[Transactional insert-once API import]
  Immutable --> Rollback[Reverify stored review and activate old pointer]
```

Current public flow stops at missing approval/reference evidence. Development import/rollback is tested;
positive production publication/import/rollback is not claimed. Package acceptance must be repeated for a future real bundle.

## Performance evaluation

```mermaid
flowchart LR
  ZIP[Official CC0 archive] --> Select[Version / scene / OS / backend / script filters]
  Select --> Map[Exact CPU device + thread mapping]
  Map --> Groups[Separate measurement-condition groups]
  Groups --> Stats[Median / sample count / empirical percentiles]
  Stats --> Domain[Same-domain and minimum-sample comparison gate]
  Domain --> Whatif[CPU What-if / optional throughput objective]
```

GPU SKU mapping is absent; no GPU/FPS conversion. User-submission distribution is not a future confidence interval.

## Geometry analysis

```mermaid
flowchart LR
  Saved[Pinned revision or current draft] --> Overlay[Versioned field-level geometry overlay]
  Overlay --> Dimensions[Clearance / form / coupled limits]
  Overlay --> Mounts{Verified physical placements?}
  Mounts -->|missing| Unknown[Placement and collisions Unknown]
  Mounts -->|explicit fixtures or evidence| AABB[Transform boxes / sweep / overlap / contact regions]
  Dimensions --> Report[Versioned report / canonical input hash]
  AABB --> Report
  Unknown --> Report
  Report --> Display[Separate schematic Three.js or 2D table]
```

## Authentication

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Spring Security
  participant I as OIDC issuer
  participant D as PostgreSQL
  B->>S: Same-origin authorize
  S->>I: Code flow with state and nonce
  I-->>B: Exact redirect URI with one-use code
  B->>S: Callback
  S->>I: Confidential client code exchange
  I-->>S: Signed ID token
  S->>S: Validate signature, issuer, audience, time, nonce/state
  S-->>B: Rotate server session ID
  B->>S: Build action + session + CSRF
  S->>D: Check server-derived owner; transactional action
```

PKCE is not explicitly enabled for the current confidential client registration; do not claim it is deployed.
Local negative-token tests exercise the real filter chain. External issuer/HTTPS/expiry acceptance remains open.
