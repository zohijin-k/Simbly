# 실측 장치 성능과 평가 방법

서비스 모듈 `packages/engine-reference/src/performance.ts`는 순수 TypeScript다. UI·DB·network·training에 의존하지 않는다. CLI가 immutable dataset을 읽어 전달한다. Engine의 성능 버전은 `empirical-scene-1.1.0`, 현재 data는 `blender-2026-11-25-cpu-v3`다. snapshot에 benchmark dataset version을, evaluation에는 각 profile의 conditions·표본 수·통계·source·dataset·model version을 보존한다. 현재 `modelVersion`은 집계 방법의 버전이며 학습된 예측 모델을 뜻하지 않는다. 과거 v1/v2 파일은 유지하고 해당 버전 조회에는 원래 집계 방법 버전을 표시한다.

## 지원 범위와 원본

Blender Open Data 공식 2026-11-25 snapshot의 단일 CPU / Windows / Blender **4.3.0** / **monster** scene만 지원한다. 장면의 SHA-256, backend, OS, 장치 thread count, benchmark script **3.1.1 또는 3.1.2**, time limit **30초**를 별도 grouping key로 사용한다. 따라서 script가 다른 값은 합산하지 않는다. 장치 간 비교는 각 CPU의 정규 thread count에서 같은 작업 조건인 경우에만 수행하며, 양쪽 thread count를 화면에 보존한다. CPU 제품이 달라 스레드 수 자체가 다른 것은 장치 비교의 대상이다. 스레드 수 변경에 따른 동일 CPU 비교는 별도 프로파일로 분리한다.

전체 원본 제출 **438,671건**을 스트리밍 검사했고, legacy shape **11,044건**은 이 지원 parser의 범위 밖이라 skip했다. 선택 조건에 맞는 **11,107건** 중 모델이 정확히 연결되는 원문 제출 **2,665건**을 보존했다. 제품명은 AMD/Intel vendor prefix, (R)/(TM), 코어 수 suffix 및 표기상 clock suffix만 정규화한다. fuzzy·부분 문자열 매칭은 없다. GPU chipset을 board SKU 성능으로 연결하지 않는다.

정규 thread count가 다른 **38건**을 제외한 **2,627건**이 집계 대상이다. 동일 ID 중복 **0건**, 결과 **23개 프로파일 / 18개 CPU 모델**이다. 제품 카탈로그 CPU 24개 중 18개가 적어도 한 개의 연결된 측정을 가진다. 모든 GPU·다른 OS·다른 Blender/scene·게임은 Unsupported다. 성능 optimizer의 비교 가능한 최소 5표본/script 3.1.1 대상은 **16개 CPU**다. 아직 사용자가 그 CPU의 가격을 입력하지 않았다면 optimizer 후보가 되는 것은 아니다.

Metric은 원본의 `samples_per_minute`를 그대로 사용한다. 단위 samples/min, 높을수록 빠르다. 전체 Blender score(sum of scenes)라고 부르지 않는다. 이 장치 단독 장면의 처리량을 게임 FPS 또는 전체 PC 점수로 바꾸지 않는다. resolution/preset/upscaling/frame generation은 이 작업에 해당 없으며 게임 값으로 채우지 않는다. 원본이 제공하지 않는 memory configuration/driver는 null로 보존하고 OC/power limit/환경 차이는 limitations에 남긴다.

## 통계와 불확실성

각 조건 그룹에서 중앙값을 제공한다. 단일 관측은 Measured, 복수 관측은 Aggregated다. 5표본 이상에만 mean과 선형 보간 empirical p10/p90을 제공하고, 그 미만에서는 percentile range를 null로 둔다. min/max와 sample count는 항상 보존한다. Observed Distribution은 제출 결과 분포이며 앞으로 조립할 시스템의 예측구간·신뢰구간이 아니다. 95% 신뢰도나 정확도 수치를 주장하지 않는다.

유효 양수 값에 임의 이상치 절단을 적용하지 않았다(이상치 제거율 **0%**). thread mismatch는 조건 불일치 필터이며 raw ID와 사유를 별도 report에 기록했다. OC/전력 제한을 식별할 수 없으므로 stock power에서 측정했다고 보장하지 않는다. 웹 사용자가 제출한 benchmark를 독립 실험실에서 재측정했다고 표시하지 않는다.

