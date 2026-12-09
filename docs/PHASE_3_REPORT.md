# Phase 3 — Core Engineering & Constraint Optimization 보고

기준일: **2026-11-26 KST**. 완료 범위는 **로컬 Fixture 기반 Simbly Engine v1과 기존 제품 통합**이다. 실제 시장 최적 견적·실제 FPS/전력 정확도·운영 서비스 완성을 의미하지 않는다. 사전 검토와 위험 분석은 [구현 계획](PHASE_3_PLAN.md), 모델·규칙·알고리즘·카운터 정의는 [ENGINE_V1](algorithms/ENGINE_V1.md)에 있다.

## 1. 구현된 엔진 기능

독립 TypeScript domain/constraints/search/optimization/explanation/power/runtime API를 구현했다. 확장 registry, unary/binary/global 규칙, partial validation, strict/exploratory, exhaustive/greedy/backtracking/forward checking/cost branch-and-bound, fixed/MRV/degree ordering, 완성 구성 Pareto, 실제 통계, deadline/node/cancel, JSON CLI가 실행된다. UI·HTTP·DB·LLM에 직접 의존하지 않는다.

## 2. 기존 엔진 대비 변경

기존 9개 `evaluate`/`diff` 계약과 immutable Snapshot/Revision/19개 component version은 유지했다. 신규 `Engine*` schema, `engine.ts`, `domain.ts`, `constraints.ts`, `solver.ts`, `power.ts`와 CLI operation을 추가했다. 저장된 예전 Unknown/평가 version을 재작성하지 않는다. Inspector는 기존 검사와 실시간 v1 확장 coverage를 구분한다. Rust/WASM은 실익 근거가 없어 추가하지 않았다([ADR-0006](adr/0006-phase3-typescript-constraint-solver.md)).

## 3. 제약조건 모델

분류별 유한 변수와 SKU×수량 domain을 사용한다. 기본 8개 필수 부품, 명시적 iGPU 모드, 동일 Memory/Storage SKU 수량을 지원한다. 예산·최소 byte·lock/exclusion은 hard, 제조사/부품 유지 목적은 soft다. BIOS는 support membership, connector는 native EPS8/PCIe8 count, storage는 명시적 interface pool·조건부 slot availability, radiator는 profile별 명시 envelope 범위다. 실제 보드별 규칙을 상수로 발명하지 않았다. 미지원 topology/장착/케이블/혼합 부품은 limitations에 남긴다.

## 4. 사용한 탐색 알고리즘

Exhaustive는 모든 leaf를 검증하며 partial/budget bound가 없다. Greedy는 한 경로의 가격순 선택 기준선이다. Basic backtracking은 확정 partial 위반에서 prune한다. Forward checking은 남은 domain을 임시 할당해 검사하고 복사된 domain으로 상태를 복원한다. Optimized는 MRV/degree tie-break + forward checking + 단일 비용 B&B를 결합했다. AC-3/개별 SKU dominance/외부 solver wrapper는 구현하지 않았다.

## 5. 선택 이유

작은 데이터에서 참조 정답과 설명 가능한 안전성 증명을 먼저 확보하기 위해 유한 domain과 직접 구현한 재귀 탐색을 선택했다. JS BigInt로 금액·byte·전력을 계산한다. 변경된 domain과 정렬을 입력 객체에 되돌려 쓰지 않는다. 도메인 압축/증분 trail 같은 최적화보다 검증 가능성을 우선했다. 결합 전략이 항상 더 빠르지는 않으며 실제 비교를 아래에 남겼다.

## 6. 최적해 보장 조건

정확 탐색이 정의한 공간을 모두 소진하고 안전한 pruning만 적용했을 때 Optimal이다. 가격/목적 데이터가 있는 후보와 선언한 Unknown 정책 범위에 한정한다. Strict는 검증 가능한 subset, Exploratory는 provisional 후보를 포함한 공간이다. coverageIncomplete=true의 Optimal은 모든 하드웨어 사양이 검증됐다는 뜻이 아니다. 제한 종료는 Timeout/Cancelled와 guaranteed=false다. Greedy는 해가 있으면 Feasible, 실패해도 불가능을 증명하지 않으며 Unresolved 또는 InsufficientData다. 빈 후보를 Feasible로 표현하지 않는다.

## 7. 가지치기 안전성

