# 계산 엔진: 알고리즘 · 복잡도 · 책임 분리 · 재현성

2026-12-13 · 대상 `engine/service/`, `engine/frame-engine.mjs`, `engine/task-engine.mjs`, `engine/core.mjs`, `engine/evidence.mjs`, `engine/shared/des.mjs`.
모델이 처음 만들어진 배경과 검증 기록은 [PERFORMANCE_EXPERIENCE_ENGINE](../research-history/PERFORMANCE_EXPERIENCE_ENGINE.md)에 있다. 이 문서는 현재 코드를 다시 읽고 확인한 내용이다. 화면에 나오는 수치의 출처는 [NUMBER_PROVENANCE](NUMBER_PROVENANCE.md), 프레임 처리 측정은 [FRAME_PERFORMANCE](FRAME_PERFORMANCE.md)에 있다.

표기: n·m 같은 기호는 각 줄에 정의한다. "실제 범위"는 서비스 화면과 [`demo1.json`](../../data/service/demo1.json)이 넘기는 값이다. 실행 시간은 `node` 26.13.1, Apple M2(8코어), 다른 프로그램이 돌던 상태에서 50회 실행의 중앙값이다(브라우저 측정과 같은 시간대).

## 1. 네 체험의 계산 방식

| 체험 | 엔진이 하는 일 | 성능 모델인가 |
| :--- | :--- | :--- |
| CPU | 가상 4코어 프로세서(코어당 1.0 CU/s × 배율)에서 32조각 작업을 작업자 4개가 나눠 처리하는 과정을 이산 사건 시뮬레이션(DES)으로 계산한다. 정책은 fair share: 실행 중인 스레드가 코어 용량을 똑같이 나눈다. 조각 수가 작업자 수로 나누어떨어지고 작업자 ≤ 코어이면 완료 시간은 `조각 수 × 조각당 작업량 ÷ (코어 수 × 코어 속도 × 배율)`과 같다(예: 보통 1.0배 6초). | 가상 조건. 실제 CPU의 속도가 아니다. |
| GPU | 프레임 k의 길이 `T·(1 + jitter·u + 번갈음) + 끊김`을 시드가 있는 난수(mulberry32)로 만든다(T = 1000/fps). 화면 갱신마다 그 시각까지 완성된 가장 최근 프레임을 보여 준다(mailbox). 입력은 하나의 기록을 모든 레인이 공유하고, 추가 지연만큼 늦게 카메라에 반영한다. 카메라는 240 Hz 고정 간격으로 적분한다. | 가상 조건. 실제 그래픽 성능이 아니다. 표시 간격·화면 갱신 속도는 실행 중인 브라우저에서 잰다. |
| 메모리 | `운영체제 기본 사용량 + 연 app의 사용량 + 작업 데이터 × 개수`를 더하고(소수 둘째 자리 반올림) 용량마다 들어가는지, 남는 양 또는 모자라는 양을 계산한다. 용량을 넘었을 때의 압축·스왑·지연은 계산하지 않고 Unknown으로 둔다. | 산술. 사용량은 가상 예시이며 사용자가 바꿀 수 있다. |
| 저장 공간 | 파일을 순서대로 넣으며 `사용량 + 크기 ≤ 용량 − 예약 공간`이면 넣고 아니면 거부한다(뒤의 작은 파일은 들어갈 수 있다). 복사 시간은 `크기 × 1000 ÷ 속도(MB/s)`이며 용량은 이 식의 입력이 아니다. | 산술. 일정한 전송 속도를 가정한다. |
| 단계로 찾기 | 조건을 좋은 것부터 하나씩 보여 주고 답을 받는다. 기준은 '괜찮음'이라고 답한 마지막 단계다. | 판정 규칙. 수치를 만들지 않는다. |

## 2. 함수별 알고리즘과 복잡도

### 공용 · DES

