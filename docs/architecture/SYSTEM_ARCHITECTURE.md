# SYSTEM_ARCHITECTURE — 구성과 의존관계

상태: 설계, 실행 spike 미수행 · 기준일: 2026-11-25 KST

## 1. 배포 구조

초기 배포는 Next.js web, Spring Boot API(modular monolith), PostgreSQL이다. Rust는 독립 library+CLI와 WebAssembly adapter로 같은 로직을 실행한다. Redis·Python HTTP 서비스·별도 solver service는 초기에 배포하지 않는다.

```mermaid
flowchart TB
  UI[Next.js / React Workspace] --> WS[Web Worker / EnginePort]
  WS --> REF[Phase 1-2 TypeScript reference]
  WS --> WASM[Phase 3 Rust wasm adapter]
  UI -->|same origin /api| API[Spring Boot Application]
  API --> CAT[Catalog / Source / Import modules]
  API --> BUILD[Build / Revision / Share / Identity modules]
  API --> JOB[Evaluation / Optimization module]
  CAT --> DB[(PostgreSQL)]
  BUILD --> DB
  JOB --> DB
  JOB -->|bounded stdin/stdout JSON| CLI[Rust native CLI adapter]
  CLI --> CORE[Independent simbly-core]
  WASM --> CORE
  PIPE[Permission-approved import / Python offline jobs] -->|staging only| CAT
```

그림의 두 browser engine은 전환 기간 후보이며 장기적으로 병렬 유지하지 않는다. Phase 2의 reference는 preview만 맡고 서버는 schema/권한/가격 snapshot을 검증한다. authoritative 호환·solver 결과의 계정 저장·공유 출시는 native와 WASM의 conformance를 통과한 Phase 3 이후다.

## 2. 의존 방향

도메인 → 순수 엔진 → application port → infrastructure adapter 순으로 연결한다. 도메인은 React·Spring·DB·Three.js에 의존하지 않는다. Rust core는 schema-normalized 입력과 명시적 버전/seed를 받고 외부 IO·wall clock·random global state 없이 계산한다. 시간·취소 예산은 adapter에서 전달한다.

| 영역 | 책임 | 금지 |
| --- | --- | --- |
| Presentation | 렌더링·입력·keyboard·상태 안내 | JSX에서 compatibility/solver 계산 |
| Application | 권한·유스케이스·transaction·job 실행 | 클라이언트 결과를 신뢰해 그대로 게시 |
| Core | hardware/rules/solver/power/diff/geometry/performance interface | DB query, HTTP, Three object 의존 |
| Data adapter | versioned catalog·price·ruleset·revision | 과거 snapshot을 최신 값으로 덮어쓰기 |
| Pipeline | 정규화·검증·staging·manifest 게시 | 미확인 권한 또는 fixture의 production 게시 |

## 3. 실제로 만들 저장소 최소 구조

```text
apps/web                  Next workspace UI (Phase 1)
apps/api                  Spring modular monolith (Phase 1)
packages/engine-reference 순수 TS 계약 참조 (Phase 1-3 전환기)
packages/api-client       OpenAPI generated client (중복 사용 발생 시)
crates/simbly-core        lib modules + native CLI bin (Phase 3)
crates/simbly-wasm        얇은 wasm binding (Phase 3)
datasets/fixtures         자체 가상 데이터
datasets/schemas          versioned JSON Schema / examples
datasets/manifests        fixture와 production 분리
pipelines                 실제 import가 생길 때 생성
services/performance      충분한 데이터 뒤 offline 학습/평가, 즉시 서버화하지 않음
tests / benchmarks / infrastructure / .github/workflows
docs / prototypes/phase-0 (제품 번들에 포함하지 않음)
```

이번 단계에서는 문서·프로토타입·검증 스크립트만 존재한다. 미사용 crate/서비스의 빈 scaffolding을 만들지 않는다. 코어가 커지거나 별도 배포/의존 이유가 생길 때 constraints/solver/geometry를 분리한다.

## 4. 기술 후보와 확인된 제약

아래는 **공식 문서 확인**, 전체 버전 조합의 **실행 검증은 미수행**이다. `latest`를 dependency에 넣는다는 의미가 아니다. Phase 1 spike 뒤 exact versions/lockfiles를 고정한다.