확정 hard 위반만 partial/forward prune한다. Unknown/Incomplete는 유지한다. 현재 가격 + 남은 각 domain 최저 가격 합은 비음수 비용의 안전한 하한이다. 미확인 가격은 bound에서만 0 하한, leaf에서는 데이터 부족이다. 단일 cost 목적에서 하한이 incumbent보다 엄격히 큰 분기만 제거한다. 다른 목적에는 임의 성능 bound를 사용하지 않는다. Pareto dominance는 완성 구성에만 적용한다. 개별 부품 점수·가격만으로 제거하지 않는다.

검증 중 변수 선택 순서에 따라 candidate ID가 달라지는 문제를 canonical category 정렬로 수정했다. 복합 connector/BIOS의 확정 위반이 다른 Unknown에 가려지지 않는 테스트도 추가했다. 잠금 수량과 명시적 quantity domain이 충돌하면 domain을 비워 해 없음으로 처리한다. 이 수정 후 차등 검사를 다시 실행했다.

## 8. 복잡도 분석

최악 시간은 domain 크기의 곱에 비례하는 지수 탐색이다. Forward checking은 노드마다 남은 후보 수×규칙 평가 비용을 추가한다. m축 Pareto archive 갱신은 후보당 O(F×m), recursion domain 복사는 최악 O(k×N), archive는 O(F×snapshot 크기)다. F는 10000개에서 중단하며 출력 cap은 최대 100개다. 현재 registry 전체 재평가와 evidence 생성 비용이 있어 dense 데이터에서 propagation이 더 느릴 수 있다. [정의·자세한 분석](algorithms/ENGINE_V1.md)을 참조한다.

## 9. Unknown 데이터 처리

선택되지 않은 분류는 partial Incomplete, 선택한 부품의 사양 부족은 Unknown이다. 같은 완성 구성의 partial/full 결과 일치와 확정 위반 우선순위를 검사했다. Strict는 hard Unknown을 검증된 결과에서 제외하고 데이터 부족을 실제 비호환과 구분한다. 권고 규칙만 Unknown이면 hard 해는 보존하지만 fully verified로 승격하지 않으며 이를 별도로 검사했다. Exploratory는 provisional/verified=false와 missingFields를 반환한다. 가격이나 선택 목적값이 없으면 양 정책 모두 순위를 만들지 않는다.

원래 19개 Fixture에는 BIOS/connector 등 새 필드가 없다. 이를 불변 version에 임의로 추가하지 않았다. 따라서 현재 제품 UI의 Strict는 보통 InsufficientData, Exploratory는 잠정 후보다. Builder의 초기 규칙 통과도 확장 전체 통과로 표시하지 않는다. 독립 synthetic catalog는 해당 값을 명시해 Strict 성공과 최적성을 검증한다.

## 10. 실제 실행 명령

```sh
npm test
npm run test:api
bash scripts/maven.sh -B -f apps/api/pom.xml package
npm run test:e2e
npm run format
npm run format:check
npm run lint
npm run typecheck
npm run contracts
npm run build
npm run datasets:synthetic
npm run --silent engine -- catalog datasets/fixtures/hardware.json
npm run --silent engine -- optimize datasets/synthetic/small.json --output /tmp/simbly-result.json
npm run --silent engine -- solve datasets/synthetic/multi-objective.json
NODE_ENV=production npm run benchmark:engine
python3 scripts/validate_phase0.py
node --test scripts/verify_wireframe.cjs
```

브라우저 검증은 개발 DB를 `npm run db`로 먼저 실행했다. 초기 sandbox에서 Maven cache lock 쓰기와 loopback 접근이 제한되어 승인된 실행으로 전환했고, DB가 없던 첫 E2E 시도는 연결 실패했다. 이후 실제 PostgreSQL 실행 후 기준/회귀 테스트를 통과했다. 환경 실패를 테스트 통과로 계산하지 않았다.

## 11. 테스트 결과

기준 상태: core/contract **27**, API/DB **17**, Chromium **15** = 기존 제품 **59**와 prototype **7** 통과를 먼저 확인했다. 최종 상태: core/contract **47**, API/DB **23**, Chromium E2E **18** = 제품 **88** 통과, prototype **7** 별도 통과. 기존 테스트를 삭제하지 않았으며 새 engine 20/API 6/E2E 3개가 추가됐다.

Engine 테스트에는 5개 정확 전략 차등 비교와 엔진 규칙·objective·dominance 함수를 호출하지 않는 독립 수식 oracle, 12개 seed 속성, 추가 20개 가격/치수 변형, Pareto 전체/동률/cap, quantity/lock/exclusion, InvalidInput/빈 domain/데이터 부족/불가능 예산/timeout/cancel/error가 포함된다. API는 실제 임시 PostgreSQL, E2E는 별도 simbly_e2e DB다. format/lint/type/contracts/production build와 Phase 0 문서/프로토타입 검사도 실행했다. [검증 자료](testing/phase3/README.md)와 보존된 결과 JSON을 참조한다.

