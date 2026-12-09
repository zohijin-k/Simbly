# Simbly Engine v1 — 모델, 알고리즘, 실행 계약

2026-11-26 KST. 구현: `packages/engine-reference/src/engine.ts`. [Phase 0 명세](ENGINE_SPECIFICATION.md)는 당시 설계이며 현재 구현 범위는 이 문서와 [ADR-0006](../adr/0006-phase3-typescript-constraint-solver.md)을 따른다.

## 도메인과 목적

유한 CSP의 변수는 CPU/GPU/Motherboard/Memory/Storage/PSU/Case/Cooler다. 기본은 8개 필수 분류다. 명시적 integrated 그래픽 모드에서만 GPU 변수를 생략하고 CPU integratedGraphics와 보드 integratedDisplayOutput을 검사한다. Cooler는 항상 필수다. 번들 쿨러·멀티 GPU·혼합 Memory/Storage SKU·장착 위치·케이블 경로 탐색은 지원하지 않는다. Memory/Storage만 같은 SKU 수량 1–1000, 사용자 quantity domain은 분류마다 최대 16개다. 미설정은 [1], lock은 해당 version/quantity로 domain을 고정한다. 모든 제품 부품·가격은 Fixture다.

Hard 조건: 필수 분류, 예산, 최소 RAM/storage, 잠금 version/quantity, 제외 ID, 확정 호환 오류. 제조사 선호·기존 부품 유지는 hard filter가 아니라 명시적으로 선택하는 soft objective다. 현재 부품을 고정하려면 반드시 locks를 사용한다. 재사용 목적은 같은 version/수량을 유지한 분류 수이며 비용을 0원으로 처리하지 않는다. 구매 출처/provenance 계약이 없기 때문이다.

| 목적 | 방향 / 단위 | 의미 |
| --- | --- | --- |
| cost | min / KRW | 완전한 catalog 가격 × 수량의 합 |
| fixtureCapability | max / synthetic points | 자체 가상 부품 평가값의 합, 실제 FPS/성능 지표 아님 |
| power | min / mW DC | 같은 방법의 완전한 component DC 범위 상한 합, 실제 peak 아님 |
| reuse | max / 분류 수 | existing과 version/quantity가 일치한 선택 |
| preference | max / 분류 수 | 선호 제조사에 해당하는 선택 |

목적은 임의 가중 합산하지 않는다. 하나면 최적 후보 1개(동률 ID 순), 여러 개면 Pareto frontier를 반환한다. 실제 검증된 capability/FPS 목적은 없다. 제품 UI는 사양이 없는 power/fixtureCapability 축을 제공하지 않는다. Synthetic CLI에서만 이 축을 검증한다. component availability feed도 없으며 실제 재고 가능성을 주장하지 않는다. 제외·잠금·수량·예산·사양 조건으로 domain을 구성한다.

## 규칙과 결과

`ConstraintRegistry.register`는 ID 중복을 거부한다. 각 규칙은 id/version/name/categories/requiredFields/type/severity/sourceReference/explanationCode/evaluate를 가진다. rule 결과는 실제 입력값, related installation, evidenceRefs, missingFields, resolution, scope를 보존한다. Unary/Binary/Global 분류는 변수 의존도에 따른다. 사용자의 minimum capacity는 Unary, 전체 예산/필수/lock은 Global이다.

기존 COMP-01/04/05/07/08/09/10/PSU와 v1 필수 규칙 외에 다음을 구현했다.

| v1 ID | 데이터와 범위 |
| --- | --- |
| V1-BIOS | CPU supportId가 board supportedCpuIds와 installed BIOS의 biosSupportedCpuIds에 모두 포함. BIOS 문자열 크기 비교 없음 |
| V1-GPU-THICKNESS | GPU 점유 slots ≤ case gpuSlots |
| V1-PSU-FORM | PSU formFactor ∈ case supportedPsuForms |
| V1-CONNECTORS / EPS | 보드 EPS8/GPU PCIe8 요구량과 PSU native available 수 비교. 어댑터·split cable·다른 connector 규격 미지원 |
| V1-STORAGE-INTERFACE | 명시적 bus:protocol membership |
| V1-STORAGE-SLOTS | matching interface 단일 pool의 동일 장치 수량 ≤ 슬롯 수 |
| V1-LANE-SHARING | GPU pciePlacement=primary가 명시된 구성에서 storageSlotsWithGpu 적용. 실제 보드 topology 추론 없음 |
| V1-RADIATOR | 공랭이면 N/A. liquid profile membership과 그 profile의 명시적 case GPU clearance를 검사. 일반적인 치수 차감 없음 |
| V1-INTEGRATED | 명시적 iGPU와 board display output |
| V1-MIN-MEMORY / STORAGE | 수량을 반영한 최소 byte 조건 |
| V1-REQUIRED / BUDGET / LOCKS | 전체 구성·가격·잠금 global 조건 |

