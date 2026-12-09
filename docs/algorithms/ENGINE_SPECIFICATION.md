# ENGINE_SPECIFICATION — 코어 엔진 설계

상태: 설계·미구현 · 기준일: 2026-11-25 KST

## 1. 경계와 계약

순수 core는 정규화된 값·immutable snapshot·versioned rules/objective를 입력으로 받고 구조화된 결과를 반환한다. HTTP·DB·UI·외부 파일 조회·LLM 의존성이 없다. 한국어 문장은 UI에서 explanationCode/args로 렌더링하며 core는 안정적인 code·증거·해결 행동을 반환한다.

```text
validate(snapshot, catalog, ruleset) -> CompatibilityReport
estimatePower(snapshot, powerEvidence, method) -> PowerReport
evaluatePerformance(snapshot, conditions, dataset, model) -> PerformanceResult
diff(baseSnapshot, alternativeSnapshot, valuationContext) -> BuildDiff
optimize(candidates, constraints, objective, limits) -> SearchResult
checkGeometry(installations, geometryModels, clearanceRules) -> GeometryReport
```

공통 context는 schema/engine/rules/catalog/price/benchmark/model 버전과 inputHash를 포함한다. native/wasm/reference adapter가 같은 JSON scenario로 결과를 비교한다. 반환 순서는 ruleId·slotKey·SKU ID 기준으로 안정화한다. 시간/메모리·explored 통계는 의미 결과와 분리한다.

## 2. 선언적 규칙 모델과 상태 전파

규칙은 `id, version, requiredFields, appliesWhen, predicate, severity, explanationCode, resolutionTemplates, evidencePolicy`로 정의한다. 초기 DSL operator는 eq/in/lte/gte/all/any/slotAvailable/connectorMatch 및 typed 조건부 관계다. 임의 eval/script 실행은 허용하지 않는다. 복합 topology/geometry는 검증된 typed predicate plugin을 등록하고 해당 rule ID/version을 유지한다.

```text
id: COMP-08
requiredFields: [gpu.lengthUm, case.gpuEnvelopeByMount]
appliesWhen: GPU와 Case 설치가 존재
predicate: gpu.lengthUm <= effectiveGpuClearance(placement)
resolution: [shorterGpu, changeCase, changeRadiatorMount]
missing/unsupported input: Unknown + missingFields
```

이 선언은 설계 예이며 실행 규칙 파일은 아직 없다. `appliesWhen=false`는 알려진 조건으로 해당 없음을 증명할 때만 N/A. 구성 부품 누락/조건 미확인은 Unknown. AND의 알려진 false는 Incompatible, 전부 true는 Compatible, 그 외 Unknown. OR는 알려진 true가 있으면 Compatible, 전부 false면 Incompatible, 그 외 Unknown. 설명은 평가한 경로와 미확인 분기를 보존한다. 단락 평가로 다른 독립 오류를 숨기지 않는다.

## 3. 초기 18개 규칙군

