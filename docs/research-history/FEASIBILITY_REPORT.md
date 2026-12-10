# Simbly 3.0 · Feasibility Report

2026-11-30 KST · 엔진 `simbly-experience-0.1.0` · 원본: [`v3/results/`](../../research/results), [`v3/data/measurements/`](../../research/data/measurements).

> Phase 2·3 (2026-11-30) 결과는 [PHASE_2_3_REPORT](PHASE_2_3_REPORT.md)에 있다. 이 문서의 Phase 1 판정과 수치는 바꾸지 않았다.

## 0. 결론

**개발 시작 조건은 충족했다. 체험 검증은 일부만 통과했다. 공개 출시와 구매 판단 지원은 승인되지 않았다.**

| 항목 | 결과 |
|---|---|
| 작동하는 프로토타입 (Starter → Simulation → Spec Packs → Studio → Compare → My Specs) | ✓ 실제 Chromium E2E로 확인 |
| 엔진 결정론·동기화·재생 (V4, V7, V8) | **PASS** |
| 프레임 표시 타이밍 (V5) | **PASS** — 헤드리스 Chromium 타이밍 경로만. 실제 디스플레이 미검증 |
| 입력 지연 (V6) | **FAIL** → 측정 지연은 “미검증” 표시, 설정 지연만 근거 |
| 브라우저 한계 처리 (V9) | PASS (공허 — 등록 조건에서 저하가 발생하지 않음). 보조 시험은 §4 |
| 작업 완료 재현·반복성·세션 안정성 (V1–V3, EVP-1) | **FAIL** — 무관한 외부 프로세스의 CPU 부하 아래에서 측정 (탐색적 진단) |
| EVP-2 (환경 통제 추가) | **판정 없음** — 적합 시도 0회 (외부 부하로 사전 조건 미충족, 중단 조건 정상 작동) |
| 사용자 가치 | 미검증 (실험 계획만) |
| 기존 2.0 Feasibility Gate | NOT PASSED 그대로 (G5 FAIL, G6 FAIL, G7 FAIL). 다시 판정하지 않음 |

## 1. 실제 측정 데이터와 가상 데이터의 구분

| 데이터 | 등급 | 출처 | 범위 |
|---|---|---|---|
| R1 렌더 작업 완료 시간 (v2 run 1/2, 각 5회) | Measured | `lab/v2/results/measurements-m2-run{1,2}.json` | Apple M2 기기, 자체 커널, 완료 시점만 |
| R2 렌더 작업 완료 시간 (xplat 세션 1/2, 각 5회) | Measured | `lab/v2/xplat/results/devices/win-…/session-{1,2}.measurement.json` | i7-1355U 기기. 세션 2는 telemetry-missing 표시 |
| R1 타일별 시작·종료 (EVP-1 시도 1, 40회) | Measured (반복성 실패 표시) | `v3/data/measurements/r1-evp1-a1.json` (SHA `32859ce4…`) | 외부 부하 아래 측정 |
| R1/R2 기기 사실·직접 지표 | Measured | 측정 환경 기록·메타데이터 | 측정 시점 |
| R1 Model B 출력 | Unknown (EVP-1 V1 실패로 강등) | `model.r1.B` | v2에서 사전 등록 PASS 이력 보존 |
| R2 Model B 출력 | Unknown (G5 FAIL) | `model.r2.B` | 전문가 보기에서 “미검증 추정”으로만 |
| Essential·Performance 팩 | Illustrative | `ill.pack.*` | 존재하지 않는 구성 |
| 프레임 조건 | Illustrative | `ill.frame-conditions` | 체감 원리 |
| 브라우저 표시 간격·입력→화면 | Measured (이 브라우저) / 입력→화면은 미검증 | 실행 중 rAF | 모니터 지연 제외 |
| 이 기기 실제 실행 | Measured (n=1) | 브라우저 Web Worker | 브라우저 런타임과 Node 기준 측정의 차이는 검증 안 됨 |

