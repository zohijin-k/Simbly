# DOMAIN_MODEL — 하드웨어·견적·평가 모델

상태: 계약 설계 · 기준일: 2026-11-25 KST · schema 구현은 Phase 1

## 1. 값과 단위

```text
SpecValue<T> =
  Known { value: T, evidenceRefs: EvidenceId[] }
  | Unknown { reason, missingFields? }
  | Unsupported { reason, schemaFeature? }
  | NotApplicable { reason }
```

Known은 값과 근거가 있는 상태이며 권한 승인을 의미하지 않는다. verificationStatus(verified/unverified/disputed)와 permissionStatus는 별도다. Unknown은 자료 부족, Unsupported는 모델/계약이 해당 개념을 처리하지 못함, N/A는 대상 자체가 없음이다. 필수 검사의 Unsupported는 규칙 결과 Unknown으로 매핑한다. 누락된 CPU는 socket 검사 N/A가 아니다.

| 값 | 내부 표현 | transport/정책 |
| --- | --- | --- |
| Money | nonnegative integer minor units + ISO currency | KRW는 원, `amountMinor` decimal string. 연산은 checked integer, 통화 혼합 금지 |
| Length | micrometre integer | UI mm, 음수/overflow 거부. 0과 Unknown 구분 |
| Power | milliwatt integer 또는 lower/upper 범위 | typical/peak/limit/TDP/recommended PSU를 별도 필드 |
| Capacity | byte integer | decimal string, 제품 GB/TB와 실제 GiB 표시 구분 |
| Memory data rate | MT/s integer | MHz와 자동 동치 변환 금지 |
| Time | UTC ISO8601, duration µs/ns | UI KST, benchmarks monotonic clock |
| FPS/model value | finite numeric with metric/unit | NaN/Infinity 거부, interval/metric definition 포함 |

식별자 UUID/opaque string. 이름은 식별자 아님. enum은 검증된 schema로 관리하고 낯선 값은 손실 없이 Unsupported로 보존한다. canonical JSON은 key 정렬·집합 정렬·정규 단위·schemaVersion 고정 후 hash; 금액·길이는 소수점 문자열 계산에 의존하지 않는다.

## 2. SKU와 구조화 하드웨어

`ComponentSKU{id, category, manufacturer, mpn, region?, hardwareRevision?, chipFamilyId?, displayName}`는 안정된 정체성이다. `ComponentVersion{id,skuId,dataVersion,specs,evidenceRefs,isFixture,createdAt}`는 불변이다. 실제 칩셋 ID와 제조사 제품 SKU는 다르다. GPU cooler/OC/length/power connectors/region이 다르면 각 SKU로 보존한다.

| 타입 | 핵심 사양(각 필드는 SpecValue) |
| --- | --- |
| CPU | socket, supportedMemoryGenerations, memoryMax, integratedGraphics, TDP, packagePowerLimits, supportedPlatformRefs |
| GPU | chipFamily, interface, dimensions{x,y,z}, thicknessSlots, powerLimits, requiredConnectorTopology, vendorRecommendedPsu |
| Motherboard | socket, chipset, hardwareRevision, cpuSupport{CPU/minBios/source}, installedBios?, memoryGeneration, dimmSlots, maxCapacity, formFactor, dimensions, powerInputs, pcieSlots, m2Slots, sataPorts, conditionalTopologyRules |
| MemoryKit | generation, moduleCount, capacityPerModule, totalCapacity, dataRate, profile{JEDEC/EXPO/XMP}, height, voltage |
| StorageDevice | capacity, bus{SATA/PCIe}, protocol{AHCI/NVMe}, formFactor, m2Key, m2Length, laneCount |
| PowerSupply | formFactor, dimensions, ratedDcPower, availableCableTopology, connectors, efficiencyEvidence? |
| Case | supportedBoardForms, psuForms/lengthLimits, gpuLengthByMountConfig, slotCapacity, coolerHeight, fan/radiatorMounts, dimensions |
| Cooler | type{air/liquid/bundled}, supportedSockets, mountingKitVersion, dimensions, ramClearanceEnvelope, radiatorGeometry?, pumpPower? |
| Fan | size, thickness, mountPattern, connector, powerEvidence |

