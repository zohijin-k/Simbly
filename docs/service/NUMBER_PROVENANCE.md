# 화면 수치의 출처 분류

2026-12-13 · 서비스 화면(네 체험 · 작업과 기준)과 README에 나오는 수치를 코드에서 출처까지 따라가 분류했다.
엔진의 근거 등급(`Measured` · `Modeled` · `Illustrative` · `Unknown`, [evidence.mjs](../../engine/evidence.mjs))을 그대로 쓰고, 아래 네 분류로 묶었다.

| 분류 | 뜻 | 엔진 등급 |
| :--- | :--- | :--- |
| **실측 기반** | 이 브라우저나 연구용 기준 기기에서 실제로 잰 값 | `Measured` |
| **공개 사양 기반** | 제작사가 공개한 사양 · 요구 조건을 출처 주소와 확인일과 함께 옮긴 값 | 사양 자료(`source.url`, `checkedAt`) |
| **모델 가정** | 원리를 보여 주려고 정한 가상 조건과, 그 조건으로 엔진이 계산한 값. 근거 레코드가 "특정 제품의 성능이 아니다"라고 적는다 | `Illustrative` |
| **근거 미확인** | 근거 레코드나 출처가 저장소에 없거나, 검증에 실패해 숫자로 쓰지 않는 값 | `Unknown` 또는 기록 없음 |

검증된 성능 모델(`Modeled`)로 화면에 나오는 서비스 수치는 없다. 연구 모델의 결과는 사전 등록 검증(G5)이 실패해 `Unknown`으로 표시한다([PHASE_5_REPORT](../research-history/PHASE_5_REPORT.md)).

## 네 체험

| 화면 수치 | 값 | 분류 | 출처(코드) | 화면 표기 |
| :--- | :--- | :--- | :--- | :--- |
| CPU 처리 조건 | 가상 4코어 × 코어당 1.0 CU/s × 1.0·1.5·2.0배 | 모델 가정 | `demo1.json` cpu, 레코드 `ill.svc.cpu-throughput` | "가상 처리 속도", "가상 처리량 N배" |
| CPU 작업 | 사진 32조각, 조각당 0.4·0.75·1.25 CU | 모델 가정 | `ill.svc.cpu-workload` | 근거 창 |
| CPU 완료 시간 | 예: 보통 1.0배 6초 | 모델 가정(위 조건으로 DES가 계산) | [cpu.mjs](../../engine/service/cpu.mjs) `runCpuLane` | `Illustrative` 값으로 반환 |
| GPU 프레임 조건 | 30·45·60 fps, 추가 지연 0·60·150 ms, 흔들림 3% / 35% + 1.2초마다 평균 60 ms 끊김 | 모델 가정 | `ill.svc.frame-conditions` | "엔진이 계산한 값(예시)" |
| GPU 엔진 수치 | 평균 간격 · 흔들림 · p95 · 긴 프레임 · 입력→프레임 | 모델 가정(시드 11, 10초 구간 계산) | [gpu.mjs](../../engine/service/gpu.mjs) `gpuLaneStats` | 같은 문단에 "예시", "모니터·운영체제 지연은 포함하지 않습니다" |
| 화면 갱신 속도 | 예: 약 60 Hz | 실측 기반(지금 이 브라우저의 갱신 간격 20번째 백분위수) | [frame-engine.mjs](../../engine/frame-engine.mjs) `estimateDisplay`, [frame-status.js](../../web/components/frame-status.js) | "(이 브라우저에서 측정)" |
| 표시 간격 · 반복 표시 비율 | 예: 16.7 ms | 실측 기반(이 브라우저 · 이 화면만). 검증 V5는 headless Chromium 범위에서만 통과 | `createLaneStats`, [validation-status.json](../../data/validation-status.json) `frame.presentedTiming` | "(실측)이며 이 브라우저·이 화면에만 해당" |
| 브라우저 입력→화면 갱신 | 측정값 | 근거 미확인(측정은 하지만 V6 검증 실패) | `frame.inputLatency: fail` | "(미검증)" |
| 실제 입력→빛 | 없음 | 근거 미확인(측정 장비 없음) | [frame-status.js](../../web/components/frame-status.js) | "실제 입력→빛: 미확인" |
| 표시할 수 없는 조건 | 화면 갱신보다 높은 fps | 계산 규칙(평균 프레임 길이 ≥ 갱신 간격 × 0.98) | `representability` | "이 화면에서 볼 수 없음" |
| 메모리 비교 용량 | 16·24·32GB | 공개 사양 기반(판매 구성 용량과 같은 값을 비교 지점으로 고름) | `demo1.json` memory.capacities, [macbook-catalog.json](../../data/service/macbook-catalog.json) | 용량 카드 |
| app별 사용량 · 운영체제 기본 사용량 | 예: 브라우저(탭 10개) 3GB, 운영체제 4GB | 모델 가정(사용자가 바꿀 수 있는 입력) | `ill.svc.memory-demands` | "가상 예시", "가상 사용량" |
| app 공식 최소 · 권장 메모리 | 예: Photoshop 8 / 16GB | 공개 사양 기반(5개 app, 확인일 2026-12-02, 출처 주소) | [app-requirements.json](../../data/service/app-requirements.json) | "공식 최소·권장 메모리와 대조", 수치가 없는 app은 "미확인" |
| 메모리 합계 · 남는 양 · 모자라는 양 | 예: 43.8GB, 24GB면 19.8GB 모자람 | 모델 가정(위 입력의 산술) | [memory.mjs](../../engine/service/memory.mjs) | "가상 기준" |
| 용량을 넘었을 때의 동작 | 없음 | 근거 미확인(예측하지 않음) | `memoryComparison`의 `overBehavior: Unknown` | "속도 영향 미확인" |
| 메모리 압박 단계와 창 전환 멈춤 | 사용률 > 0.8 '빠듯함', > 1 '부족', 멈춤 450 · 1,100 ms | **근거 미확인**(화면 코드의 상수이며 근거 레코드가 없다. 숫자는 화면에 나오지 않고 멈춤 연출로만 쓰인다) | [memory-model.js:23-45](../../web/views/memory-model.js) | "가상 예시 · 압축이 시작돼 … 멈출 수 있습니다" |
| 저장 용량 | 512GB · 1TB · 2TB(+4TB) | 공개 사양 기반(판매 구성 용량과 같은 값) | `demo1.json` storage.capacitiesGb, macbook-catalog | 용량 카드 |
| 단위 환산 | 1GB = 10⁹ 바이트, GiB 표시 = 바이트 ÷ 2³⁰ | 정의(계산) | [storage.mjs](../../engine/service/storage.mjs) `capacityUnits` | |
| 시스템 예약 공간 | 30GB | 모델 가정 | `ill.svc.storage-files` | README "(예시)" |
| 파일 크기 | 앱 묶음 20GB, 게임 80GB, 사진 1,000장 5GB, 4K 영상 1시간 45GB | 모델 가정 | `ill.svc.storage-files` | "가상 예시" |
| 전송 속도 · 복사 시간 | 500 · 1,500 · 3,000 MB/s, 시간 = 크기 ÷ 속도 | 모델 가정(일정 속도, 용량과 독립) | `ill.svc.storage-speeds` | "(가상)", "실제 전송은 … 일정하지 않을 수 있습니다" |
| 복사 재생 배속 | 가상 시간 10배 | 표시 방식(성능 값 아님) | `demo1.json` storage.playbackSpeed | "가상 시간 · 10배 재생" |

