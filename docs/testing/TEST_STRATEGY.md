# TEST_STRATEGY — 검증·벤치마크 계획

상태: 제품 테스트 계획, 제품 테스트 미실행 · 기준일: 2026-11-25 KST

## 1. 검증 계층과 실행 시점

| 계층 | 대상/도구 후보 | 시작 / 실행 |
| --- | --- | --- |
| Schema/Data validation | JSON Schema valid/invalid examples, source/unit/rights/duplicates | Phase 1 / 모든 PR·import |
| Unit | TS reference(내장 runner 또는 Vitest), Rust cargo test, Java JUnit | 해당 모듈 첫 구현 / PR |
| Property-based | Rust proptest 후보, TS fast-check 후보 | Phase 1 계약·Phase 3 solver / PR 고정 seed+야간 확장 |
| Regression | ruleId+scenario+expected result, catalog/rules version | 규칙 추가 시 / PR·데이터 게시 |
| Integration | PostgreSQL Testcontainers 후보, Flyway·repository·CLI port | Phase 1 / PR |
| API | catalog filters, revisions/jobs/admin, authz matrix | API별 / PR |
| E2E | Playwright 후보, seeded fixture·fake clock/network | Phase 2 / 핵심 PR·release |
| Security | unauthorized/IDOR/CSRF/import limits/SSRF/share revoke·deps/secrets | Phase 1 최소 권한, Phase 6 전체 / PR·release |
| Accessibility | semantic checks+axe 후보+keyboard/screenreader 수동 | Phase 2 / 변경 UI·release |
| Benchmarks | Rust Criterion 또는 CLI harness, API load, browser trace | Phase 2–3 / 전용 환경·관련 변경 |
| Model validation | split manifest·leakage·metric·coverage | DG-4 이후 / 새 model/dataset마다 |

도구 이름은 도입 후보이며 설치하지 않았다. 실제 버전·라이선스·호환성은 해당 Phase에 고정한다. 핵심 정확도·불변 조건을 검증하는 테스트를 우선하고 UI 구현과 똑같은 계산을 반복하는 테스트를 만들지 않는다.

## 2. 필수 불변 조건과 반례

| ID | 불변 조건 | 검증/반례 |
| --- | --- | --- |
| INV-01 | 동일 canonical 입력+버전의 규칙 의미 결과 동일 | 순서·locale·native/WASM 차이를 주고 canonical report 비교. timing은 제외 |
| INV-02 | 모든 solver 반환 후보는 완성·mandatory constraints 만족 | 결과를 독립 full validator로 다시 검사, 여러 동시 오류 fixture |
| INV-03 | acquisition budget 초과 없음 | 정확히 경계, 1원 초과, big integer, missing price, mixed currency |
| INV-04 | locked componentVersion/quantity 보존 | CPU·GPU·팬 잠금, excluded/예산과 모순, apply 충돌 |
| INV-05 | Unknown은 Compatible 아님 | missing BIOS/connector/length, unsupported predicate, 빈 구성 |
| INV-06 | 분기·원본 snapshot 불변 | fork 후 양쪽 수정·저장·복원, 객체 참조 공유 검사, 기존 hash 비교 |
| INV-07 | 지원 범위 밖 수치 예측 없음 | 다른 driver/preset/RT/FG/game version·없던 CPU–GPU pair |
| INV-08 | 최적성 주장은 증거 있는 범위에서만 | timeout/node limit/truncated frontier/greedy/unknown exclusion |
| INV-09 | 최신 입력과 평가 일치 | A 요청 느리게/B 요청 빠르게 반환, A가 B inspector 덮지 않음 |
| INV-10 | 과거 평가는 catalog/price 변경에 덮이지 않음 | 새 catalog 게시 후 R1 재조회·common valuation 비교 |
| INV-11 | 권한 미확인/fixture production 게시 불가 | mixed manifest·만료 권한·권한 없는 관리자 호출 |
| INV-12 | 시각화 상태가 물리 설치를 바꾸지 않음 | exploded/visibility/orbit 전후 geometry report 동일 |