| ID | 검사 | 증거/조건 | 실패 또는 미확인 시 해결 |
| --- | --- | --- | --- |
| COMP-01 | CPU–board socket | CPU/board socket | 맞는 board/CPU로 교체 |
| COMP-02 | chipset/CPU support | board revision별 support table; socket만으로 통과 불가 | 지원 board/CPU 확인 |
| COMP-03 | BIOS | 최소 BIOS와 설치 BIOS, 공급자 version ordering | 설치 버전 확인/지원되는 update 방법 확인; 자동 업데이트 가능 추정 금지 |
| COMP-04 | memory generation | CPU+board+kit DDR 교집합 | 같은 generation kit/board |
| COMP-05 | memory capacity | kit 합 ≤ CPU/board limits | capacity 축소/지원 사양 확인 |
| COMP-06 | memory slot count | moduleCount 합 ≤ 사용 가능 DIMM slots | 적은 모듈 kit |
| COMP-07 | board form factor | case 지원 form/장착점 | case/board 교체 |
| COMP-08 | GPU envelope | length·두께·설치 slot·mount별 가용 공간 | 작은 SKU/case/mount 변경 |
| COMP-09 | cooler height | air cooler 높이 ≤ case 제한 | 낮은 쿨러/case |
| COMP-10 | cooler socket/mount kit | socket+cooler kit revision | 호환 kit/쿨러 |
| COMP-11 | PSU form/length | case PSU envelope | 맞는 PSU/case |
| COMP-12 | board power connectors | PSU cables와 ATX/EPS required/optional 구분 | 지원 cable/PSU, optional은 문서상 정책 |
| COMP-13 | GPU power connectors | GPU 요구·PSU topology·허용 adapter 근거 | native cable/승인 adapter/PSU. 단순 pin 수 합산 금지 |
| COMP-14 | storage interface | protocol/bus+port 지원 | 지원 SSD/port |
| COMP-15 | M.2 slot | key·length·lanes·CPU 조건·점유 상태 | 지원 slot 배치/SSD |
| COMP-16 | PCIe lane sharing | board/CPU/slot population별 topology | 재배치; 속도 저하만이면 Warning, 장치 사용불가는 Incompatible |
| COMP-17 | radiator clearance | mount/radiator+fan 두께·GPU envelope 관계 | mount/두께/케이스 변경 |
| COMP-18 | RAM–cooler clearance | RAM 높이·쿨러 공간·fan offset 근거 | low-profile RAM/쿨러/지원 offset |

Phase 2는 01/04/05/06/07/08/09/10/11을 먼저 검증하고 나머지는 명시적인 Unknown 결과와 coverage에 포함한다. Phase 3은 02/03/12–16, Phase 5는 placement가 필요한 17/18과 상세 08을 확장한다. 전면 radiator 미선택이면 17은 N/A지만 air cooler/RAM 자료가 없으면 18은 Unknown이다. 완료한 규칙과 계획 규칙을 구별한다.