메모리 kit와 개별 DIMM 수를 구분하여 슬롯을 소비한다. M.2는 형태이며 NVMe/SATA와 구분한다. PSU 케이블 개수·독립 cable 요구와 커넥터 머릿수는 다르다. BIOS 버전은 일반 문자열 정렬이 아닌 공급자별 순서표/지원 관계로 평가한다. 설치 BIOS를 모르면 socket이 같아도 BIOS 통과를 확정하지 않는다.

## 3. 설치 항목과 견적

```text
Build { id, ownerId?, name, createdAt, archivedAt? }
Branch { id, buildId, name, baseRevisionId, headRevisionId, createdAt, deletedAt? }
Revision { id, buildId, parentRevisionId?, derivedFromRevisionId?,
  branchId, createdAt, message, schemaVersion, contentHash, snapshot }
Snapshot { purpose, budget?, targetResolution, workloadSettings?,
  installations[], locks[], acquisitionPolicy, datasetRefs, evaluationRefs[] }
Installation { id, slotKey, componentVersionId, componentSnapshot,
  quantity, provenance{purchased/reused/bundled}, purchasePriceRef?,
  placement{mountId?, slotAssignment?, orientation?, radiatorPosition?} }
Lock { slotKey, installationId?, componentVersionId, quantity, placementLocked? }
```

stable installationId 유지로 같은 부품의 위치/수량 변경을 diff할 수 있다. lock은 최소 SKU version/수량 보존이며 placement까지 잠그는지는 별도다. 초기 UI는 category singleton 위주지만 installation list로 여러 storage/fan을 확장할 수 있다.

재사용은 acquisition cost=0이며 hardware capability는 그대로다. 번들 쿨러는 CPU 구매에 포함되었다는 관계를 기록하고 별도 구매 총액에 더하지 않는다. 중복 번들/쿨러 설치는 검사한다. 보유 부품의 원래 구매가와 교체 시 신규 지출·참고 시장 총액을 분리한다.

snapshot에는 선택 당시의 허가된 component/price 값과 provenance를 저장한다. 최신 catalog FK만 참조하면 과거가 바뀌므로 충분하지 않다. 보관권이 없는 자료는 snapshot에 넣지 않고 해당 데이터 공급원을 production에서 제외한다.

## 4. 불변 이력 의미

- Branch 생성은 base=head=선택 revision으로 시작한다. draft 변경은 parent 고정 snapshot과 분리된 copy-on-write다.
- 저장하면 새 Revision을 만들고 expectedHead가 일치할 때만 head 포인터를 이동한다. 실패하면 409와 사본 보존 경로.
- Apply는 대상 branch head의 child를 생성하고 derivedFromRevisionId에 대안을 기록한다. 자동 merge/rebase는 MVP에 없다.
- Restore는 과거 snapshot 내용을 가진 새 child를 만든다. 과거 revision의 값과 시각은 변경하지 않는다.
- Branch 삭제는 tombstone, 공유·다른 branch가 참조하는 revision은 유지한다. build 삭제·개인정보 파기는 별도 정책으로 범위를 표시한다.

## 5. 평가와 규칙 결과

```text
EvaluationContext { schemaVersion, engineVersion, rulesetVersion,
  catalogVersion, priceDatasetVersion?, benchmarkDatasetVersion?, modelVersion?,
  inputHash, evaluatedAt, objectiveDefinitionVersion? }
RuleResult { ruleId, status, severity, relatedInstallationIds[],
  evidenceRefs[], explanationCode, explanationArgs, suggestedResolution[],
  missingFields[], scope }
CompatibilityReport { completeness, aggregateStatus,
  results[], coverage{applicable,known,unknown,notApplicable} }
Evaluation { id, revisionId?, context, priceReport, compatibility,
  powerReport, performanceReport, geometryReport? }
```

Rule status=`Compatible|Incompatible|Warning|Unknown|NotApplicable`. severity=`info|warning|error`는 상태와 별도. aggregate의 우선순위는 Incompatible > Unknown > Warning > Compatible이며 적용 rule이 전부 N/A인 경우 NotApplicable. `complete=false`는 aggregate와 독립 표시하되 필수 부품 누락 관련 rule은 Unknown을 반환한다. UI가 `오류 없음`을 `완성/전체 호환`으로 바꾸지 않는다.

