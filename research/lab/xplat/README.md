# Simbly 2.0 · Cross-platform Simulation Validation Lab

Mac(Apple M2)에서 확정한 시뮬레이션 모델 구조가 다른 아키텍처·OS(Intel 하이브리드 x86-64 / Windows)에서도 성립하는지 검증하는 실험 경로다.
기존 `lab/v2/measure`, `lab/v2/sim`, `lab/v2/analysis`, `lab/v2/results`는 **읽기만** 한다. 여기서 수정하지 않는다.
보고: [docs/v2/CROSS_PLATFORM_VALIDATION.md](../../../docs/feasibility-history/CROSS_PLATFORM_VALIDATION.md).

| 경로 | 내용 |
|---|---|
| `protocol/xplat-protocol-1.json` | **사전 등록 프로토콜** (측정 전 등록, SHA는 `REGISTRATION.json`) |
| `protocol/xplat-smoke.json` | 키트 자체 점검용 짧은 프로토콜 (증거 아님) |
| `kit/` | Windows 측정 키트 원본. `node/kernels.mjs`·`worker.mjs`·`harness-lib.mjs`는 `lab/v2/measure`와 바이트 동일 |
| `kit/node/xrun.mjs` | 실행기: 세션·워밍업·안전 정지·텔레메트리·체크섬 검증·manifest·SHA256SUMS |
| `kit/node/metadata.mjs`, `kit/windows/*.ps1` | 하드웨어 메타데이터 수집기 (플랫폼 어댑터) |
| `kit/node/validate-result.mjs` | 결과 검증기 (측정 장비와 Mac 양쪽에서 실행) |
| `schemas/` | 메타데이터·측정 JSON Schema |
| `build-kit.mjs` | 불변 키트 패키지 생성 → `dist/` (기존 버전 덮어쓰기 거부) |
| `analysis/import-result.mjs` | 결과 zip 검증 후 `results/devices/<label>/`로 가져오기 (덮어쓰기 거부) |
| `analysis/evaluate.mjs` | Model A/B(+보조) 교차 장비 평가, Mac 재분석 |
| `analysis/models.mjs`, `metrics.mjs`, `report.mjs` | 일반화한 보정 규칙, 지표, 보고서 생성 |
| `analysis/predict.mjs` | 모델 실행기: 보정 조건만으로 전 시나리오 예상값 계산 |
| `analysis/diagnose.mjs` | 평가 후 **탐색적 진단** (판정 안 함): 텔레메트리 누락 민감도, 반복 1회 제외 강건성, 스트림 처리량 곡선, SMT 구간, 반복성 이상값 |
| `tests/` | 동등성·분석·키트 테스트 (합성 데이터는 임시 폴더에서만 생성) |
| `results/` | `mac-m2-reanalysis.json`(기존 Mac 원본 재계산), `devices/`(가져온 측정), `evaluations/` |

```sh
node --test lab/v2/xplat/tests/                                   # 테스트
node lab/v2/xplat/build-kit.mjs                                   # 키트 패키지 (이미 있으면 거부)
node lab/v2/xplat/analysis/import-result.mjs <result.zip>         # 측정 결과 가져오기
node lab/v2/xplat/analysis/evaluate.mjs device lab/v2/xplat/results/devices/<label>
node lab/v2/xplat/analysis/evaluate.mjs mac-reanalysis            # Mac 원본 재계산 (원본 불변)
node lab/v2/xplat/analysis/predict.mjs --result lab/v2/xplat/results/devices/<label>
```

이 경로는 rc 소스 fingerprint 범위 밖이다. Feasibility Gate가 통과되기 전에는 `apps/`·`packages/`로 옮기지 않는다.