보드 실자료의 조건부 slot 예는 [MSI 공식 사양](https://www.msi.com/Motherboard/MAG-B650-TOMAHAWK-WIFI/Specification)에 존재한다. 모든 보드에 같은 규칙을 일반화하지 않는다. 특정 보드의 M.2 disabled/공유 조건은 해당 version evidence에만 적용한다.

검사 summary는 Incompatible > Unknown > Warning > Compatible, 전부 N/A는 N/A. completeness와 coverage를 독립 반환한다. solver의 strict feasible은 필수 부품 충족 + mandatory hard rules 모두 Compatible 또는 증명된 N/A + 필수 정책 충족이다. Warning은 hard 위반이 없는 조언일 때만 허용한다. Unknown은 valid 후보가 아니다.

## 4. CSP·탐색 모델

변수 X는 installation slots, 도메인 D는 승인된 catalog version의 SKU+placement 후보다. 수량/slot 배치가 지원 범위에서 유한하도록 제한한다. Hard constraints: complete build, compatibility, acquisition budget, minimum RAM/storage, excluded/hard allowed makers, locked version/quantity, power cap(전력 근거 필요). 기존 부품은 재사용 flag와 비용 0을 주되 사용자가 잠근 것만 고정이다. soft preference는 마지막 tie-break이며 hard 제조사 입력과 구별한다.

가격 누락 SKU는 가격 제한 탐색 도메인에서 제외하고 excludedByMissingData 통계를 반환한다. 미확인 필수 compatibility 또는 power는 보수적으로 후보 검증을 보류한다. 이런 보류가 있으면 지원 데이터 내 NoSolution과 전체 카탈로그의 불가능을 혼동하지 않도록 `coverageIncomplete=true`와 InsufficientData를 반환한다.

### 목적함수 — 의미를 먼저 정의

| 목적 | 최적화 값 | 활성 조건·표시 |
| --- | --- | --- |
| Min Cost to Requirements | acquisitionCost 최소 | 가격 완전·기본 제약, 성능 없이도 지원 |
| Best Performance | 고정 workload/setting의 metric 최대 | 검증된 model/lookup. Avg와 Low는 별도 선택 metric |
| Minimum Cost at Target | 요구 metric 하한을 만족하는 최소 비용 | 지원된 성능 metric+target; 보수적 하한 사용 여부 명시 |
| Low Power | peakDcUpper 최소, cost secondary | 완전한 전력 근거·같은 모델 조건 |
| Best Value | 성능–비용 frontier 및 증분 비용/성능 | 임의 합산 점수 금지. 같은 workload의 유효 metric만 |
| Balanced | normalized distance to user-declared aspiration, weights 공개 | weights/목표 미설정이면 Pareto 후보 비교만, 보편 균형 점수 없음 |

성능/전력 미확인이면 해당 축·목적을 비활성화한다. fixture 목적값은 알고리즘 검증용이며 실제 성능 점수로 노출하지 않는다. 순위 동점은 비용/전력 등 선언된 secondary objective 후 SKU ID로 결정한다. categorical 선호를 은밀한 숫자 점수에 더하지 않는다.

### baseline과 자체 알고리즘

1. **Exhaustive**: 모든 유한 조합을 enumerate 후 full validator. 작은 데이터에서 oracle.
2. **Greedy**: 명시적 순서와 local objective로 후보를 골라 final validate. 실패 시 NoSolution 증명 불가, heuristic result로 표시.
3. **Constraint propagation**: socket/DDR/form 등 알려진 binary constraint의 arc consistency; unknown을 true로 바꾸지 않음. unknown 때문에 제거한 수와 proven impossible을 분리.
4. **Variable ordering**: remaining domain 최소(MRV), 동률은 constraint degree, 그다음 stable slotKey. 잠금 변수는 고정.
5. **Backtracking**: partial assignment마다 적용 가능한 규칙 및 min cost lower bound 검사, domain restore trail 사용.
6. **Branch and bound**: 목적에 대해 입증된 optimistic bound가 있을 때만 prune. 더 좋은 heuristic bound라는 이유만으로 최적성 주장 금지.
7. **Budget pruning**: 현재 비용 + 각 미배정 슬롯의 가능한 최소 비용 > budget이면 제거. 독립 최소값 합은 낙관 하한이므로 안전하다. integer overflow는 오류.
8. **Dominance pruning**: completion에서 안전함을 증명한 동등 compatibility signature+장착·connector·source coverage 조건에서만 SKU dominance. 단순 CPU 점수/가격만으로 제거 금지. 증명 못하면 완성된 feasible build 사이에서만 Pareto 제거.
9. **Pareto frontier**: 같은 지원 조건의 후보 a가 모든 목적에서 b 이상이며 하나는 엄격히 좋으면 지배. unknown 축끼리 비교하지 않는다. raw objective vector를 보존한다.

성능은 CPU–GPU 조합/모델의 비가산 상호작용이 있으므로 부품 성능점수를 합산한 bound를 사용하지 않는다. 안전한 upper bound가 없으면 objective bound pruning을 끄고 correctness를 우선한다.

```text
search(partial, domains):
  if nodeBudget/deadline/cancel exceeded: termination 기록 후 반환
  partial과 domains propagate; infeasible이면 prune(reason)
  minCostLowerBound > budget이면 prune(budget)
  증명된 objective bound가 incumbent을 이길 수 없으면 prune(bound)
  all assigned이면 full validate; feasible만 incumbent/frontier 갱신
  아니면 MRV 변수 선택, stable 후보 순으로 assign/recurse/restore
```

최악 시간복잡도는 O(도메인 크기의 곱 × validation 비용)이며 NP-hard 조합 문제의 전역 고속 해결을 보장하지 않는다. 탐색 stack·domains·frontier에 상한을 두며 frontier cap으로 후보를 버리면 `frontierTruncated=true`, 전체 Pareto 보장은 false다. 2초 wall-clock limit은 UX 기본값, 재현 실험은 deterministic maxNodes와 seed를 사용한다.

### SearchResult

```text
status: Complete | NoSolution | InsufficientData | Timeout | Cancelled | InvalidInput
candidates: feasible builds only
termination: exhaustive | bound_proven | deadline | node_limit | cancelled | memory_limit
algorithm/version, objective/definitionVersion, candidateDataset/version,
exploredNodes, evaluatedLeaves, pruneCountsByReason, missingDataExclusions,
elapsedMs, seed, maxNodes, timeLimitMs,
optimality{guaranteed,scope,proofReason}, frontierTruncated, coverageIncomplete
```

`guaranteed=true`는 고정 데이터/제약/목적/지원 후보 공간에서 안전한 pruning으로 탐색 완료했을 때만. 전체 시장의 최적 PC라고 표현하지 않는다. timeout/cancel/heuristic/truncated/unsafe bound는 false. 0건 timeout은 NoSolution이 아니다. 장비 부족/unknown 때문에 후보 공간을 축소했다면 그 범위와 미확인 수를 필수 표시한다.

## 5. 성능 인터페이스와 평가

초기는 exact-condition measured lookup이다. matching key는 CPU/GPU SKU 또는 별도로 검증된 chip-level 범위, RAM 구성·driver·OS·game/version·해상도·preset details·RT·upscaling·FG·power setting·scene이다. SKU를 chip 수준으로 묶어도 되는 근거가 없으면 동일 취급하지 않는다.

모델은 workload별 통계 baseline부터 비교한다. GPU/CPU global score에 모든 게임 공식을 곱하는 방식은 채택하지 않는다. 지원 영역, feature schema, metric definition, model artifact hash, dataset/source rights와 training manifest를 고정한다.

데이터 누수 방지: 동일 CPU–GPU pair의 모든 반복/해상도/설정/출처 파생 row를 같은 split에 둔다. 별도 평가로 unseen CPU family/GPU family/source holdout도 보고하여 한 유형의 generalization을 과장하지 않는다. preprocessing/feature selection/calibration은 train/calibration split 안에서만 fit, test는 최종 1회 평가. 중복 원자료는 hash/source lineage로 제거한다.

평가 지표는 MAE(FPS), RMSE(FPS), MAPE(0 근처 제외 정책/제외 건수 명시), 목표 90% prediction interval coverage와 평균 폭. Avg와 1% Low는 별도 모델/지표다. 초기 모델 release gate **제안**: 독립 test CPU–GPU pair ≥10개, test row ≥30개, 적용 가능한 MAPE ≤10%, 90% interval coverage ≥85%, baseline보다 MAE 개선, 주요 subset 악화 분석 완료. 이는 목표이지 현재 달성 수치가 아니며 pilot 오차 허용도에 따라 ADR로 조정한다. 데이터가 이 조건에 못 미치면 lookup만 유지한다.

미지원 결과에는 필요한 필드, 벗어난 축과 지원 조건을 반환한다. interval·Low·resource constraint가 없으면 추측으로 만들지 않는다. 다른 평가 조건의 성능 delta는 `NotComparable`이다.

## 6. 전력 추정

component measurement/power limit/vendor recommendation을 별도 증거로 유지한다. typical과 peak는 지정 workload/method/version의 DC 범위로 추정하며 합산의 동시 부하 가정을 명시한다. TDP는 열설계 표지값이며 package electrical draw로 자동 대체하지 않는다. PSU capacity는 DC 정격이고 제조사 권장 PSU 용량은 소비전력 측정치가 아니다.

부품별 검증된 range의 합은 `component subtotal range`다. 모든 부품 범위가 있고 방법의 오차가 검증되어야 system range로 표시한다. missing component가 있으면 peak upper bound와 power-cap feasibility를 확정하지 않는다. PSU headroom 정책(예: 수요 상한/정격 비율)은 근거·policy version으로 따로 관리하며 효율이나 순간 spike까지 보증하지 않는다. connector compatibility는 W 총량과 별개 검사다.

## 7. Build Diff

stable installationId/slotKey 기준으로 added/removed/replaced/unchanged를 나누고 quantity/placement/lock change도 보존한다. 비교 context를 다음 둘로 구분한다.

- Historical: 각 snapshot의 실제 평가 시점 값과 시점 차이 표시. 다른 가격 날짜의 delta를 순수 부품 교체 효과라고 부르지 않음.
- Common valuation: 두 snapshot을 같은 허가된 price/model/ruleset으로 재평가, 구조 변경 효과 계산. 구버전 사양은 무단 갱신하지 않고 재평가 version을 별도 기록.

cost delta는 동일 통화·scope·완전 가격일 때만. power/performance는 같은 method/setting 및 완전 자료일 때만. missing/unsupported/notComparable을 null 이유와 함께 반환한다. `costPerFpsGain=costDelta/perfDelta`는 양의 지원 perfDelta가 있을 때만 계산하고 비용 절감/성능 저하 등의 경우 이름에 맞게 설명한다.

## 8. Geometry

오른손 좌표계: case local origin은 명시된 rear-bottom-left 기준, +X는 전면, +Y는 위, +Z는 측면 패널 방향. geometry manifest에 origin과 회전 convention을 저장한다. 단위는 µm. 각 component local bounding box를 mount transform으로 case 좌표에 배치한다.

초기 collision은 axis-aligned box(AABB), 회전이 허용되는 경우 OBB 또는 conservative transformed AABB로 범위를 표시한다. broad-phase 후보 후 clearance constraint를 평가한다. 의도된 장착 접촉/슬롯 삽입은 typed allowed-contact 관계로 제외하며 임의 작은 겹침을 무시하지 않는다. 근사 box 충돌은 실제 충돌 확정이 아닌 `Warning: ApproximateCollision`이며 제조사 수치 envelope를 초과하면 해당 치수 rule Incompatible이다.

전면 radiator가 GPU 공간을 얼마나 줄이는지는 case baseline convention(팬 포함 여부), mount offset, radiator/fan 두께의 증거로 계산한다. `maxGpuLength - radiatorThickness`를 모든 케이스에 적용하지 않는다. 자료가 없으면 Unknown이다. 제조사 요구 여유가 없는 경우 임의 5mm를 사실로 넣지 않으며 사용자 safety margin은 별도 정책으로 표시한다.

Three.js는 GeometryReport와 geometry를 렌더링할 뿐 충돌의 근거가 아니다. exploded view/visibility는 rendering transform, 물리 검사에는 설치 transform만 사용한다. cable bend, heatsink fin 상세, 제조 공차·열/CFD 등 미모델링을 limitations로 반환한다.

## 9. 검증 및 개발 진입 순서

1. Phase 1: 스키마·fixture·단위·규칙 상태와 snapshot 계약, TS reference 인터페이스.
2. Phase 2: 기본 규칙과 diff 준비, 부품 변경의 재현 가능한 입력/결과.
3. Phase 3: exhaustive oracle→greedy baseline→propagation/backtracking→안전한 bound·Pareto. Rust native/WASM conformance 후 reference retire.
4. Phase 4: branch/diff·power evidence·lookup, 데이터 gate 뒤 예측 모델.
5. Phase 5: geometry kernel·치수 rule·renderer 연결.

작은 fixture의 exhaustive 대비 feasible set·최적값·전체 Pareto 동일성을 검사하고 각 prune를 켜고 끈 결과도 비교한다. 일반 solver 교차 검증은 정수 목적·동일 제약을 표현 가능한 작은 사례에 한정한다. OR-Tools 등 도입은 실제 cross-check 가치와 버전/라이선스 확인 뒤 진행하며 현재 dependency가 아니다. 상세 시나리오와 benchmark protocol은 [TEST_STRATEGY](../testing/TEST_STRATEGY.md)에 있다.

## Phase 3 구현 문서

위 내용은 Phase 0 설계 이력이다. 현재 TypeScript 구현·실제 지원 범위·통계·안전한 bound·미지원 전략은 [ENGINE_V1](ENGINE_V1.md), 변경 결정은 [ADR-0006](../adr/0006-phase3-typescript-constraint-solver.md)을 따른다. Rust/WASM과 실제 FPS 모델은 구현하지 않았다.