## 6. 가격·성능·전력·공간 데이터

`PriceObservation{id,componentVersionId,amount,currency,seller,observedAt,taxScope,shippingScope,kind(manual/feed/user),sourceRef,validUntil?,isFixture}`. `PriceReport{knownSubtotal,missing[],isComplete,isStale,acquisitionTotal?,referenceTotal?,currency,valuationContext}`.

`BenchmarkRecord{hardwareConfigSnapshot,gameOrWorkloadId,softwareVersion,driver,OS,resolution,presetDetails,RT,upscaling{mode,version},FG{enabled,version},ramConfig,powerSettings,scene,runId,replicate,frameTimeMethod,avgFps?,onePercentLow?,sourceRef,measuredAt,rawArtifactRef?}`. null metric는 다른 metric에서 추측하지 않는다. `PerformanceResult{Measured|Predicted|InsufficientData|Unsupported,metrics?,interval?,coverage,modelRef?,evidenceRefs,limitations[]}`.

`PowerReport{typicalDcRange?,peakDcRange?,knownComponentSubtotal,unknownComponents[],componentPowerLimits[],psuRatedDcPower?,vendorRecommendedPsu?,methodVersion,isFixture}`. DC 부하와 벽전력 AC를 같은 합으로 비교하지 않는다. 효율 곡선 근거가 없으면 AC 추정 없음.

`Geometry{coordinateSystem,unit,localBounds,mountPoints,orientation,modelFidelity,sourceRefs,unmodeledFeatures[]}`. 렌더 mesh와 독립인 box/면/좌표 데이터다. `ClearanceResult{constraintId,status,measuredGap?,requiredGap?,affectedInstallations,evidence,approximation}`.

## 7. 저장소 관계 초안

```mermaid
erDiagram
  BUILD ||--o{ BRANCH : contains
  BUILD ||--o{ REVISION : contains
  REVISION |o--o{ REVISION : parent
  REVISION ||--o{ EVALUATION : evaluated
  REVISION ||--o{ SHARE : pinned
  COMPONENT_SKU ||--o{ COMPONENT_VERSION : versions
  COMPONENT_VERSION ||--o{ PRICE_OBSERVATION : priced
  COMPONENT_VERSION ||--o{ FIELD_EVIDENCE : supported
  SOURCE_RECORD ||--o{ FIELD_EVIDENCE : provides
  DATASET_MANIFEST ||--o{ COMPONENT_VERSION : groups
```

metadata/ownership/version/FK는 relational column, variant specs와 immutable snapshot은 JSONB(schema 검증)를 기본으로 한다. 성능상 필요한 indexed field는 측정 후 명시적으로 column/generate한다. DB unique는 SKU identity+version, import source+checksum. revision parent/branch가 같은 build인지 application+DB에서 검사하고 graph cycle을 거부한다. migrations/정확한 DDL은 Phase 1 산출물이다.

## 8. 계약 검증 사례

금액 `"9007199254740993"` 왕복 손실 없음, 잘못된 단위/음수/NaN 거부, unknown과 zero 구분, quantity=0 거부, kit total 일치, 동일 input/version hash 재현, parent 외 build 참조 거부, snapshot 변경 뒤 기존 hash 보존, 권한 미확인 source production 게시 차단을 schema·property test 대상으로 삼는다.

## Phase 3 실행 계약

[Engine v1](../algorithms/ENGINE_V1.md)의 유한 category/quantity domain, Requirements, ConstraintRegistry, SearchCandidate/SearchResult, PowerReport를 additive Engine* schema로 구현했다. 기존 Snapshot/Evaluation/Revision은 변경하지 않는다. Partial Incomplete, strict/exploratory, 완성 구성 Pareto, 알려진 DC 범위와 method별 소계의 의미는 새 문서를 따른다. 기존 재사용 cost=0/provenance 계획은 아직 구현하지 않고 정확한 부품 유지 개수만 별도 objective로 제공한다.
