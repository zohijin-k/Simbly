# Phase 4B — Empirical Performance Modeling

2026-11-26 KST. 실제 CPU 렌더링 분석을 제공한다. GPU/게임/새 하드웨어 예측 모델은 지원하지 않는다.

공식 Blender ZIP(원본 약 98 MiB)을 다운로드해 내부 CC0 LICENSE/README와 함께 보존했다. 원본 전체 438,671 submission을 streaming 검사하고 정확한 장치·Blender 4.3.0·monster·CPU·Windows 조건의 2,665개 원문 제출을 추출했다. 정규 thread count mismatch 38개를 report에 남겨 제외했다. 2,627개 유효 측정, 중복 0개, 23개 조건별 profile, 18개 CPU 모델이다. GPU board와 chipset을 억지 연결하지 않는다.

집계 모듈은 원본 samples_per_minute를 그대로 사용한다. 버전·scene hash·backend·OS·threads·script·time limit가 다른 값은 합산하지 않는다. 양수 유효값에 임의 outlier clipping을 하지 않았다. median과 n, min/max를 제공하고 n≥5에만 mean/p10/p90을 제공한다. p10/p90은 관측 분포이며 미래 시스템 예측구간이 아니다. 메모리/driver/OC/power 설정은 미확인이다.

같은 조건의 직접 관측이 충분해 empirical profile을 우선한다. 미측정 장치에 production regression을 적용하지 않는다. 오프라인 hardware-group split baseline 진단은 16개 CPU의 장치 median을 대상으로 한다. global median MAE 54.7915 / RMSE 66.7550 / MAPE 40.9205%, manufacturer median MAE 44.4801 / RMSE 56.3317 / MAPE 30.1569%다. 개선된 일부 지표가 새 장치 예측을 신뢰할 근거로 충분하지 않아 단순 baseline도 추론에는 사용하지 않는다. 예측구간 coverage와 architecture/lab holdout은 미수행이다.

Measured/Aggregated/Unsupported를 실제 근거에 따라 표시한다. Predicted/Fixture 유형은 지원 범위·계약상의 개념이며 현재 real inference가 반환하는 가짜 추정값은 없다. FPS는 Unsupported다. Blender를 게임 FPS로 환산하는 상수나 임의 GPU 점수는 없다.

`performance.ts` pure API, CLI adapter, `/data/metadata`, `/data/performance`, 저장된 evaluation performance가 연결된다. 작업 목록, exact profile resolve, empirical summary, unsupported estimate, comparability, metadata/coverage를 제공한다. offline evaluation script와 service query를 분리했다. 별도 서버·ML framework·AI API는 도입하지 않았다.

재현 명령/조건/한계/실측 통계·baseline 원본은 [방법론](data/PERFORMANCE_METHODOLOGY.md), [raw manifest](../datasets/raw/blender/selection-manifest.json), [baseline artifact](../benchmarks/phase4/baseline-evaluation.json)에 있다. n<5, version/backend/script 차이, invalid metric, conflicting duplicate, fixture boundary, out-of-domain을 자동 검사한다. 최종 검사 수치는 종합 보고서와 검증 자료를 따른다.

현재 집계는 `empirical-scene-1.1.0` / `blender-2026-11-25-cpu-v3`다. device type/source/알려진 driver·memory 조건을 분리하는 새 방법이므로 이전 v1/v2 파일을 수정하지 않고 새 버전으로 발행했다. 실제 원본에는 driver/memory가 없어 측정 수와 중앙값·진단 오차는 동일하다. 새 benchmark manifest와 원문 재parse·재집계 검증을 추가했다. 선택 원문 재추출도 기존 원본 bytes가 달라지면 덮어쓰지 않는다. [이전 v2 baseline](../benchmarks/phase4/baseline-evaluation-blender-cpu-v2.json)도 보존했다.