| 함수 (파일:줄) | 알고리즘 | 시간 | 공간 | 실제 범위 · 실행 시간 |
| :--- | :--- | :--- | :--- | :--- |
| `simulate` ([des.mjs:196](../../engine/shared/des.mjs)) | 사건 구동 유체 시뮬레이션. 매 단계 정책으로 스레드별 속도를 구하고, 다음 사건(조각 완료 · 도착)까지 시간을 한 번에 건너뛴다. | O(K·A + K·f log f). K = 사건 단계 수(≤ 조각 수 + 작업 수 + 도착 수), A = 활성 스레드 수, f = 한 단계에서 끝난 스레드 수 | O(K·A) (단계마다 스레드 상태를 기록해 임의 시각을 다시 계산하지 않고 읽는다) | 조각 32, A = 4, K = 8 단계. `runCpuLane` 0.57 ms |
| `fairSharePolicy` / `waterFill` (des.mjs:108 / 88) | 용량 균등 분배. 스트리밍 작업은 max-min 공정 분배(정렬 후 차례로 채움) | O(A) / O(S log S), S = 스트리밍 스레드 수 | O(A) | 서비스는 스트리밍 작업 없음 |
| `frameAt` (des.mjs:355) | 구간 시작 시각으로 이진 탐색 후 선형 보간. 지난 사건을 다시 걸러 작업별 진행을 센다. | O(log K + E·J). E = 사건 수, J = 작업 수 | O(A + E) | E = 66, J = 1. `lifecycleAt` 0.004 ms |
| `canonical` / `fingerprint` (des.mjs:31 / 46) | 키를 정렬한 JSON → FNV-1a 64비트(BigInt) | O(L log k). L = 문자 수, k = 객체 키 수 | O(L) | 문자 하나당 약 35 ns(BigInt 연산) |
| `createRng` / `hash32` ([core.mjs](../../engine/core.mjs):24 / 37) | mulberry32 / FNV-1a 32비트 | O(1) / O(문자 수) | O(1) | |
| `median` / `quantile` (core.mjs:47 / 55) | 복사해 정렬 후 선형 보간 | O(n log n) | O(n) | |

### CPU · 작업 상태

| 함수 | 알고리즘 | 시간 | 공간 | 실제 범위 · 실행 시간 |
| :--- | :--- | :--- | :--- | :--- |
| `runCpuLane` ([cpu.mjs:53](../../engine/service/cpu.mjs)) | 배율 검사 → 가상 하드웨어 → `simulate` → 조각 타임라인 | DES와 같음 + 지문 O(trace 문자 수) | O(trace) | 배율 [0.5, 3], 조각 32 |
| `cpuComparison` (cpu.mjs:72) | 같은 작업을 배율마다 실행하고, 작업 지문이 모두 같은지 확인한 뒤 행을 만든다 | O(M × DES) | O(M × trace) | M = 3. 2.1 ms |
| `tilesFromTrace` ([task-engine.mjs:11](../../engine/task-engine.mjs)) | 사건을 한 번 훑어 조각별 시작 · 끝 | O(E + T log T) | O(T) | T = 32 |
| `lifecycleAt` (task-engine.mjs:28) | `frameAt` + 조각별 상태 | O(log K + E + T) | O(T) | 화면이 갱신마다 레인별로 부른다 |

### GPU · 프레임

