# Simbly 3.0 · Spec Pack Schema

2026-11-30 KST · 스키마 `simbly-spec-pack-set-1` · 데이터 버전 `packs-0.2.0` (Phase 2·3에서 확장) · 데이터 [`v3/data/spec-packs.json`](../../research/data/spec-packs.json) · 검증 `v3/engine/spec-packs.mjs`, `v3/tests/spec-pack-schema.test.mjs`.

**모든 사양팩은 가상 프로파일이며 실제 구매용 권장 사양으로 검증되지 않았다** (`virtual: true`, `purchaseValidated: false` 강제).

## 1. 세 개의 층

| 층 | 의미 | 예 | 허용 등급 |
|---|---|---|---|
| `physical` | 하드웨어 사실 | 성능/효율 코어 수, 스레드, 메모리 용량, 그래픽 종류·메모리, 저장 공간 | Measured(기준 기기 메타데이터) · Illustrative(지정값) · Unknown |
| `parameters` | 모델 입력(추상화된 성능 파라미터) | CPU 처리 성능 모델(코어별 처리량 표), GPU 처리 성능, 저장장치 속도·지연 | 레코드 참조(`ref`) 또는 Unknown |
| `measured` | 기준 기기에서 직접 측정한 성능 지표 | 단일 작업 처리량, 전체 코어 처리량, 메모리 읽기 처리량 | Measured만, 앵커 기기의 레코드만 |

## 2. 필드

| 키 | 단위 | 비고 |
|---|---|---|
| `physical.cpu.performanceCores` / `efficiencyCores` / `logicalThreads` | 개 | 정수 |
| `physical.memory.capacityGB` | GB | |
| `physical.gpu.type`, `gpu.vramGB` | —, GB | VRAM이 있어도 GPU 성능은 결정되지 않음 |
| `physical.storage.capacityGB` | GB | |
| `parameters.cpu.throughputModel` | ref | `model` 또는 `illustrative` 레코드. `hardware.pSpeed`(활성 성능 코어 수별 코어당 CU/s 표), `eSpeed`, `streamRatePerSpeed`, `memoryBandwidth`, `work.tile` |
| `parameters.gpu.throughput`, `storage.throughputMBps`, `storage.latencyMs` | | 현재 모든 팩 Unknown |
| `measured.cpu.singleThreadCUps`, `cpu.allCoreCUps`, `memory.streamGBps` | CU/s, GB/s | `device-fact` 레코드 참조 |
| `models.{workload}` | ref | 작업별 성능 모델. 앵커 팩은 같은 기기 레코드만, 앵커 없는 팩은 illustrative 레코드만 |
| `anchor` | `{device, relation}` 또는 null | 보정 출처 기준 기기 (R1/R2) |

1 CU = 기준 커널(정수 xorshift32 3.3억 회) 1회. 실제 프로그램 시간·FPS·점수가 아니다.

## 3. 규칙 (스키마 검증기가 강제)

1. Unknown 필드는 `value: null`. 값을 가진 필드는 evidence가 필요하고, Measured 필드는 Measured 레코드를, Illustrative 필드는 Illustrative 레코드를 인용해야 한다.
2. **CPU 처리 성능은 코어 수로 정하지 않는다.** 모델 레코드에 코어 수와 길이가 같은 코어별 처리량 표가 없으면 거부하고, 결과는 Unknown이 된다.
3. **GPU 메모리로 GPU 성능을 정하지 않는다.** `gpu.vramGB`와 `gpu.throughput`은 독립 필드다.
4. 모델 레코드의 코어 구성은 `physical`과 일치해야 한다. 앵커 팩은 다른 기기의 모델·측정을 빌릴 수 없다.
5. 팩은 3개 이상이고, `virtual`은 true, `purchaseValidated`는 false여야 한다.

## 4. 현재 사양팩

| 팩 | 구성 | 근거 | 렌더 작업 (작업 스레드 8) |
|---|---|---|---|
| **Essential** · 4코어 | 성능 4 + 효율 0 | 예시 (R1 성능 코어 속도표에서 효율 코어 제거) | 모든 조건 Illustrative |
| **Balanced** · 8코어 | 성능 4 + 효율 4 | 기준 기기 R1 실측 보정 | 동시 작업 0/2/4/8 Measured. 측정하지 않은 조건은 Unknown (EVP-1 V1 실패 조치) |
| **Wide** · 10코어 | 성능 2 + 효율 8 (12 스레드) | 기준 기기 R2 실측 보정 | 동시 작업 0/2/4/8 Measured. 측정하지 않은 조건은 Unknown (G5 FAIL) |
| **Performance** · 16코어 | 성능 8 + 효율 8 | 예시 (R1 속도비 선형 연장, 대역폭 90 GB/s 지정) | 모든 조건 Illustrative |