radiator profile 목록은 **같은 clearance를 공유하는 지원 profile들**을 의미한다. profile별 다른 clearance는 개별 version/model 확장이 필요하다. Storage 슬롯은 matching interface 1개 pool만 지원한다. 실제 제조사 문서를 흉내 낸 가상 상수는 없다. Synthetic generator가 자체 작성한 값만 사용한다. 원래 19개 Fixture의 사양을 새 값으로 덮어쓰지 않는다.

Compatible / Incompatible / Warning / Unknown / NotApplicable / Incomplete를 분리한다. partial=true에서 아직 없는 분류에 의존하는 규칙은 Incomplete다. 선택한 부품의 데이터 부족은 Unknown이다. 알려진 복합 오류는 다른 필드 누락 때문에 없어지지 않는다. 완성 구성이 필수 부품을 누락하면 Incompatible다. 같은 완성 구성에 partial=true/false를 적용해도 결과는 같다.

Strict는 hard Unknown 후보를 검증된 해에서 제외한다. 권고 수준인 warning 규칙의 Unknown만 있으면 필수 hard 조건의 해로 보존하되 provisional=true/verified=false와 미확인 근거를 유지한다. 끝까지 데이터 부족만 남으면 InsufficientData다. Exploratory는 hard 위반이 없는 Unknown 후보를 provisional=true/verified=false로 반환한다. 양 정책 모두 price 또는 선택한 objective 값이 부족하면 해당 후보를 순위에 넣지 않는다. Unknown은 0점/0원/Compatible로 바뀌지 않는다. 오류 우선순위는 Incompatible → Unknown → Incomplete → Warning → Compatible → N/A다.

## 탐색과 안전성

- Exhaustive: 구조적으로 정의한 domain의 모든 Cartesian leaf를 full validator로 검사. partial pruning과 cost bound 없음. locks/exclusions는 문제 정의의 domain이다.
- Greedy: 가격/ID 정렬 순서로 현재 partial에 확정 오류가 없는 첫 선택을 유지한다. 역추적이나 최적성/불가능 증명 없음. 후보가 없고 데이터 부족도 아닌 종료는 Unresolved(해 존재 미확정)다. Feasible을 빈 후보와 함께 반환하지 않는다.
- Backtracking: partial의 확정 hard 위반에서 분기를 중단. 필수 부품 누락 Incomplete는 prune하지 않는다.
- Forward Checking: 다음 변수 후보를 현재 partial과 임시 결합해 검사한다. 확정 hard 위반만 제거하며 매 재귀에서 Map/배열 복사로 상태 복원한다. N-ary 규칙도 입력이 충분하고 확정 위반이면 작동한다. Unknown은 제거하지 않는다. AC-3는 구현하지 않았다.
- Fixed/MRV/degree: 고정 분류 순서, 남은 domain 최소, binary 연관 degree 순. MRV 동률은 degree와 category 이름으로 결정한다. degree 계산에는 모든 변수가 연결되는 global 규칙을 제외한다.
- Candidate ordering: 가격 다음 canonical selection 순. 최적 후보를 가격순이라는 이유로 버리지 않는다.
- Budget lower bound: 현재 선택 가격 + 각 남은 domain의 최저 가격 합. 미확인 가격은 lower bound에서만 0으로 두고 leaf에서는 제외/데이터 부족 처리한다. 비음수 비용 조건으로 안전하다.
- Cost Branch and Bound: **단일 cost 목적만** incumbent보다 하한이 엄격히 클 때 prune한다. 동률 탐색과 안정적인 ID 선택을 보존한다. power/capability 또는 여러 목적에는 증명되지 않은 bound를 사용하지 않는다.
- Dominance: 완성된 유효 후보 a가 모든 축에서 b 이상이고 한 축에서 엄격히 우수할 때만 b 제거. 개별 SKU dominance 미사용. 동일 vector의 다른 구성은 유지, 같은 구성 ID는 중복 제거.