## 작업과 기준 · 기타

| 화면 수치 | 분류 | 출처 |
| :--- | :--- | :--- |
| 기준 문장의 숫자(예: "6.67초까지 기다릴 수 있음") | 모델 가정. 저장한 숫자가 아니라 저장한 조건을 열 때마다 엔진으로 다시 계산한다 | [summary.mjs](../../engine/service/summary.mjs) `experienceSummary`(`notPurchaseRecommendation: true`) |
| MacBook 구성(칩 · 코어 수 · 메모리 · SSD) | 공개 사양 기반(17개 구성, 모델마다 Apple 출처 주소, 확인일 2026-12-02). 성능 값은 붙이지 않는다(`performance: null`, `loadMacOptions`가 성능 필드를 거부) | macbook-catalog.json, [config.mjs](../../engine/service/config.mjs) `loadMacOptions` |
| 연구 화면의 측정값 | 실측 기반(기준 기기 MacBook Air M2 한 대, 원본 SHA-256) | [research/README.md](../../research/README.md), `research/data/measurements` |
| 연구 화면의 모델 결과 | 근거 미확인(검증 실패로 `Unknown`) | `render.taskCompletionReproduction: fail` |

## 확인 결과와 고친 것

- 서비스 화면에서 가정값을 실제 제품의 성능처럼 말하는 문구는 찾지 못했다. 모델 가정 값은 모두 "가상", "예시", "(가상)"이 함께 나오고, 실측 값은 "이 브라우저에서 측정"처럼 범위를 붙인다.
- README의 체험 조건 표와 한계 문단도 위 분류와 맞는다. 바꾼 문구는 없다.
- 이 웹앱 자체의 실행 성능(화면 갱신을 놓친 비율, Long Tasks API의 긴 작업 수, 입력 지문 함수의 호출 시간)은 화면 수치가 아니므로 이 표에 넣지 않는다. 이 값들은 [FRAME_PERFORMANCE](FRAME_PERFORMANCE.md)에 실측 + 합성 조건(headless · CPU 감속 · 스크립트 입력)으로 따로 적는다. 예를 들어 그 문서의 "p99 간격 83 ms"는 앱 코드가 늦어서 생긴 실제 간격이고, 위 표의 "1.2초마다 평균 60 ms 끊김"은 엔진이 만든 가상 조건이다. 2026-12-14에 README에 성능 문장을 한 줄 더하며 두 종류를 같은 문장에 섞지 않도록 확인했다.
- 근거 레코드가 없는 값은 메모리 압박 단계와 멈춤 시간 하나다. 화면에 숫자로 나오지 않고 "가상 예시" 연출로만 쓰여 이번에는 그대로 두었다. 근거 레코드로 옮기는 것을 [ENGINE_ALGORITHMS](ENGINE_ALGORITHMS.md) 3절에 제안으로 남겼다.
- 모델 가정의 한계: 저장 공간 체험은 용량과 전송 속도를 서로 독립인 조건으로 다룬다. 실제 제품에서는 같은 제품군이라도 용량별 구성에 따라 SSD 속도가 다른 경우가 있다고 알려져 있다(이 저장소에서 측정하거나 출처를 붙이지 않은 일반적인 사례). 화면 문구는 "용량을 늘렸다고 복사 속도가 자동으로 빨라지지는 않습니다"로, 독립 가정을 사실로 단정하지는 않는다.
