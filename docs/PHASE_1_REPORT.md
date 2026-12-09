# Phase 1 수행 보고

기준일: **2026-11-25 KST**. 범위: 로컬 Fixture Foundation & Vertical Slice. Phase 0 산출물을 먼저 검토하고 [구현 계획](PHASE_1_PLAN.md)을 작성한 뒤 구현했다. 실제 구매 판단용 제품·운영 배포·전체 엔진 완성을 의미하지 않는다.

## 1. 구현된 기능

실제 Next → Spring API → PostgreSQL → 독립 TypeScript CLI 엔진을 연결했다. 부품 목록/상세/분류, 검색·cursor pagination, 8개 분류 선택·교체·제거·kit 수량, KRW 정수 합계, 자동 Inspector 평가, 견적 생성/조회, 불변 Revision 저장/조회, 특정 Revision 기반 Branch 생성·전환, Revision 비교가 동작한다. UI는 좌측 workspace navigation·중앙 table builder/selector/history/diff·Inspector 구조다. Simulation/Optimize/Assembly는 비활성이다.

JSON Schema 2020-12에 요청한 15개 모델과 Snapshot/Selection/SpecValue/Evaluation/가격·오류 계약을 포함했다. TypeScript 타입을 생성하고 생성물 일치 검사와 AJV runtime validation을 실행한다. 서버 요청은 명시적 field/type/enum/reference 검증을 거치고 catalog/price를 resolve한다. CLI 입출력은 같은 JSON Schema로 검증한다. Known/Unknown/Unsupported/NotApplicable 사양 상태를 구분하고 필수 검사에 필요한 비Known 사양은 Compatible로 승격하지 않는다.

자체 Fixture 19개 SKU version, 19개 가격, 11개 scenario, 8개 category와 source/version/SHA-256 manifest를 만들었다. 동일 LAB-G1 칩셋의 Short/Long OC/Undocumented는 별도 SKU다. validator가 중복·잘못된 source/evidence·단위·참조·kit 용량·production mixing을 거부한다. 실제 데이터 production importer가 있다는 뜻은 아니다.

규칙 registry/개별 실행/전체 검증/정규화/hash/평가/diff를 구현했다. CPU–board socket, CPU/board/kit DDR, 메모리 slots/capacity, board–case form, GPU length, cooler height, cooler socket, 필수 category, 추가 PSU 권고까지 9개 report 항목이다. 복합 AND에서 이미 확인한 위반은 다른 필드 Unknown 때문에 사라지지 않는다. 시간은 명시적 입력이며 같은 입력·버전·시각의 결과가 결정적이다.

Revision snapshot에 부품 사양·가격·근거·catalog/price/ruleset/engine/schema version·evaluatedAt·inputHash를 저장한다. DB trigger가 Revision/설치 항목/과거 catalog/source/spec/price/SKU 수정을 거부한다. Branch base도 변경할 수 없다. 하나의 transaction에서 Revision과 설치 항목을 생성하고 expectedHead를 확인해 head를 옮긴다. 행 잠금 + CAS로 동시 writer 중 하나만 성공한다. 초기 build 생성은 Idempotency-Key를 지원한다.

## 2. 생성·변경 파일