## 3. 알고리즘 correctness 실험

자체 생성 4–8개 변수, 변수별 2–5개 값, 고정 seed 1000개를 작은 oracle suite로 제안한다. 제품 성능값 대신 의미가 명시된 가상 목적값을 사용한다. exhaustive의 feasible set·optimum·전체 Pareto set과 backtracking/B&B 결과를 비교한다. 후보 동률·0해·단일 해·예산 경계·잠금/제외 충돌·conditional constraints·unknown 데이터·nonadditive CPU–GPU 목적 fixture를 포함한다.

Pruning별 toggle ablation: filtering/propagation/budget/bound/dominance 각각 켜고 꺼도 완전 탐색 결과가 같아야 한다. unsafe bound와 compatibility signature가 다른 저가 SKU 반례를 회귀 fixture로 보존한다. deadline 없는 deterministic node-budget 모드에서 순서·seed를 고정한다. Pareto cap/timeout mode는 완전 frontier 동일성 대신 `반환 후보 feasible + 보장 false`를 검증한다.

추가 property: budget 증가 시 제한 없는 min-cost feasible set은 줄지 않는다; exclusion을 추가하면 feasible set이 늘지 않는다; input domain 순서 변경은 결과 의미를 바꾸지 않는다; 비용 동일 재사용 표시가 성능을 바꾸지 않는다. 성능 모델의 단조성 등 실제로 보장되지 않는 성질을 테스트 불변 조건으로 강제하지 않는다.

## 4. 시나리오·요구사항 추적

| 시나리오 | 요구사항 | 핵심 검증 |
| --- | --- | --- |
| SC-01 구성/restore | REQ-01,03,04,08,17 | selector·모드 이동·새로고침·가격 부분합 |
| SC-02 여러 호환 오류 | REQ-02,04,05 | socket+DDR+clearance 동시 설명·해결 |
| SC-03 데이터 누락 | REQ-05,12,18 | Unknown/N/A·power subtotal·freshness |
| SC-04 분기와 원본 변경 | REQ-06,07 | base 고정·multi-part diff·apply conflict·restore |
| SC-05 저장/API/offline | REQ-08,14,17,19 | draft 보존·quota·retry·idempotency·JSON import 검증 |
| SC-06 solver 제약 | REQ-09,10 | locks·budget·reuse·exclusion·NoSolution/Timeout |
| SC-07 benchmark 범위 | REQ-11,12 | measured/predicted 분리, Low/interval 미확인 |
| SC-08 사용자/공유 | REQ-14,15,19 | owner isolation·token revoke·비공개 revision |
| SC-09 import | REQ-16,18,19 | rights gate·dup detection·rollback·audit |
| SC-10 assembly | REQ-13,20 | placement·조건부 clearance·fallback·근사 한계 |

이 표와 화면 명세의 ID를 E2E 파일명/테스트명에 연결한다. ID 연결은 coverage 존재를 뜻하지 않으며 실제 테스트 파일·실행 결과를 Phase별 보고에 추가한다.

## 5. API·보안·운영 테스트

권한 matrix: guest public read/own guest job만, member own build/job만, share token은 허용 revision의 public projection만, admin은 import/source/rules. 모든 read와 mutation에서 타 사용자 ID·동일 build가 아닌 revision 참조·branch lock·job owner·공유 철회 후 접근을 검사한다. signed-in 상태라도 관리자 권한 없으면 publish 금지.

import 테스트: malformed CSV/JSON, oversized/deep payload, unknown enum, negative/overflow, HTML/script in name, URL scheme, archive zip bomb(지원 시), source SSRF, duplicate checksum, partial failure, publish concurrency. secrets는 fixture·로그·export에 없어야 한다. OIDC callback state/PKCE, session cookie/CSRF, CORS, SQL parameter binding은 실제 auth 도입 시 검증한다.