| 함수 | 알고리즘 | 시간 | 공간 | 실제 범위 · 실행 시간 |
| :--- | :--- | :--- | :--- | :--- |
| `createFramePlanner` ([frame-engine.mjs:54](../../engine/frame-engine.mjs)) | 필요한 시각까지만 프레임을 만드는 지연 생성. 프레임마다 난수를 정확히 두 번 쓴다 | 프레임당 O(1) 분할 상환 | O(F). F = 지금까지 만든 프레임 수(세션 동안 계속 늘어난다: 60 fps 1시간 ≈ 21.6만 개) | |
| `latestCompleted` | 완료 시각 이진 탐색 | O(log F) | O(1) | 21.6만 개에서 0.001 ms |
| `planUntil` | 배열 필터 | O(F) | O(F) | `gpuLaneStats`, 재생에서만 |
| `logInput` (frame-engine.mjs:116) | 값 검사 후 시각을 직전 입력 이상으로 맞춰 추가 | O(1) | 기록 O(N), N = 입력 수 | 드래그 중 60 Hz면 1분에 약 3,600개 |
| `inputFingerprint` (frame-engine.mjs:132) | 시각 ≤ until인 입력을 걸러 `fingerprint` | O(N × 입력당 문자 수) | O(N) | 3,600개에서 Node 약 9~17 ms(부하에 따라), headless Chromium 약 6 ms |
| `createInputFingerprinter` (frame-engine.mjs:153) | 위와 같은 값을 증분으로: FNV 상태를 기억하고 새 입력만 해시한다. 시각이 줄거나 기록이 짧아지면 전체 계산으로 돌아간다 | 호출당 O(새 입력 수) | O(1) + 기록 | 새 입력 30개에서 약 0.07~0.12 ms(Node). 2026-12-13 추가 |
| `createIntegrator().advanceTo` (frame-engine.mjs:190) | 240 Hz 고정 간격 적분. 적용 시각이 된 입력을 차례로 반영 | O(Δt / 4.17 ms + 새 입력 수) | O(1) | 시간은 되돌릴 수 없다(오류) |
| `createLane().present` (frame-engine.mjs:240) | `latestCompleted` + 바뀐 프레임이면 적분 | O(log F + 적분) | O(1) | 화면 갱신마다 레인별 1회 |
| `replayLane` (frame-engine.mjs:269) | 프레임 완료 시각마다 `present` | O(F + 전체 틱 + N) | O(F) | |
| `createLaneStats().onRefresh / summary` (frame-engine.mjs:329) | 표시 간격 · 지연 표본을 모으고, 요약 때 정렬 | onRefresh O(64), summary O(R log R) | O(R). R = 표시된 프레임 수(세션 동안 늘어난다) | R = 3,600(1분)에서 1.2 ms, 36,000(10분)에서 7.7 ms |
| `estimateDisplay` / `assessBrowser` (frame-engine.mjs:300 / 310) | 갱신 간격의 20번째 백분위수 / 최근 120개 중 1.5배 초과 비율 | O(D log D) / O(120) | O(D) | 화면이 D ≤ 600개만 보관 |
| `representability` | 평균 프레임 길이 ≥ 화면 갱신 간격 × 0.98 | O(1) | O(1) | |
| `gpuLaneStats` ([gpu.mjs:47](../../engine/service/gpu.mjs)) | 구간의 프레임 계획 → 간격 평균 · 표준편차 · p95 · 최대 → 97 ms마다 놓은 가상 입력이 반영된 첫 프레임을 선형 탐색 | O(F + S·F + F log F). S = H/97 | O(F) | H = 10초, F ≈ 300~720(+2초 여유), S = 101. 0.67 ms |
| `gpuComparison` | 레인마다 `gpuLaneStats` | O(레인 수 × 위) | | 레인 2~3. 0.96 ms |
| `gpuSteps` | 설정의 값 정렬 | O(v log v) | O(v) | v ≤ 3 |

### 메모리 · 저장 공간 · 요약