| 경로 | 실제 산출물 |
| --- | --- |
| `apps/web/app/` | `layout.tsx`, `page.tsx`, `storage.ts`, `style.css` — Studio, IndexedDB 초안, 상태·오류·비교 |
| `apps/web/` | `package.json`, `tsconfig.json`, `next.config.ts`, `next-env.d.ts`, Next가 생성한 `AGENTS.md` |
| `apps/api/` | `pom.xml`; Java `Application`, `Api`, `ApiException`, `BuildService`, `EnginePort`, `Security`, `LocalDatabase`, `DatabaseCommand` |
| `apps/api/src/main/resources/` | `application.properties`, Flyway `V1__foundation.sql`, `V2__branch_identity.sql` |
| `apps/api/src/test/java/dev/simbly/` | `IntegrationTest.java` — 실제 임시 PostgreSQL 통합 테스트 |
| `packages/contracts/src/` | `generated.ts` — schema로 생성한 타입 |
| `packages/engine-reference/` | `src/index.ts`, `src/cli.ts`, `tsconfig.json` |
| `datasets/` | `README.md`, `schemas/contracts.schema.json`, `fixtures/hardware.json`, `manifests/fixture.json` |
| `tests/` | `helpers.mjs`, `core.test.mjs`, `contracts.test.mjs`, `e2e/vertical-slice.spec.ts` |
| `scripts/` | `create-contract.py`, `generate-types.mjs`, `schema.mjs`, `validate-fixtures.mjs`, `engine-example.mjs`, `database.mjs`, `wait-db.mjs`, `e2e-api.mjs`, `maven.sh`, `java-env.sh`, `java.sh` |
| 루트 / CI | `package.json`, `package-lock.json`, `eslint.config.mjs`, `playwright.config.ts`, `tsconfig.tests.json`, `.node-version`, `.env.example`, `.gitignore`, `.prettierignore`, `.github/workflows/ci.yml` |
| 문서 | README 갱신, `PHASE_1_PLAN.md`, 이 보고서, ADR-0004 및 ADR index, `docs/api/README.md`, `docs/api/openapi.json` |
| 기존 검사 | `scripts/validate_phase0.py`의 Markdown 탐색을 README/docs/prototypes로 제한해 node_modules·Next 생성물을 프로젝트 문서로 검사하지 않도록 수정 |

Phase 0의 설계 13개·SOURCES·보고서·기존 ADR 본문·와이어프레임 원본은 재작성하지 않았다. 작업 시작과 종료 시 이 디렉터리는 Git 저장소가 아니므로 commit/diff/원격 PR을 만들었다고 보고하지 않는다. 실행 시 `.runtime`, `target`, `.next`, `test-results`에 생성되는 DB·로그·빌드·trace는 source와 구분해 ignore한다.

## 3. 시스템 아키텍처 변경 사항

기존 modular monolith와 독립 core 경계는 유지했다. Phase 0 후속 단계의 서버 저장·branch/diff를 이번 요청에 맞춰 개발 fixture 범위에서 앞당겼다. core preview만이 아니라 서버가 동일 TS reference CLI를 호출하며, 사용자 데이터·평가를 임의로 신뢰하지 않는다. Rust native/WASM은 여전히 Phase 3이며 production authoritative evaluation으로 전환한 것이 아니다.

DB 저장 adapter는 JPA 후보 대신 JDBC transaction이다. 개발 DB launcher는 Docker 없이 실제 PostgreSQL을 시작한다. 초안은 IndexedDB, 저장 이력은 PostgreSQL이다. Web Worker 대신 서버 평가 + AbortController를 사용하고 현재 입력이 바뀌면 이전 결과를 제거한다. 작은 UI에 Zustand/Query/Tailwind를 추가하지 않았다. 상세 대안과 대가는 [ADR-0004](adr/0004-phase1-executable-fixture-slice.md)에 기록했다.

## 4. 기술 결정·실행 환경

실제 검증: macOS 26.6.2 arm64, Node **26.13.1**, npm **11.20.0**, Next **16.4.6**, React **19.3.0**, TypeScript **5.9.3**, Spring Boot **3.5.16**, **Temurin 21.0.12.1+1**, Maven **3.10.0**, Flyway **11.7.2**, PostgreSQL **17.11**, Zonky **2.2.2**, Playwright **1.65.1**/Chromium.

초기에는 기본 JDK 27로 spike가 실행됐다. 공식 Boot 3.5 지원 범위 확인 후 설치된 Java 21을 추가 발견해 최종 Maven/API/E2E를 Java 21로 검증하고 launcher/CI도 맞췄다. Next/Boot/Postgres의 Phase 0 버전 표는 후보였고 이번에 실제 실행한 조합을 ADR로 고정했다. 최신 전체 스택이 실패했다고 주장하지 않는다.