장애 주입: DB unavailable, CLI crash/invalid JSON/stderr overflow/timeout, lost browser worker, cancelled job, API restart during import, IndexedDB transaction failure, permission revoked, migration 실패. 기대: 기존 published version 유지, 원본 draft 보존, job lease 복구, 저장 성공 오표시 없음. backup은 성공 로그만 보지 않고 새 DB로 restore 후 revision/hash·권한 데이터 검증한다.

## 6. 성능 측정 프로토콜 — 수치 전부 목표/계획

기준 장비는 아직 정하지 않았다. 매 실행마다 CPU/RAM/OS/전원 모드, compiler/runtime/package versions, build flags, git commit, dataset/rules/model hash, seed, 입력 수/크기, 동시성, warm/cold 여부를 기록한다. CI VM 수치를 사용자 장비 수치로 대체하지 않는다.

| 항목 | 실험 입력·반복 제안 | 산출 |
| --- | --- | --- |
| compatibility latency | 고정 완성/부분/오류 구성, cold 30회·warm 1000회 | p50/p95/p99·범위·샘플, native/WASM·직렬화 구분 |
| optimization | 작은 oracle/중간 34 SKU/확장 synthetic, seed 고정 30회 | 탐색 시간·nodes/leaves·prune reason·해 수·optimality·timeout 수 |
| memory | CLI process peak RSS, WASM linear memory+worker/browser 분리 | bytes/측정 방법·sampling 간격·peak 미포착 한계 |
| API | read/write/job start, concurrency 1/10/50, 30s warmup+60s×3 | p50/p95/p99/error rate/throughput·DB/CLI span |
| frontend | production build, 캐시·네트워크 고정, 부품 변경 30회 | interaction→Inspector paint latency, long tasks, React profiler·메모리 |
| model | 고정 train/calibration/test manifest | MAE/RMSE/MAPE 정의·건수·coverage/폭·subset·baseline |

초기 latency 목표는 [PRD](../product/PRD.md) 참조. 벤치마크는 raw machine-readable 결과, 요약표, 실행 명령, 환경 manifest를 `benchmarks/results/<run-id>/`에 저장한다. 현재 이 경로의 측정 결과는 없다. p95 개선을 주장하려면 동일 조건 반복과 변동성을 제시한다. 취약한 deadline 탐색 비교는 결과 품질과 후보 수를 시간과 함께 보고한다.

## 7. Model·데이터 검증

허가·중복·hardware/software condition 완전성·날짜·FPS metric 정의·outlier 검토를 통과하지 못한 row는 격리한다. 반복 run을 독립 hardware pair처럼 세지 않는다. group split을 코드로 검증하고 preprocessing leakage를 확인한다. interval coverage는 테스트 표본과 subset별로 제공하며 작은 표본의 한계를 명시한다. 모델의 출시 제안 gate는 [ENGINE_SPECIFICATION](../algorithms/ENGINE_SPECIFICATION.md) 기준이다.

## 8. CI/릴리스 게이트

PR: schema examples→type/unit/property fixed seeds→API integration/migration→build→critical E2E. nightly는 확장 property·oracle·지원 browser matrix. 보안/성능은 전용 환경과 release gate로 보완한다. 변경과 관련 없는 전 테스트 무한 반복은 하지 않는다.

릴리스 필수: critical correctness/security 실패 0, 사용권·지원 범위 확인, 요구사항별 실제 결과, migration/backup restore, keyboard/screenreader spot-check, known limitations 공개. 실패 테스트를 삭제하거나 threshold를 몰래 낮추지 않는다. 목표 조정은 ADR과 원인·사용자 영향으로 기록한다.

## 9. Phase 0에서 검증하는 범위

문서 13개 존재·로컬 링크·wireframe ID·요구사항 ID·script 구문·정적 파일 참조·프로토타입 화면/상태 흐름을 확인한다. 이는 엔진/API/model 테스트가 아니며 실제 결과는 [Phase 0 수행 보고](../PHASE_0_REPORT.md)에 별도 기록한다.
