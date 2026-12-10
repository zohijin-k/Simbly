# Cross-platform Evaluation Report · 구조 (측정 후 작성)

Windows 측정 결과를 가져온 뒤 작성할 보고서의 구조다. 수치는 `evaluate.mjs device`가 `lab/v2/xplat/results/evaluations/<label>/EVALUATION.md`에 **자동으로 채운다**.
분석자는 §6 해석과 아래의 최종 보고만 쓴다. 측정이 없는 상태에서 이 문서에 수치를 쓰지 않는다.

## 생성 절차

```sh
node lab/v2/xplat/analysis/import-result.mjs <simbly-xplat-result-win-*.zip>    # 검증 후 results/devices/<label>/ (덮어쓰기 거부)
node lab/v2/xplat/analysis/evaluate.mjs device lab/v2/xplat/results/devices/<label>
node lab/v2/xplat/analysis/predict.mjs --result lab/v2/xplat/results/devices/<label>   # 선택: 보정 조건만으로 계산한 예상값 표
```

## EVALUATION.md 자동 생성 섹션

| § | 내용 | 원천 |
|---|---|---|
| 0 판정 | 평가 가능 여부(위상 출처), 측정 유효성, 반복성, Model B 기준, 경합 가치, **G5 표기** | `acceptance`, `g5` |
| 1 측정 장비 | 수집한 메타데이터와 status (Unknown은 그대로 표시) | `metadata.json` |
| 2 측정 세션 | 세션·시도 목록, 중단 사유, 검증 경고 | validator |
| 3 세션별 결과 | 모델별 보류 오차(중앙·최대·평균 APE, MAE, RMSE, 부호 오차), 계열별, 동시 실행 수준별(≤P / ≤물리 / SMT 범위 / 초과 구독), Model B 보정 파라미터, 보정 비용, 반복성·드리프트·시작 편차·텔레메트리, 시나리오별 표 | `perSession` |
| 4 세션 간 전이 | 세션 1로 보정해 세션 2를 예측하고, 그 반대도 계산 (판정하지 않음) | `sessionTransfer` |
| 5 Mac 대 장비 | 동일 장비 예측(Mac run 2)과 교차 장비 보정 후 예측(장비 세션 1)을 다른 열로 비교. E/P 비, P 전체 활성 비, 대역폭 | `macComparison` |
| 6 해석 | **TODO 블록. 분석자가 작성** | — |

## 분석자가 작성할 최종 보고 (docs/v2/CROSS_PLATFORM_VALIDATION.md 갱신)

1. **결론 한 줄과 G5 표기.** 프로토콜 `gateMapping`의 문구를 그대로 쓴다. G5 PASS는 이 프로토콜로 나올 수 없다.
2. **Model B 판정.** 세션 1 보류 22개의 중앙·최대 APE와 기준(≤10% / ≤20%). 실패해도 수치를 그대로 보존한다.
3. **오차의 위치.** 계열별, 동시 실행 수준별 표에서 오차가 몰린 구간. 특히 SMT 범위(11–12 스레드)와 E 코어 진입 구간(3–10 스레드).
4. **Mac과 비교.** 렌더형 풀(C 계열)의 부호 오차 방향(Mac +6–8%), 파라미터 비교. 동일 장비 수치와 교차 장비 수치를 한 숫자로 합치지 않는다.
5. **보조 모델.** M2 정적 배치, M1 논리=물리, ratio 전이의 결과와 그것이 시사하는 점. 더 나은 보조 모델은 Model C 후보로만 적는다.
6. **측정 환경.** 반복성, 드리프트, 유효 성능, passive limit, 열 정지, 배경 부하, 편차 기록, Samsung Settings 모드(사용자 보고).
7. **보정 비용.** 장비 하나를 보정하는 데 든 조건 수, 실행 수, 시간.
8. **미검증 대상.** 제3 하드웨어, AMD/Intel 데스크톱, 외장 GPU, 실제 게임, 실제 프로그램, 구매 판단 데이터.
9. **다음 단계 결정.**
   - Model B 통과: E2(측정 없는 파라미터 예측)와 제3 장비 측정을 진행한다.
   - Model B 실패: 원인 가설을 세우고 xplat-2를 등록한 뒤 Model C를 새로 측정한다.
   - 측정 무효: 재측정한다.

## 금지

- Windows 결과를 보고 Model B나 프로토콜을 바꾼 뒤, 같은 데이터로 검증했다고 주장하는 것
- Unknown 메타데이터를 공급사 사양으로 채우는 것
- 기존 Mac 원본, `feasibility-gate.json`, rc 아카이브를 수정하는 것
- 두 노트북 결과로 데스크톱 시장 전체에 일반화하는 것