| 함수 | 알고리즘 | 시간 | 공간 | 실제 범위 · 실행 시간 |
| :--- | :--- | :--- | :--- | :--- |
| `memoryDemand` ([memory.mjs:87](../../engine/service/memory.mjs)) | 연 app 목록에서 항목을 찾고, 데이터는 종류별 개수로 묶어 곱한다. 합계와 항목은 소수 둘째 자리 반올림 | O(o·P + d + u·D). o = 연 app 수, P = app 종류, d = 추가한 데이터 수, u = 서로 다른 데이터 종류, D = 데이터 종류 | O(o + u) | P = 9, D = 4. d는 화면에서 제한이 없다(1만 개에서도 유한함을 테스트) |
| `memoryComparison` (memory.mjs:115) | 위 합계를 용량마다 비교 | O(위 + C log C) | O(C) | C = 3 |
| `storageUsage` ([storage.mjs:75](../../engine/service/storage.mjs)) | 순서대로 넣는 first-fit(한 장치) | O(L·Fz). L = 파일 목록 길이, Fz = 파일 종류(찾기가 선형) | O(L) | Fz = 4(+복사 크기 3). L = 1,000에서 0.06 ms |
| `copyJob` / `copyComparison` (storage.mjs:110 / 154) | `크기 ÷ 속도`, 용량이 있으면 남는 공간 확인 | O(1) 또는 O(storageUsage) / O(속도 수 × 그것) | O(1) | 속도 3 |
| `copyProgress` | `min(1, t / 시간)` | O(1) | O(1) | |
| `stepAnswer` · `stepCriterion` ([steps.mjs](../../engine/service/steps.mjs)) | 답 배열에 추가 · 마지막 'ok' 찾기 | O(단계 수) | O(단계 수) | 단계 ≤ 3 |
| `experienceSummary` ([summary.mjs:28](../../engine/service/summary.mjs)) | 저장한 기준을 매번 엔진으로 다시 계산해 문장을 만든다(저장된 숫자를 쓰지 않음) | CPU 비교 + GPU 레인 수 × `gpuLaneStats` + 메모리 + 저장 공간 | 위의 합 | 1.7 ms |
| `loadServiceConfig` ([config.mjs:21](../../engine/service/config.mjs)) | 근거 레코드 검증 + 항목별 값 검사 | O(설정 크기) | O(레코드 수) | 앱 시작 때 1회 |
| `evidenced` / `createRegistry` ([evidence.mjs](../../engine/evidence.mjs)) | 유한하지 않은 값은 Unknown으로 바꾼다 / 레코드 검증 · 중복 검사 | O(1) / O(레코드 × 필수 항목) | | |

### 세션이 길어질수록 커지는 것

| 자료 | 커지는 속도 | 영향 | 상태 |
| :--- | :--- | :--- | :--- |
| 입력 기록 지문(상태 갱신마다) | 드래그 1분에 입력 약 3,600개 | 개선 전: 갱신(0.5초)마다 (레인 수 + 1)번 전체 해시 → 1분 드래그(입력 약 3,600개, 레인 2개)에서 상태 갱신 1회의 지문 비용 Node 약 23~27 ms · headless Chromium 16 ms, 화면 갱신을 놓침 | **개선함.** 증분 지문, 같은 조건에서 Node 약 0.07 ms · headless Chromium 0.1 ms(각 버전 코드로 번갈아 잰 2026-12-14 저녁 재측정). 전후 측정과 수치 분류는 [FRAME_PERFORMANCE](FRAME_PERFORMANCE.md) |
| 레인 통계의 표시 간격 배열 | 60 Hz에서 1분에 3,600개 | `summary`가 매번 정렬: 10분에 레인당 약 7.7 ms | 측정만 함. 10초 · 60초 측정에서 병목이 아니어서 고치지 않음. 단계로 찾기는 단계마다 새로 시작 |
| 프레임 계획 배열 | 60 fps에서 1시간에 21.6만 개 | 탐색은 이진 탐색이라 느려지지 않음. 메모리만 늘어남 | 그대로 둠 |

## 3. 엔진과 화면의 책임 분리

`tests/engine/engine-purity.test.mjs`가 `engine/`의 모든 `.mjs`를 TypeScript 파서로 읽어 확인한다(주석 · 문자열 · 속성 이름은 사용으로 세지 않는다).