| 영역 | 후보 | 도입 이유와 검증 |
| --- | --- | --- |
| Web | Next 16 계열, React 19, strict TypeScript | App Router·공개 catalog/guide SSR, Studio client boundary. [Next 공식 문서](https://nextjs.org/docs/app/getting-started/installation)는 조사 시 16.4.6·Node ≥20.9를 표시. create-next-app 후 peer deps·build·hydration 확인 |
| Node | 24 LTS 후보 | [공식 release 표](https://nodejs.org/en/about/previous-releases)에서 LTS 확인. Node 20 최소 호환만 보고 운영 채택하지 않음. 설치 시 지원 기간 재검토 |
| UI styling | Tailwind 4 계열 | semantic tokens+표·패널 공통화. [Next guide](https://tailwindcss.com/docs/installation/framework-guides/nextjs)의 PostCSS 설정 사용, 과거 v3 설정 복사 금지 |
| State | Zustand(버전 확정 전) / Query 5 후보 | draft/client UI와 remote cache 분리. [Query v5 문서](https://tanstack.com/query/latest/docs/framework/react/installation) 확인, React peer/SSR 동작은 spike. Zustand는 registry/공식 compatibility 확인 전 설치 안 함 |
| API | Java 21 LTS 후보 + Spring Boot 4.2.0 후보 | [요구사항](https://docs.spring.io/spring-boot/system-requirements.html)의 Java 17–27/Framework 7.1 범위와 맞음. BOM이 JPA/Security/Validation 관리. Java 배포판 지원과 Flyway/Postgres extension 실제 조합 검증 |
| DB | PostgreSQL 18 후보 | relational identity+version FK+JSONB typed payload. [지원 정책](https://www.postgresql.org/support/versioning/) 확인, 최신 지원 minor/driver/Flyway는 설치 시 고정 |
| Core | Rust 1.100.0 후보, Serde, wasm-bindgen 0.2.130 후보 | [release notes](https://doc.rust-lang.org/stable/releases.html), [binding crate](https://docs.rs/wasm-bindgen/latest/wasm_bindgen/) 확인. target·CLI·WASM·Serde 계약 round-trip 검증 필수 |
| 3D | React Three Fiber 9 + Three stable 후보 | [공식 매칭](https://r3f.docs.pmnd.rs/getting-started/introduction)은 Fiber9/React19. Phase 5에만 추가, Three/@types/renderer·WebGL fallback 검증 |
| Charts | 초기 HTML/SVG, 필요 시 ECharts | 비교표·작은 Pareto는 native rendering. 큰 데이터 zoom/tooltip 요구가 확인되면 도입·접근성 검증 |
| Python | Phase 4 데이터 이후 버전 선정 | Pydantic/Pandas/NumPy 및 필요 시 sklearn. 설치·학습은 데이터 권한과 평가 설계 뒤 |
| Infra | Compose·GitHub Actions·OpenAPI | 재현 환경·migration·계약 생성. OpenTelemetry는 Phase 6부터 실제 관측 경로와 함께 도입 |

보안 patch와 라이선스 SBOM 검토는 설치 시점에 수행한다. 위 표는 취약점이 없다는 보증이 아니다. Redis는 DB query/job 대기가 측정상 병목이거나 여러 replica coordination이 필요한 경우 ADR 후 검토한다.

## 5. Rust–Java–브라우저 경계

Phase 3 첫 통합은 server가 동일 이미지의 native CLI를 `ProcessBuilder` 고정 executable/고정 인자로 호출하고 JSON을 stdin으로 전달하는 방식이다. shell command 문자열을 조합하지 않는다. job별 process, bounded concurrency(초기 2), input/output size limit, stderr 제한, wall-clock kill, exit code 및 protocol version 검사. 프로세스 시작·직렬화 overhead를 별도 측정한다. 안정성/처리량이 목표를 넘지 못하면 persistent worker/JNI/embedded WASM은 새 ADR과 실험 후 선택한다.

브라우저는 Web Worker에 WASM을 한 번 적재하며 inputHash+requestId를 주고 cancel 시 worker 종료/새 worker로 재시작 가능하다. native·WASM은 같은 `core`·ruleset/schema·fixture를 사용한다. JS safe integer 밖의 금액/용량은 decimal string transport. adapter마다 float rounding에 의존하는 결과가 없도록 canonical 비교한다.

## 6. API 계약 초안 (구현 아님)

| Method / path | 입력·응답 핵심 | 보호 |
| --- | --- | --- |
| GET /api/v1/catalog?version=&category=&cursor= | SKU version, spec state/evidence, manifest ID | 공개 승인 dataset만 |
| POST /api/v1/evaluations | snapshot, version refs, inputHash → rules/power/performance result | size/rate limit, 서버 resolve·재평가 |
| POST /api/v1/optimization-jobs | immutable constraints/objective/locked/version → jobId | guest budget 제한 또는 소유자 |
| GET /api/v1/optimization-jobs/:id | state, feasible candidates, stats, termination | job owner/guest capability |
| DELETE /api/v1/optimization-jobs/:id | cancel, idempotent | 동일 권한 |
| POST /api/v1/builds | local snapshot/schemaVersion → owned build | authenticated, idempotency key |
| POST /api/v1/builds/:id/revisions | expectedHead, content → new revision | owner, stale head 409 |
| POST /api/v1/builds/:id/branches | base revision/name → branch | owner |
| POST /api/v1/builds/:id/shares | revision, public fields → token | owner, readonly snapshot |
| DELETE /api/v1/builds/:id/shares/:id | revoke | owner |
| POST /api/v1/admin/imports | source/version/file ref → staging job | admin, rights checks |
| POST /api/v1/admin/imports/:id/publish | expected catalog version → new manifest | admin, atomic, audit |

오류 응답은 `code, message, fieldErrors[{path,code}], requestId, retryable`로 통일한다. HTTP 400은 schema, 401 인증, 403 관리 권한, 404 비공개/미존재, 409 version conflict, 422 입력 제약, 429 rate limit, 503 의존성 장애에 사용한다. 엔진의 NoSolution/InsufficientData/Unsupported는 정상 응답 envelope 안의 domain status로 구분한다. UI 문장은 한국어, 안정적인 code는 영어다.

## 7. 保存・보안·운영

게스트는 IndexedDB transaction으로 draft/revision/manifest를 저장한다. localStorage는 preference 정도로 제한한다. 서버는 PostgreSQL로 build metadata·immutable revision JSONB·branch pointer·evaluations·versioned sources를 보관한다. snapshot 생성/branch head update는 한 transaction이며 expectedHead optimistic concurrency를 적용한다.

same-origin reverse proxy `/api`로 cookie session(HttpOnly/Secure/SameSite), CSRF·OIDC state/PKCE·server authorization을 적용한다. 공유 토큰은 충분한 무작위 값·DB에는 hash, read-only·철회/만료 지원. 사용자 내용은 text로 렌더링하고 source URL은 http(s) allow policy, import URL fetching은 SSRF 방지 allowlist를 쓴다. admin upload는 크기·형식·압축 해제 제한을 둔다.

job queue는 PostgreSQL 상태/lease로 시작한다. API 재시작 후 orphan lease 정리, max attempts·TTL·cancel·owner별 rate limit. 결과는 deterministic input/version key로 저장하되 개인정보를 포함한 snapshot을 public cache에 넣지 않는다. 로그에 이메일·토큰·전체 사용자 JSON을 기록하지 않는다. 백업/복원·migration·rollback·OTel traces·알람을 Phase 6 종료 조건으로 둔다.

## 8. Phase 1 기술 게이트

TG-1: Web 최소 페이지 strict typecheck·production build·새로고침/worker/IndexedDB 복원.

TG-2: Java21+Boot 후보+Postgres 후보에서 Flyway clean DB migration, JPA transaction, Security deny/allow integration. 실제 조합 실패 시 버전 조정 ADR.

TG-3: schema의 unknown/n_a/large integer, branch snapshot을 TS↔Java 왕복시켜 손실 없음. OpenAPI JSON Schema 표현 차이 확인.

TG-4 (Phase 3 gate): 같은 fixture 1000개를 reference/native/wasm에서 canonical result 비교, CLI timeout/crash/cancel/bounds 검증. Rust 설치·컴파일은 이번 단계에서 하지 않았다.

각 게이트는 성공 로그·toolchain version·명령·commit을 기록해야 한다. 설치 가능한 후보를 정한 것과 검증된 운영 스택 확정은 다르다.

## Phase 3 구현 갱신

[ADR-0006](../adr/0006-phase3-typescript-constraint-solver.md): Rust/WASM은 기술적 이점과 conformance 근거가 없어 보류했다. 독립 TypeScript core에 자체 CSP solver를 구현했으며 CLI IO adapter와 기존 bounded Spring subprocess 경계를 유지한다. 신규 optimize/cancel/constraint-evaluation/atomic branch 경로는 [API 문서](../api/README.md), 실제 core 벤치마크는 [측정 결과](../../benchmarks/phase3/SUMMARY.md)를 따른다. Phase 0의 Rust parity·job queue 계획을 완료로 간주하지 않는다.
