# Cross-platform results

| 경로 | 상태 |
|---|---|
| `mac-m2-reanalysis.json` | 기존 Mac 측정(run 1/2)을 일반화한 코드로 다시 계산한 결과. 원본 파일은 변경하지 않음 |
| `devices/win-20261129-144502Z/` | Galaxy Book3(i7-1355U) 측정 원본. `import-result.mjs`로 가져옴 (zip SHA256 `2ae2b2f6…3b37`, 검증기 PASS). 이 폴더는 수정하지 않는다 |
| `evaluations/win-20261129-144502Z/` | `evaluation.json`과 `EVALUATION.md`(§6 해석은 분석자가 작성). `evaluate.mjs device`가 생성. `diagnostics.json`은 `diagnose.mjs`가 만든 탐색적 진단이며 판정에 쓰지 않음 |
| `feasibility-gate-reassessment-xplat-1.json` | G1–G7 재평가. 원본 `lab/v2/results/feasibility-gate.json`은 수정하지 않음 |

판정: Model B 세션 1 보류 오차는 중앙 6.4%, 최대 22.8%(B-s4)로 최대 기준 20%를 넘었다 → **G5 FAIL (이 장비, Model B)**. 측정은 유효하다.
보고: [docs/v2/CROSS_PLATFORM_VALIDATION.md §11](../../../../docs/feasibility-history/CROSS_PLATFORM_VALIDATION.md).