KRW/µm/mW/bytes는 최대 30자리 정수 decimal string, 메모리 모듈 수/kit 수량은 정수, 시간은 ISO 8601 UTC다. UI는 mm/W로 표시한다. 금액·용량은 BigInt로 계산하고 정밀도 손실·음수·overflow를 거부한다. JSON Schema 1.0.0만 수용한다. 계약 변경 전략은 [datasets 안내](../datasets/README.md)에 있다.

공식 참고: [Next 설치](https://nextjs.org/docs/app/getting-started/installation), [Boot 3.5 시스템 요구사항](https://docs.spring.io/spring-boot/3.5/system-requirements.html), [Zonky native PostgreSQL](https://github.com/zonkyio/embedded-postgres). 문서 확인과 실제 실행 증거를 구분했다.

## 5. 실제 실행 명령

아래는 이번 작업에서 실제 실행한 명령이다. 긴 로그는 `.runtime/`에 남겼다.

```sh
npm install
npm ci --offline
npm run build:core
node scripts/generate-types.mjs
node scripts/validate-fixtures.mjs --write-manifest
npm run contracts
npm run db
npm run dev:api
npm run dev
npm run db:migrate
npm run db:seed
npm run format
npm run format:check
npm run lint
npm run typecheck
npm test
bash scripts/maven.sh -B -f apps/api/pom.xml package
npm run test:api
npm run test:e2e
npm run build
bash scripts/java.sh -jar apps/api/target/simbly-api-0.1.0.jar
npm run start --workspace apps/web
npm run engine:example -- unknown
npm audit --json
python3 scripts/validate_phase0.py
node --test scripts/verify_wireframe.cjs
```

`npm ci --offline`는 이 기기의 설치된 dependency cache로 lockfile 재설치를 확인하는 명령이다. 빈 cache의 네트워크 독립 설치를 주장하지 않는다. 첫 실행 가이드와 각 터미널·환경 변수는 [README](../README.md)에 있다. 독립 DB 명령은 migration과 idempotent seed를 같은 초기화 경로로 함께 실행한다.

## 6. 테스트 결과

| 검증 | 실제 결과 | 범위·증거 |
| --- | --- | --- |
| TypeScript/core + Next build | PASS | `.runtime/build.log`, API executable JAR package 성공 |
| Format / Lint / Type check | PASS | JS/TS/CSS/JSON/YAML·Java 포맷, ESLint, core/web/E2E TS 검사 |
| Contract validation | PASS | 생성 타입 일치, 19개 fixture·19가격·11시나리오, schema/semantic validator |
| Core + contract unit | **27 PASS**, 0 fail | `.runtime/core-test.log`; 규칙·Unknown 3상태·복합 위반·단위·경계·결정성·diff·독립 CLI |
| DB + API integration | **13 PASS**, 0 fail | `apps/api/target/surefire-reports/`; clean migration/seed/FK·불변성·rollback·동시 수정·멱등성·교차 build·TS/Java 큰 정수 왕복·외부 origin 거부 |
| Browser E2E | **5 PASS**, 0 fail | `test-results/e2e-results.json`, `.runtime/e2e-test.log`; 실제 Chromium→Next→Spring→PostgreSQL→Node CLI |
| Phase 0 구조·링크 검사 | PASS | `scripts/validate_phase0.py`; 문서/와이어프레임 보존 확인 |
| Phase 0 prototype regression | **7 PASS**, 0 fail | 기존 VM wireframe 테스트; 제품 테스트 수와 별도 |
| Dependency audit | **0 vulnerabilities** | npm audit, npm dependency 범위만. Java dependency 보안 전체 검증을 의미하지 않음 |
| Chrome 수동 UI 확인 | 확인 | 실제 로컬 빌드에서 CPU dialog 조회→선택→210,000원/Unknown Inspector 갱신, 버튼 focus 복귀, 현재 창 폭 screenshot 검토 |

제품 자동 테스트는 **45개(27+13+5)**다. 7개 prototype 테스트와 합쳐 제품 coverage로 부풀리지 않는다. E2E 주요 시나리오는 mock이 아니다. 응답 역전 검증에서만 실제 서버 응답 전달을 지연했다. 저장 실패는 테스트 DB에 해당 build만 실패하는 trigger를 주입해 실제 transaction을 실패시켰다. JUnit은 별도 temporary PostgreSQL cluster, E2E는 개발 견적과 분리된 `simbly_e2e` DB다.

**CI YAML 작성과 로컬 검증 완료**다. GitHub 원격 CI 실행·통과는 미수행이다. 현재 Git remote/저장소가 없어 원격 결과 URL은 없다. Linux runner 실행·여러 브라우저·전체 접근성·부하/성능 benchmark는 검증하지 않았다.

## 7. Acceptance Scenario A–E

| 시나리오 | 실제 수행·결과 |
| --- | --- |
| A — Valid | 브라우저에서 8개 정상 Fixture 선택, **1,065,000원**과 범위 내 Compatible 확인, DB 저장, 페이지 새로고침, **API 프로세스 종료·재실행**, 새 브라우저 context에서 My Builds 재조회 성공 |
| B — Invalid | CPU A + Board B의 socket Incompatible와 LAB-A/LAB-B 근거·관련 부품 확인. Board A로 교체하면 해당 오류 해소 |
| C — Unknown | G1 Undocumented의 lengthUm 누락 → COMP-08 Unknown / Inspector 미확인. Compatible로 표시하지 않음 |
| D — Branch | 저장한 원본 Revision에서 GPU experiment 분기, GPU Short→Long OC 교체·새 Revision 저장. 원본 JSON 전체 불변, base 고정, replaced GPU·**100,000원** delta·호환성 변화 확인 |
| E — Failure | DB trigger로 Revision insert 실패→UI 저장 오류/초안 보존, Revision 수·head 유지. 없는 부품 참조 422/오류 계약 검증. trigger 제거 후 재시도 성공. JUnit에서는 설치 항목 insert 중간 실패까지 주입해 부분 Revision/항목이 남지 않음 확인 |

## 8. 미구현 기능

Rust/WASM, 전체 solver/최적화·FPS/실측 benchmark·소비전력 추정·3D/geometry/CFD·실시간 가격·크롤러·production import·운영 admin·인증/계정·공유·결제·소셜·운영 배포는 구현하지 않았다. 잠금/예산/목적·resolution, branch rename/delete/apply/자동 merge/restore, JSON import, 완전한 offline catalog 및 모든 후속 화면도 제외했다. 초안 JSON export만 제공하며 이를 import 기능으로 표현하지 않는다.

BIOS·CPU 지원표·전원 connector·PSU form·storage/M.2/PCIe topology·radiator/메모리 간섭 같은 후속 규칙은 미구현이다. `Compatible`는 report에 표시한 **초기 fixture 규칙 범위**에서만 유효하며 실제 PC 전체 장착 가능/구매 적합 보장이 아니다. PSU Warning은 가상 권고 PSU 값 비교일 뿐 전력 모델이 아니다.

## 9. 데이터·외부 의존 제약

실제 SKU 사용권·지속 가격 공급·benchmark 데이터는 여전히 미확보다. 실제 dataset·외부 API·유료 계정·개인정보를 연결하지 않았다. 모든 가격·사양은 fixture 표시와 source/version을 유지한다. 데이터 공개 DG-1–5와 Rust conformance TG-4는 닫혀 있다.

신규 환경은 npm/Maven 다운로드와 플랫폼별 PostgreSQL 바이너리 실행 권한이 필요하다. macOS ARM resolver는 x64 fallback 경고를 냈으나 실행 서버는 arm64/17.11로 보고했다. 다른 OS는 미검증이다. DB launcher는 root로 실행할 수 없고 trust 인증을 사용하는 개발 loopback용이다. 운영 DB 구성·backup/restore rehearsal·배포 검증은 별도 작업이다.

## 10. 해결한 문제·알려진 한계

검증 중 Maven cache lock의 sandbox 쓰기 제한은 승인된 실행으로 해결했다. Spring 프록시 객체의 필드 직접 접근을 health 메서드/DI로 바꿨다. Fixture 포맷 변경 후 checksum 불일치는 manifest 재생성으로 해결했다. 기존 문서 검사기가 node_modules를 순회하던 문제는 프로젝트 문서 범위로 제한했다. E2E Next announcer와 alert 선택자가 겹친 오류, 재시작 test의 request fixture 누락을 수정하고 E2E 파일 타입 검사를 추가했다. 이전 실패를 최종 성공으로 기록한 것이 아니라 수정 후 실제 재실행했다.

남은 한계:

- 인증 없는 로컬 전용이다. profile/loopback/origin 경계는 운영 auth 대체물이 아니다. 전체 보안·Java dependency vulnerability audit는 미수행이다.
- API 재시작 시 E2E 로그의 짧은 ECONNREFUSED는 의도한 중단 구간이다. readiness 후 저장 결과를 조회했다. Maven optional repository metadata 401 및 Surefire native stream 경고가 있었으나 최종 build/test는 성공했고 XML report는 13 tests / 0 failures / 0 errors다.
- CLI process 실행 overhead·높은 동시성/성능·메모리 한계는 측정하지 않았다. 동시 2개·실행 8초·출력 상한을 둔다.
- UI catalog/build 목록의 최초 로드는 100개 한도이며 현재 fixture 규모를 검증했다. 대규모 목록·정렬·필터·이력 pagination 확장은 후속이다.
- 단일 활성 workspace를 복원한다. Branch별 초안은 보관하지만 새 견적/다른 build 열기는 현재 활성 초안을 전환한다. 브라우저 간 draft sync, 저장 실패한 초안의 자동 충돌 병합은 없다. 409 후에는 이력 확인/JSON export로 사용자 초안을 보존할 수 있다.
- IndexedDB 차단/quota·storage 손상·전체 offline·모든 네트워크 장애를 E2E로 전수 검증하지 않았다. 실패 안내/export는 제공한다. 작은 창에서는 Inspector를 아래로 배치하며 tablet drawer는 후속이다.
- Browser host 연결은 사용할 수 없어 수동 확인은 CUA의 Chrome native UI를 사용했다. 자동 E2E는 실제 Playwright Chromium으로 실행했다. Chrome 수동 확인은 현재 창 폭의 일부 흐름이며 전체 화면/상태/접근성 검증이 아니다.
- Git 초기화·remote CI·운영 게시를 하지 않았다. 기존 Phase 0의 TG-1–3 중 Worker/JPA 후보의 원래 항목은 그대로 실행한 것이 아니라 ADR-0004의 서버 평가/JDBC로 조정했다.

## 11. Phase 2 진입 조건

이번 fixture slice를 기준선으로 사용한다. 다음 작업은 초안 전환·복구/실패 UX 보완, keyboard/반응형·접근성 검증, selector 필터/정렬·대규모 paging·가격 freshness·잠금/예산·JSON import로 좁힌다. 변경마다 schema/fixture/regression과 불변 Revision·Unknown·stale response 게이트를 유지한다.

Rust 전환 전에 같은 계약의 reference/native/WASM conformance와 프로세스 제한·성능 실험을 계획한다. 공개 구매 판단용 데이터는 DG-1–3, FPS/예측은 DG-4–5를 충족해야 한다. 원격 저장소를 연결한 뒤 실제 GitHub Actions 결과를 확인한다. 이 로컬 Phase 1 완료가 Phase 2 전체·실데이터 공개·운영 준비의 완료는 아니다.