## 2. EVP-1 측정 결과 (R1, 2026-11-30 01:04 KST, 사전 등록 후 첫 측정)

적합성: AC 전원(배터리 7–10% 충전 중), 모든 타일 checksum 일치, 32타일 완료 → **conforming**.
측정 전 부하 평균 3.59 / 3.23 / 3.52.

| 시나리오 | EVP-1 중앙 (s) | CV | 고정 모델 (s) | 모델 − 실측 | v2 run 2 (s) | 세션 차이 |
|---|---|---|---|---|---|---|
| C-p8-b0 | 1.123 | 24.9% | 0.842 | −25.0% | 0.824 | +36.3% |
| C-p8-b2 | 1.523 | 8.4% | 1.053 | −30.9% | 0.989 | +53.9% |
| C-p8-b4 | 1.360 | 22.6% | 1.264 | −7.1% | 1.168 | +16.4% |
| C-p8-b8 | 2.096 | 9.7% | 1.685 | −19.6% | 1.587 | +32.1% |
| C-p4-b0 | 1.747 | 15.5% | 1.432 | −18.1% | 1.320 | +32.4% |
| C-p4-b4 | 2.527 | 16.7% | 1.685 | −33.3% | 1.568 | +61.1% |

| 기준 | 결과 | 판정 |
|---|---|---|
| V1 재현 오차 | 중앙 22.3%, 최대 33.3% (C-p4-b4) | **FAIL** (≤10% / ≤20%) |
| V2 반복성 | CV ≤ 5% 시나리오 0/7 (P-t1 12.4% … C-p8-b0 24.9%) | **FAIL** |
| V3 세션 안정성 | 최대 \|Δ\| 61.1% | **FAIL** |

**탐색적 진단 (판정에 쓰지 않음, [`evp1-diagnosis.json`](../../research/results/evp1-diagnosis.json)):** 측정 직후 이 저장소와 무관한 다른 프로젝트의 Python 검증 스크립트가 CPU 약 550–580%(8코어 중 5–6개)를 쓰고 있었다. 실행 시간으로 보아 측정 구간 안에서 시작했다. 부하 평균은 측정 후 8.54로 올랐고, 단일 스레드 드리프트 지표 A-c1은 v2보다 13% 느렸다. 저전력 모드는 꺼져 있었고 열 경고는 없었다. EVP-1 적합성 조건에 외부 부하 기준이 없었으므로 세션은 적합이고 FAIL은 유지된다. 외부 프로세스는 중지하거나 건드리지 않았다.

**적용한 사전 등록 실패 조치:** R1 모델 출력 → Unknown(V1) · EVP-1 세션에 반복성 실패 표시(V2) · 측정 세션 날짜와 세션 간 차이 표시(V3). Balanced 팩의 기본 실측은 반복성 기준을 통과했던 v2 확증 측정으로 두고, EVP-1 타일 기록은 전문가 보기에서 선택할 수 있다.

## 3. EVP-2 (환경 통제 추가, 기준 동일)

| 시도 | 시각 | 결과 | 사유 |
|---|---|---|---|
| a1 | 01:14 KST | non-conforming, 0/40 | 첫 실행 전 외부 CPU 361% > 100%가 60초간 지속 → 등록된 중단 |
| a2 | 01:40 KST | non-conforming, 33/40 | 외부 CPU가 3회 연속 ≤100%를 확인한 뒤 시작. C-p4-b4 직전에 137%로 올라 중단 |

판정 규칙(첫 **적합** 시도만 판정)에 따라 **EVP-2 판정은 없다.** 그래서 EVP-1 실패 조치는 그대로 유지된다: R1 모델 출력 Unknown, 기본 실측은 v2 확증 측정.

탐색적 요약 (판정에 쓰지 않음, [`evp2-attempt2-exploratory.json`](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/evp2-attempt2-exploratory.json)): 시도 a2의 33회는 실행 전 외부 CPU가 19–92%였다. C 시나리오 중앙값은 v2 확증 측정 대비 −3.6% / −0.1% / +11.6% / −0.3% / −0.8% / +2.2%였고, C-p8-b2·b4의 CV는 14%·13%였다. 외부 부하가 낮으면 v2 값에 가까워진다는 정황이며, EVP-1 진단과 같은 방향이다. 확인하려면 다른 무거운 작업이 없는 시간대에 시도 a3을 실행해야 한다.