모든 선택은 category 순서로 canonicalize한 뒤 SHA-256 ID를 만든다. catalog 입력 순서와 변수 ordering이 candidate ID를 바꾸지 않는다. 출력은 명시된 objective 방향의 lexicographic 순서 후 ID 순이며 Pareto의 보편적인 단일 순위를 의미하지 않는다. 무작위 탐색은 사용하지 않으므로 solver seed 옵션은 없다. Synthetic 생성 seed는 별도다.

`Optimal`은 정확 탐색을 모두 마쳤을 때만: 고정된 데이터·지원 모델·정책·quantity domain에서의 보장이다. Strict의 검증 가능한 subset 또는 Exploratory의 provisional 해 공간이라는 범위를 함께 해석해야 한다. coverageIncomplete가 true면 모든 실제 하드웨어 사양이 검증됐다는 뜻이 아니다. `Infeasible`은 데이터 부족이 아닌 확정적인 domain/constraint 이유로 해 없음이 증명됐을 때만 사용한다. time/node/cancel/memory 제한은 보장 false다. 반환 cap만 적용한 경우 탐색은 완료됐어도 frontierComplete=false다.

Frontier는 탐색 중 10000개에서 memory limit 종료, 결과는 maxResults(1–100)만 반환한다. Pareto 전체를 유지한 후 출력 cap을 적용하므로 cap 전 정확성은 유지한다. equal vector의 구성까지 모두 반환한다는 주장은 resultsTruncated=false일 때만 가능하다. Conflict는 최대 128개 key의 누적 제거 이유이며 최소 불만족 집합이 아니다.

## 복잡도

분류 수 k≤8, 각 domain dᵢ, 전체 후보 N, 규칙 평가 비용 R, frontier 크기 F라 하자. Exhaustive는 O(∏dᵢ × (k+R+F×m)), m은 목적 수다. single objective archive는 F=1이다. backtracking도 최악은 지수적이다. Forward Checking은 각 방문 노드에서 남은 domain의 합만큼 추가 규칙 평가가 필요해 sparse일 때 domain을 줄여도 dense에서는 더 느릴 수 있다. MRV 선택은 k개 정렬, bound는 남은 domain scan, candidate 사전 정렬은 O(Σdᵢ log dᵢ)다. 매 재귀 복사로 path의 domain 저장 최악 O(k×N), 결과 저장 O(F×snapshot 크기), 규칙 evidence/설명도 여기에 포함된다. 이 구현은 증분 trail/bitset 최적화가 아니다.

현재 Forward Checking은 관련 binary edge만 cache하지 않고 작은 registry 전체의 partial 검증을 수행한다. 큰 카탈로그에서 이 비용과 설명 생성·subprocess 시작 비용을 개선할 여지가 있다. NP-hard 문제에 대한 다항 시간·시장 전체 규모 성능을 주장하지 않는다.

## Runtime과 통계

기본 core maxTimeMs=2000, maxNodes=100000, maxResults=10. core 최대 30000ms/1000000 nodes/100 results, catalog 10000개다. preparation과 탐색 모두 deadline을 확인한다. 128개 작업마다 event loop에 yield하며 제한은 cooperative다. 하나의 규칙·validation·serialization은 즉시 선점되지 않아 소폭 초과할 수 있다. 서버는 더 짧은 3000ms/100000/3 제한과 외부 8초 timeout을 사용한다. API cancel은 CLI의 marker polling, 독립 CLI는 SIGINT/SIGTERM, library는 isCancelled callback을 사용한다. timeout/cancel 시 이미 찾은 incumbent/frontier를 반환할 수 있다.