## 12. 벤치마크 환경

Apple M2 / arm64 / 메모리 16 GiB / Node 26.13.1 / V8 14.6 / TypeScript 5.9.3의 로컬 macOS에서 컴파일된 ES2022 코어를 production 환경 변수로 실행했다. 컴파일된 코어와 생성기의 SHA-256, 정확한 OS release와 engine/run 설정은 [summary.json](../benchmarks/phase3/summary.json)에 자동 기록했다. warm-up 1회 + 측정 5회, 9 dataset × 7 variant × 5 = **315 runs**, 동시 측정 1개, 300ms/100000 nodes 제한이다. p50/p95는 nearest rank이며 5회 p95는 관측 최댓값이다. 메모리는 GC/공유 heap의 신뢰성 문제로 보고하지 않았다.

## 13. 원본 측정 데이터

[raw.json](../benchmarks/phase3/raw.json), [raw.csv](../benchmarks/phase3/raw.csv), [summary.json](../benchmarks/phase3/summary.json), [요약표](../benchmarks/phase3/SUMMARY.md), [지연시간 차트](../benchmarks/phase3/latency.svg), [dataset manifest](../datasets/synthetic/manifest.json)를 제공한다. 생성 seed는 20261126, LCG 계수/크기/제약을 manifest에 기록했다. small/dense는 완전 호환 topology, sparse는 socket 연결 제한, large는 96개 부품이다. 시장 전체 규모를 모사했다고 주장하지 않는다.

## 14. 알고리즘별 비교 결과

작은 데이터의 정확 전략들은 같은 최적 목적값을 반환했고 Pareto는 완전 탐색 및 독립 dominance 검사와 일치했다. 이 synthetic 조건에서는 단일 비용 B&B가 결합 optimized보다 빠르다. Forward checking은 sparse의 노드 수를 줄였지만 registry 반복 평가 비용으로 elapsed가 늘 수 있었다. large exhaustive/backtracking/forward 계열은 제한 종료였으며 B&B가 완료한 같은 문제의 비용값이 있을 때만 gap을 계산했다. Timeout의 gap이 0이어도 그 실행 자체의 최적성 보장은 false다.

최신 실측 수치는 아래 자동 삽입 표와 전체 [SUMMARY](../benchmarks/phase3/SUMMARY.md)를 따른다. 목표 향상률에 맞춰 수치를 조정하지 않았다. CLI cold start·JSON serialization·HTTP·DB는 이 측정에서 제외되며 JIT/cache/order와 host background load는 완전히 격리하지 않았다. 독립 범용 solver 비교와 메모리 측정은 미수행이다.

| Dataset | 알고리즘 | p50 ms | p95 ms | 노드 p50 | 상태 |
| --- | --- | ---: | ---: | ---: | --- |
| small | exhaustive | 30.04 | 32.16 | 511 | Optimal |
| small | forward-checking | 94.58 | 96.28 | 511 | Optimal |
| small | branch-bound | 0.77 | 0.89 | 17 | Optimal |
| small | optimized | 6.23 | 6.40 | 17 | Optimal |
| sparse | exhaustive | 24.72 | 25.42 | 511 | Optimal |
| sparse | forward-checking | 45.41 | 45.89 | 259 | Optimal |
| sparse | branch-bound | 0.71 | 0.72 | 17 | Optimal |
| sparse | optimized | 5.52 | 5.63 | 16 | Optimal |
| large | exhaustive | 300.05 | 300.67 | 3920 | Timeout |
| large | forward-checking | 300.04 | 300.27 | 2009 | Timeout |
| large | branch-bound | 6.53 | 6.79 | 97 | Optimal |
| large | optimized | 185.47 | 186.66 | 97 | Optimal |

## 15. UI 통합 검증 결과

기존 Studio 모드에 실제 Optimize를 활성화했다. 예산·최소 메모리/storage·필수 분류·잠금·제외·선호 제조사·목적·Unknown 정책을 입력하고 실제 서버 core를 실행한다. 진행 퍼센트나 mock 후보는 없다. ready/running/completed/no solution/insufficient/timeout/cancel/error 상태를 구분한다. 후보 가격·목적·전력 data 부족·호환성·unknown·선택 변경과 기술 통계를 표시한다. 현재 부품과 비교, 새로운 견적, transactional 실험 Branch 저장이 연결된다.