Balanced와 Wide는 코어 구성이 다르지만 동시 작업이 없을 때 완료 시간이 비슷하다(0.824 s vs 0.790 s). 동시 작업이 8개일 때는 차이가 커진다(1.587 s vs 1.135 s). 코어 수나 이름만으로는 알 수 없는 차이를 실측으로 보여주는 예다. 단, 이 결과는 각 기준 기기와 자체 커널에서만 유효하다.

## 5. 목적별 구성

이름(Essential/Balanced/Wide/Performance)은 이해를 돕는 분류일 뿐이다. 같은 스키마로 목적별 구성(예: 효율 코어 위주, 메모리 용량 위주)을 추가할 수 있다. 추가하는 팩은 모든 수치에 대해 위 규칙을 통과해야 한다.

## 6. Phase 2·3 확장 (packs-0.2.0)

### 6.1 여섯 가지 속성의 구분

| 속성 | 어디에 있나 | 예 |
|---|---|---|
| 물리적 하드웨어 사양 | `physical` | 성능 코어 4, 효율 코어 4, 16 GB |
| 추상화된 성능 파라미터 | `parameters` (모델·예시 레코드 참조) | 코어별 처리량 표 |
| 작업별 실측 성능 | Evidence Registry `measurement` (작업·조건·기기·실행 프로파일별) | TypeScript 전체 빌드 0.8 s (R1 기본 실행) |
| 검증된 모델 성능 | `models` → `model` 레코드, 사전 등록 PASS일 때만 Modeled | 현재 없음 (R1 EVP-1 V1 FAIL, R2 G5 FAIL) |
| 사용자가 원하는 목표 성능 | My Specs의 개인 성능 목표 명세서 (하드웨어 아님) | “전체 빌드 1.5 s 이내” |
| 근거의 적용 범위 | 각 레코드의 `scope` | “이 기기·이 프로젝트·이 tsc 버전에서만” |

### 6.2 시뮬레이션별 사양팩 구성

고정된 저·중·고 분류 대신, 시뮬레이션마다 **그 작업의 근거가 있는 팩**을 보여준다 (`packsForSimulation`).

| 시뮬레이션 | 근거가 있는 팩 (먼저 비교 추천) | 근거가 없어 비교에서 뺀 팩 |
|---|---|---|
| 타일 렌더 작업 | Balanced(R1 실측), Wide(R2 실측) → 예시 Essential/Performance | Efficiency (렌더 모델 없음) |
| TypeScript 빌드 | Balanced(R1 기본 실행 실측), Efficiency(R1 효율 코어 제한 실측) | Wide(R2 기록 없음), Essential/Performance(예시 구성, 개발 작업 모델 없음) |
| 프레임 체험 | 사양팩 대신 프레임 조건(예시) | 모든 팩 (그래픽 성능 근거 없음) |

추천 순서: 실측 → 검증된 모델 → 예시. 미확인 팩은 추천하지 않으며 “근거가 없어 비교에서 뺀 구성”에 이유와 함께 나열한다.

### 6.3 실행 프로파일 (`profiles`)

`profiles: {"dev-tsc": "default" | "ecore-clamp"}` — 앵커 기기에서 그 작업을 **어떤 실행 조건으로 측정했는지**를 연결한다. 실행 프로파일이 있는 팩만 그 작업의 실측 값을 받는다. 앵커 없는 팩은 프로파일을 가질 수 없다(로더가 거부).

### 6.4 Efficiency 팩과 근거 조건 (`requiresEvidence`)

- `efficiency-4`: 기준 기기 R1에서 macOS QoS background clamp(`taskpolicy -c background`)로 실행해 효율 코어만 쓰게 한 프로파일.
- 효율 코어 제한 여부는 직접 관측하지 않았다. DEV-1 D4(단일 연산 속도 비율 ≥ 1.25)로 **간접 확인**될 때만 `fact.r1.ecore-clamp` 레코드가 생기고, 그때만 팩이 로드된다. 레코드가 없으면 팩은 제외되고 이유가 표시된다(`excludedPacks`).
- “효율 코어 4개짜리 실제 PC”와 같다고 검증되지 않았다. 처리 성능 모델은 Unknown.

### 6.5 관측된 장점 (`observedAdvantages`)

팩마다 “어떤 작업·조건에서 어떤 팩보다 빨랐는지”를 **실측이고 반복 측정 범위(최소–최대)가 겹치지 않을 때만** 표시한다. 다른 기준 기기 간 비교에는 “기기·측정 시점 차이 포함” 주의를 붙인다. 예시·미확인 팩은 장점을 갖지 않는다. 예: Wide는 동시 작업 ‘많음’ 렌더 작업에서 Balanced보다 빠름(R2 vs R1 실측).

### 6.6 추천 차단 (`recommendationGate`)

모든 팩이 `purchaseValidated: false`이고 다른 하드웨어로의 전이 검증(2.0 G5)이 실패했으므로, 엔진은 항상 `mode: "requirement-only"`, `purchaseRecommendation: null`을 반환한다. My Specs는 구매 권장 사양이 아니라 **개인 성능 목표 명세서**를 만든다(테스트로 보장).