| 확인 항목 | 결과 | 근거 |
| :--- | :--- | :--- |
| DOM · `window` · `document` · `localStorage` · `matchMedia` | 쓰지 않음 | purity 테스트 |
| 시계 · 타이머(`performance`, `Date.now`, 인자 없는 `new Date()`, `setTimeout`, `requestAnimationFrame`) | 쓰지 않음. 시간은 화면이 인자로 넘긴다(`present(v)`, `lifecycleAt(t)`, `copyProgress(t)`) | purity 테스트, [frame-lanes.js](../../web/components/frame-lanes.js) `tick` |
| 날짜 문자열 해석 | 허용: `Date.parse(값)` (records.mjs:12, 46), `new Date(값)` (decision/review.mjs:39). 현재 시각을 읽지 않는다 | purity 테스트의 예외 규칙 |
| 난수 | `Math.random` 없음. 시드가 있는 `createRng`만 | purity 테스트 |
| 언어 설정에 따르는 표기 | `toLocaleString`은 `"ko-KR"`을 고정해 쓴 곳만 있음(decision/review.mjs) | purity 테스트 |
| `engine/` 밖 모듈 가져오기 | 없음 | purity 테스트, service-boundary 테스트(연구 폴더 금지) |

분리가 완전하지 않은 곳(동작에 문제는 없어 고치지 않고 기록만 한다):

1. **화면에 있는 모델 값.** 메모리 압박 단계(사용량/용량 > 0.8이면 '빠듯함', > 1이면 '부족')와 창 전환 멈춤 450 ms · 1,100 ms가 [web/views/memory-model.js:23-45](../../web/views/memory-model.js)에 있다. 화면에 '가상 예시'로 표시되지만 `demo1.json`의 근거 레코드에는 없다. 제안: `demo1.json`의 memory 영역과 Illustrative 레코드로 옮긴다.
2. **설정과 같은 값을 코드에 다시 적은 곳.** `validGpuLane`([gpu.mjs:101](../../engine/service/gpu.mjs))이 30·45·60 fps, 0·60·150 ms를, 저장 기록 검사([state-codec.mjs:107](../../engine/configuration/state-codec.mjs))가 배율 1·1.5·2를 직접 적어 둔다. 설정만 바꾸면 예전 기록이 잘못된 기록으로 판정될 수 있다. 제안: 설정에서 읽는다(저장 기록 호환성 검토가 필요해 이번에는 하지 않음).
3. **엔진이 HTML 문자열을 만드는 곳.** `engine/decision/review.mjs`(연구 그룹의 보관 기능)의 검토 보고서 내보내기가 이스케이프한 HTML 문자열을 만든다. DOM은 쓰지 않는다.
4. **화면이 엔진을 여러 번 부르는 곳.** CPU 단계 화면([cpu-steps.js:35](../../web/views/cpu-steps.js))은 문장을 만들 때마다 `runCpuLane`(0.57 ms)을 다시 실행한다. 결과가 결정적이라 값은 같고 비용도 작다.

## 4. 극단 입력과 경계 조건

`tests/engine/engine-boundaries.test.mjs`(35개). 원칙: 잘못된 입력은 숫자처럼 보이는 값을 만들지 않고 거부하거나 Unknown(값 없음)을 돌려준다. 저장 기록(localStorage)에서 들어오는 값은 이미 `decodeState` · `validateServiceReferences`가 먼저 검사한다(`configuration.test.mjs`의 `state: …` 테스트 12개).

테스트를 쓰며 찾은 문제와 이번에 고친 것(올바른 입력의 결과는 바뀌지 않는다. `engine-reproducibility.test.mjs`의 고정 지문으로 확인):