## 4. 브라우저 검증 (EVP-1 V5–V9, 첫 실행이 판정 대상)

환경: Chromium 159.0.8154.6 headless, rAF 60.24 Hz(물리 디스플레이 아님), 부하 평균 8.9(외부 부하). 판정 원본 [`evp1-browser-run1.json`](../../research/results/evp1-browser-run1.json) (SHA `79df1fa7…`), 판정 [`evp1-browser-evaluation.json`](../../research/results/evp1-browser-evaluation.json).

| 기준 | 측정 | 판정 |
|---|---|---|
| V5 표시 간격 | 60 fps: 16.81 ms (기대 16.67, +0.8%) · 30 fps: 33.33 ms (기대 33.33) · 60 fps+120 ms: 16.74 ms (+0.4%) · 120 fps 조건: 60.24 Hz에서 “표현 불가” 표시 | **PASS** |
| V6 입력→화면 (n=84/레인) | 60 fps: 46.8 ms (창 0–54.0) · **30 fps: 80.2 ms (창 0–70.7)** · 60 fps+120 ms: 164.0 ms (창 120–174.0) | **FAIL** |
| V7 동기화 입력 | 3개 레인 입력 로그 fingerprint 동일 | **PASS** |
| V9 한계 처리 | CDP 8× 스로틀에서 느린 갱신 0% → 경고 없음 (조건 충족, 경로 미실행) | PASS (공허) |

- V6 분석 (판정에 쓰지 않음): 등록한 상한은 프레임 하나를 기다리는 시간만 셌다. 실제로는 입력이 적용된 **뒤에 시작한** 프레임이 **완료**되어야 화면에 반영된다(최대 두 프레임). 여기에 입력 이벤트가 화면 갱신에 맞춰 정렬되는 지연이 더해진다. 기준은 바꾸지 않는다. 새 상한식은 새 프로토콜(EVP-3, 실제 디스플레이)에서만 등록한다.
- 판정 실행 이후 장면의 카메라 시작 위치와 자동 시점 경로를 바꿨다(시각 개선). 프레임 계획·표시·지연 측정 코드는 바꾸지 않았다. 이후 E2E 실행은 회귀 시험이며 판정을 대체하지 않는다.
- V9 보조 시험(등록 기준 아님): 메인 스레드에 45 ms 바쁜 작업을 16 ms마다 넣으면 경고가 표시되는지 §6 E2E에서 확인한다.

## 5. 재사용 검증

| 항목 | 결과 |
|---|---|
| v2 DES 엔진 바이트 동일 (SHA `19049e62…`) | ✓ |
| Model B 재계산이 v2 판정값을 재현 | R1 2.8401% / 8.4374% PASS, R2 6.3694% / 22.8379% FAIL — v2 기록과 일치 |
| 보존 대상 (rc.1–3, 측정 560회, 프로토콜, 게이트, telemetry-missing, zip) SHA | 변경 없음 |
| rc 소스 fingerprint | `727ae8e4…20b8` 변경 없음 |
| 브라우저 실제 실행 커널 | Node 기준 커널과 checksum 1735417422 일치 |

## 6. 테스트 결과 (2026-11-30 01:30–01:53 KST, 최종 실행)