E2E는 CPU/GPU만 선택한 build → GPU 잠금 → 120만원/최소 사양 → 실제 탐색 → 후보 근거 → 비교 → 8개 부품 Branch 저장 → 원본 JSON 전체 일치를 확인했다. 저장 후 Inspector의 확장 미확인 상태도 확인했다. 1440/900/390px에서 가로 overflow 없음, 다크/모바일 PNG를 열어 검토했다. 실제 진행 중 취소는 CLI signal/library callback/API child까지 검사했다. 작은 UI 카탈로그에서 취소 버튼을 누를 수 있는 충분한 장시간 탐색을 별도로 보장한 브라우저 시나리오는 없다.

## 16. 기존 기능의 회귀 여부

기존 제품 59개가 포함된 전체 suite에서 심각한 회귀를 발견하지 않았다. 부품 조회·선택·예산·잠금·Inspector·DB 저장·Revision·branch·복원·비교·offline/409 초안 보존·반응형·다크를 다시 검사했다. 원본 head를 바꾸지 않는 Branch 생성/저장을 한 transaction으로 추가했고 실패 시 orphan Branch도 rollback하는 실제 DB 검사를 통과했다. 반복 실행으로 저장 견적이 100개를 넘었을 때 기존 Studio 목록이 UUID pagination의 앞 100개만 사용해 새 견적을 누락하는 문제를 발견했다. Studio projection만 최근 Revision 시각 순으로 100개를 선택하도록 수정하고 정렬 API 테스트와 100개 이상이 누적된 실제 E2E DB에서 재검증했다. 기존 cursor API 계약과 저장 데이터는 유지했다. 원격 CI는 YAML만 갱신했으며 실행한 것으로 보고하지 않는다.

## 17. 실제 데이터 확보 현황

[데이터 Gate 갱신](data/PHASE_3_DATA_REVIEW.md): 사양·가격·benchmark·사진·geometry 승인 source는 새로 확보하지 못했다. AMD/Intel 공식 조건을 다시 열람했고 OpenBenchmarking legal은 403이었다. 열람과 사용권은 구분했다. DG-1–5는 미충족이며 실측 FPS 데이터는 0건이다. Synthetic 엔진 시간 benchmark를 GPU 성능 benchmark로 표현하지 않는다.

## 18. 미구현·미지원 기능

Rust/native/WASM parity, AC-3, 증명 없는 component dominance, weighted normalized score, 외부 일반 solver 비교, mixed Memory/Storage SKU/slot placement, multi-GPU, bundle cooler provenance, 재사용 acquisition cost=0, 임의 BIOS 버전 비교, 어댑터/cable topology/12V-2x6, 자세한 PCIe topology·RAM/쿨러 간섭, 실제 FPS·peak/AC/열·3D·실시간 가격·production importer·운영 인증·배포는 미구현이다. 실제 verified capability 목적이나 정밀 전력 모델을 지원한다고 주장하지 않는다.

## 19. 알려진 문제와 기술적 한계

탐색은 NP-hard의 유한 모델이며 큰 domain/다목적 frontier에서 제한 종료될 수 있다. cooperative 제한은 한 평가·serialization을 선점하지 못한다. JSON subprocess 시작/직렬화 비용이 있다. Forward checking의 전체 registry 재평가가 dense/작은 문제에서 손해다. Frontier 10000/출력 cap은 완전성을 제한한다. API cancel은 durable queue가 아니고 시작 전 DELETE와 POST의 도착 순서에 따른 race가 있을 수 있다. API process 재시작 후 job 복구는 없다. Branch 생성 요청의 네트워크 재시도 idempotency는 미지원이다. 원래 제품 Fixture는 확장 hard 사양이 부족해 fully verified v1 결과를 제공하지 못한다. 테스트는 이 한계를 성공처럼 숨기지 않는다.

## 20. Phase 4 진입 조건

기술적으로 fixture engine 실험은 가능하다. 실제 제품 분석 범위를 확장하기 전, 허가된 spec/price 공급과 immutable 보관권, 최소한의 완성 구성별 BIOS/connector/topology evidence, benchmark 접근/재사용 권한 또는 자체 측정 예산·조건·raw logs를 확보해야 한다. 확보 불가하면 사양 충족·비용 비교까지만 지원한다고 범위를 결정한다. 실제 성능 모델은 독립 평가/재현성/coverage Gate 뒤 활성화한다. 운영 인증·공개 배포는 별도 단계다.