| 입력 | 고치기 전 | 고친 뒤 |
| :--- | :--- | :--- |
| 설정의 빈 목록(`multipliers: []`, `fps: []` 등) | `[].every(...)`가 참이라 통과 | 설정을 읽을 때 거부 |
| 설정의 `Infinity`, 문자열 숫자(`"2" >= 0`이 참) | 지연 · 기본 사용량 · 예약 공간 · app 사용량에서 통과 | 유한한 수만 허용 |
| 허용 범위 밖 배율(예: 10), 목록에 없는 기본 보정 수준 | 설정은 통과하고 실행할 때 실패 | 설정을 읽을 때 거부 |
| 입력 시각 `NaN` · 움직임 `NaN`/`Infinity` | 기록됨. `NaN` 시각은 적분기의 `t + 지연 ≤ 지금` 비교가 영원히 거짓이라 **그 뒤 입력이 모두 멈춘다**. 움직임이 `NaN`이면 카메라가 계속 `NaN` | 기록하지 않고 오류 |
| 메모리 비교 용량 0 · 음수 · `NaN` | 0이면 사용 비율 `Infinity` | 거부 |
| 저장 용량 0 · 음수 · `NaN` | 모든 파일 거부, 남는 공간 음수 또는 `NaN` | 거부 |
| 복사 크기 · 속도에 문자열 · `true` · `Infinity` | `"2" > 0`이 참이라 계산됨 | 거부 |
| 모르는 작업 데이터 id | `TypeError`(undefined 읽기) | 이름을 밝혀 거부 |

고치지 않고 테스트로 현재 동작을 고정한 것: 예약 공간(30GB)보다 작은 용량에서는 남는 공간이 음수로 계산된다(화면이 제공하는 용량에서는 생기지 않음). `"toString"` 같은 내장 속성 이름의 간격 설정은 다른 메시지로 거부된다. 시간을 되돌린 입력은 직전 시각으로 맞춘다. 3600초 가상 시간 한도를 넘는 CPU 작업은 값을 만들지 않고 멈춘다.

## 5. 재현성

| 비결정 요인 | 점검 결과 | 근거 |
| :--- | :--- | :--- |
| `Math.random`, 현재 시각 | 엔진에 없음 | purity 테스트 |
| 시드 난수 | 프레임당 정확히 2번 소비. 레인마다 `seed ^ hash32(조건)`로 따로 만들어 레인 사이에 난수 상태를 나누지 않음 | `engine-reproducibility.test.mjs` |
| 지연 생성 | 프레임을 묻는 순서가 달라도 같은 계획 | 같은 테스트 |
| 객체 순회 순서 | 지문은 키를 정렬한 JSON(`canonical`). 설정 키 순서를 모두 뒤집어도 결과 같음 | 같은 테스트 |
| 부동소수 합산 순서 | 메모리 합계를 반올림 없이 더하면 app을 연 순서에 따라 512개 조합 중 71개에서 마지막 자리가 달랐다(예: 37.2 vs 37.199999999999996). `memoryDemand`의 소수 둘째 자리 반올림 덕분에 결과는 순서와 무관 | 같은 테스트(512 조합 × 3 순서) |
| 적분 간격 | 240 Hz 고정 간격이라 잘게 나눠 진행하든 한 번에 진행하든 같은 상태 | 같은 테스트 |
| 프로세스 상태 | 별도 Node 프로세스에서 같은 결과 | 같은 테스트 |
| JavaScript 엔진 차이 | 사칙연산 · `Math.imul` · 정렬로 나오는 값(CPU · GPU 수치 · 프레임 계획 · 입력 지문 · 메모리 · 저장 공간 · 요약)은 Node · Chromium · Firefox · WebKit에서 바이트 단위로 같았다. **카메라 상태는 달랐다**: `Math.sin` · `Math.cos` · `Math.hypot`은 명세가 정확한 반올림을 요구하지 않아, 같은 30초 자동 재생에서 1,800개 상태 중 최대 1,546개가 마지막 자리에서 달랐고 최대 차이는 3.6×10⁻¹⁵(장면 반지름 26)였다. 그래서 `replayLane`의 지문은 같은 JavaScript 엔진 안에서만 같다 | `tests/e2e/engine-reproducibility.spec.mjs`(세 브라우저, 카메라는 오차 10⁻⁹ 이내로 비교) |

기존 검증 기록의 V8 "engine.determinism: pass"([validation-status.json](../../data/validation-status.json))는 같은 실행 환경 안의 반복을 뜻한다. 서로 다른 브라우저 사이의 카메라 지문 일치는 보장하지 않는다.