| Counter | 정의 |
| --- | --- |
| elapsedMs | monotonic clock, 검증·domain preparation·yield 포함, CLI 시작/JSON IO 제외 |
| exploredNodes | root와 leaf를 포함해 walk에 진입한 partial state 수. greedy는 채택한 선택 수 |
| evaluatedCompleteAssignments | full leaf validator를 실행한 횟수 |
| rejectedCandidates | 사전 제외/lock/unary/단일 가격 필터 및 full leaf의 확정 위반 합; 분기당 제거된 모든 조합 수가 아님 |
| propagationReductions | Forward Checking에서 제거한 candidate value 수 |
| constraintPruningCount | 확정 partial 위반 또는 domain wipeout으로 제거한 분기 수 |
| budgetPruningCount | 단일 후보 가격 초과 또는 remaining-domain cost lower bound 예산 초과 횟수 |
| boundPruningCount | incumbent 비용을 개선할 수 없다고 증명한 분기 수 |
| feasibleSolutionCount | 해당 unknown policy와 목적 data 조건을 통과한 실제 leaf 수. bound가 생략한 모든 해 수는 아님 |
| unknownAssignments | full leaf에서 hard spec/price/objective 부족을 확인한 횟수. 동일 leaf 중복 증가 없음 |
| terminationReason | exhausted / heuristic_finished / deadline / node_limit / cancelled / frontier_memory_limit 또는 오류 내용 |

Validation은 InvalidInput, 실행 callback 등 예상하지 못한 실패는 Error다. CLI JSON/schema 오류는 stderr + exit 1이고 유효한 search result status는 exit 0이다. Runtime 통계/elapsed를 제외한 같은 입력 결과의 재현성을 검사한다.

## Power Estimator

`dcLoadLowerMw`, `dcLoadUpperMw`, `dcLoadMethod`가 모두 있는 component만 알려진 subtotal에 더한다. PSU는 전원 공급원으로 이 부하 합에서 제외한다. 모든 요구 장치가 있고 방법이 같을 때만 estimatedSystemLoad 범위를 제공한다. CPU power limit/TDP, GPU TGP/TBP, PSU 정격·제조사 권고는 별도로 반환하며 범위 합에 대체하지 않는다. estimatedPeakLoad는 근거가 없어 항상 null이다. 동시 부하를 가정한 단순 DC 범위 합이며 실제 peak/AC/효율/열 모델이 아니다. 방법이 서로 다르면 합산 subtotal은 null이며 methodSubtotals에 방법별 소계만 보존한다. 기존 Fixture에는 이 범위가 없어 총전력은 null이다.

## 독립 API와 CLI

public module `engine.ts`: validateBuild/evaluateConstraints, estimatePower, solveConfiguration/optimizeConfiguration, exhaustiveSearch, compareResults(후보 목적값 순서), compareBuilds(기존 snapshot diff), validateCatalog, snapshotFromSelections. 모든 입력은 메모리 내 값이며 core에 HTTP/DB/UI/file 조회 의존성은 없다.

```sh
npm run build:core
npm run datasets:synthetic
npm run --silent engine -- catalog datasets/fixtures/hardware.json
npm run --silent engine -- optimize datasets/synthetic/small.json --output /tmp/simbly-result.json
npm run --silent engine -- solve datasets/synthetic/multi-objective.json
NODE_ENV=production npm run benchmark:engine
npm run --silent engine -- benchmark
```

Build validation은 Snapshot JSON 파일을 사용한다: `npm run --silent engine -- validate /tmp/build-snapshot.json`. stdin operations는 `evaluate`, `diff`, `compare_results`, `catalog`, `validate_build`, `evaluate_constraints`, `estimate_power`, `solve_configuration`, `optimize_configuration`, `solve`, `optimize`다. optimize는 `{operation:"optimize",problem:{catalog,requirements,options}}`, v1 validation은 `{operation:"validate_build",snapshot,requirements,partial:true}`다. 기존 evaluate/diff는 evaluatedAt ISO 시각이 필요하다. 기존 `npm run engine:example -- valid`도 동작한다.

[계약](../../datasets/schemas/contracts.schema.json)의 additive Engine* definitions는 CLI에서 AJV로 검사하고 semantic validator가 단위·version·중복·수량을 추가 검사한다. `node scripts/create-engine-contract.mjs` → `node scripts/generate-types.mjs`로 additive schema/type을 재생성한다. base fixture authoring script를 실행할 때는 이 두 명령도 이어서 실행한다. 실제 production data importer는 없다.