| 묶음 | 명령 | 결과 |
|---|---|---|
| 3.0 단위 테스트 (결정론·프레임 타이밍·입력 지연·사양팩 스키마·동일 조건 비교·초기화·Replay·출처 추적·Unknown·미지원 시나리오·보존·검증 상태) | `node --test v3/tests/` | **49/49 PASS** |
| 3.0 브라우저 E2E (Starter 전체 흐름, 실제 실행, 다크·390 px, V5/V7 회귀, V9 + 보조) | `node v3/tests/e2e/starter.e2e.mjs` | **20/20 PASS** (회귀 실행. 판정은 첫 실행 기준) |
| 3.0 lint | `npx eslint v3` | PASS |
| 기존 제품 테스트 (core, contracts, engine-v1, phase4, geometry, release, release-gate) | `npm test` | **99/99 PASS** |
| 기존 2.0 엔진 테스트 | `node --test lab/v2/tests/` | **14/14 PASS** |
| 기존 xplat 테스트 (**지난번 Mac 배터리 28% 안전 정지로 실패한 키트 스모크 2개 포함**) | `node --test lab/v2/xplat/tests/` | **21/21 PASS** — AC 전원(배터리 52% 충전 중)에서 재실행 |
| 계약·fixture | `npm run contracts` | PASS |
| 타입 검사 | `npm run typecheck` | PASS |
| 기존 lint | `npm run lint` | PASS |
| rc.3 아카이브 검증 (읽기 전용) | `npm run release:verify` | 검증 통과, 상태 `Blocked` (기존과 동일) |

**실행하지 않은 테스트 (PASS로 보고하지 않음):**

| 테스트 | 사유 |
|---|---|
| `npm run test:api` (Spring·임시 PostgreSQL) | Java/Maven·DB 런처가 필요하고 오래 걸린다. 3.0은 `apps/api`를 바꾸지 않았다(소스 fingerprint 동일로 확인) |
| `npm run test:e2e`, `npm run test:secure` (기존 앱 Playwright) | 로컬 DB·API·OIDC 시험 서버가 필요하다. 3.0은 `apps/web`을 바꾸지 않았다 |
| `npm run release:gate` | 실행하면 보존 증거 `docs/testing/phase7/release-gate.json`을 덮어쓴다. 같은 판정 로직은 `release-gate.test.mjs`(npm test)가 임시 폴더에서 검증했다 |
| `node scripts/local-release-checks.mjs` | `.runtime/*.log` 증거 로그를 덮어쓴다. 구성 단계(format 제외)를 위 명령으로 개별 실행했다 |
| `lab/v2/tests/wireframe-smoke.mjs` | 보존 대상 `lab/v2/results/screenshots/`를 덮어쓴다 |
| 실제 디스플레이·다른 브라우저·실제 모바일·스크린리더 | 장비·환경 없음 |
| 사용자 가치 실험 | 참가자·동의 절차 없음 |

마지막 E2E 수치: 이 기기 실제 실행 3.60 s (헤드리스 Chromium, 동시 작업 4, n=1). 표시 간격 16.82 / 33.33 / 16.70 ms. 입력→화면 47.2 / 80.4 / 164.1 ms로 V6 실패가 재현됐다. 보조 V9에서 느린 갱신 56%, 경고 표시. 부하 평균 3.8.

## 7. 미해결 문제

1. **R1 측정 환경 통제** — EVP-1이 외부 부하로 실패했다. 통제된 시간대의 적합 측정이 필요하다(EVP-2).
2. **실제 디스플레이 미검증** — V5는 헤드리스 타이밍 경로만 검증했다. V6는 실패했다. 고주사율 모니터와 측정 장비가 필요하다.
3. **Modeled 등급의 현재 인스턴스 없음** — R1은 체험 검증 실패로, R2는 G5로 강등됐다. 측정하지 않은 조건(작업 스레드 4·동시 작업 2/8)은 Unknown으로 표시된다.
4. **작업 범위 2종** — 영상 편집·개발·일상 사용은 지원 예정이다. 상용 프로그램 지원은 없다.
5. **사용자 가치 미검증** — 실험 계획만 있다.
6. **R2 타일 타임라인 없음** — 완료 시점만 재생한다.
7. **브라우저 실제 실행 vs 기준 측정** — 런타임이 다르다(브라우저 V8 vs Node worker_threads). 비교는 참고용이다.
8. **제품 편입 전** — 3.0은 `v3/`에 있으며, 기존 Next/Spring 앱에 통합되지 않았다.