## 예측 모델 채택 판단

미측정 제품용 production predictor는 **없다**. 대부분의 연결 제품에는 직접 통계가 있고, 다른 CPU/architecture에 대한 충분한 검증된 feature/독립 lab holdout이 없다. Ridge/tree 같은 복잡한 모델을 장식으로 도입하지 않았다.

오프라인 진단 `node scripts/evaluate-profiles.mjs`는 16개 device median을 대상으로 leave-one-hardware-out 기준선을 평가한다. 모든 fold의 train/test hardware ID를 공개한다. 동일 제품의 원시 제출이 양쪽에 나타나는 split은 사용하지 않는다. 결과는 [원본 evaluation artifact](../../benchmarks/phase4/baseline-evaluation.json)다.

| 진단 기준선 | MAE samples/min | RMSE | Median AE | MAPE | R² |
| --- | ---: | ---: | ---: | ---: | ---: |
| 나머지 장치 중앙값 | 54.7915 | 66.7550 | 38.2269 | 40.9205% | -0.2566 |
| 같은 제조사 중앙값, 없으면 전체 | 44.4801 | 56.3317 | 49.6749 | 30.1569% | 0.1052 |

제조사 기준선이 일부 지표에서 개선되지만 충분한 일반화 근거로 채택하지 않는다. 이 오차는 held-out 장치 median 오차이며, 한 사용자의 시스템에서 발생하는 오차를 뜻하지 않는다. 학습된 개선 모델·architecture-level evaluation·독립 holdout·prediction interval coverage는 미수행/null이다. 근거가 없어 구간 coverage를 만들어내지 않는다. 추론에서 이 baseline을 사용하지 않는다.

## 인터페이스와 비교

`supportedWorkloads`, `estimatePerformance`, `aggregateMeasurements`, `comparePerformance`와 read-only metadata/API를 제공한다. 실제 profile로 정확한 하드웨어를 resolve하며, 범위 밖이면 Unsupported다. 입력 데이터 검증과 source import는 별도 CLI에 둔다. 저장된 Revision의 결과는 자동 재평가로 바뀌지 않는다. 새 저장은 현재 benchmark pointer로 평가하고 새 revision/조건을 보존한다. 기존 결과와 조건/dataset이 다르면 성능 비교는 Comparable=false다. 소표본(<5)도 변화율 비교를 제공하지 않는다.

현재 PC의 motherboard/RAM/storage/쿨러를 바꿔도 CPU profile이 같으면 이 장면의 CPU 단독 결과는 같다. 그 부품이 실제 시스템 성능에 영향을 주지 않는다는 주장이 아니다. 비용/전력 대비 성능 비율은 장치 단독 metric과 시스템 전체 비용을 혼동할 수 있어 제공하지 않는다.

## 재검증 보완

v3는 device type·출처·제공된 driver/memory 조건까지 집계 key에 포함한다. 현재 원본의 driver/memory는 null이므로 측정 수·중앙값·baseline 오차는 v2와 같다. 동일 장치의 스레드 수 변경은 Comparable=false다. 다른 CPU의 정규 스레드 수 차이는 장치 차이로 비교하며, object field 순서는 비교 결과에 영향을 주지 않는다. snapshot이 요청한 dataset과 전달된 dataset이 다르면 Unsupported다.

별도 benchmark manifest가 source/catalog/method와 raw·archive·selection·measurements·profiles의 SHA-256을 연결한다. `data:verify`는 실제 원문을 다시 parse하고 모든 profile과 report를 재집계해 대조한다. 연결되지 않은 하드웨어, 변경된 집계, 누락 manifest 또는 승인 세 항목 중 하나라도 철회된 출처는 실패한다. Baseline 진단도 검증된 current dataset에서 실행하며 임시 출력으로 재실행해 artifact 전체의 결정성을 검사한다.

최적화는 Blender 4.3.0/monster의 지정 scene checksum, CPU, Windows, script 3.1.1, 30초, samples/min, ≥5표본, 미확인 driver/memory라는 한 domain을 명시적으로 고정한다. 다른 버전·장면·OS·backend·script·시간·metric의 profile을 같은 순위에 넣지 않는다. 향후 다른 domain을 지원하려면 별도 선택·평가 정책이 필요하다.
