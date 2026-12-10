# Simbly 3.0 · Phase 2 & 3 Report — Starter, Spec Packs and Simulation Studio

2026-11-30 KST · `0.3.0-dev.2` · 공개 출시 승인 아님 · 새 릴리스 후보 아님 · 기존 Next/Spring 제품에 편입하지 않음.
이전 상태 보존: Phase 1 웹·테스트·스크린샷·문서 → `v3/archive/phase1-prototype.tar.gz` (SHA256 `ed3718e2…2ebd`). rc.1–rc.3, v2 실험, xplat 측정, G5 FAIL, EVP-1 FAIL, EVP-2 중단 기록은 바뀌지 않았다 (보존 테스트 통과).

## 0. 요약

| 항목 | 결과 |
|---|---|
| 제품 흐름 Starter → Studio → Compare → My Specs (+ Simulations, 사양팩) | **작동** — 실제 Chromium E2E 23/23 |
| 작동하는 시뮬레이션 | 프레임 체험, 타일 렌더 작업(3D 렌더링·멀티태스킹) — **available** |
| Development Simulation (실제 tsc 빌드) | **구현·실제 실행·실측 기록 확보.** 등록 판정(DEV-1)은 **아직 판정 없음** — 적합 시도 없음(a1 37/40에서 외부 CPU로 중단, a2는 30분간 조건 미충족으로 시작 못 함). 등록된 실패 조치에 따라 개발 시뮬레이션은 “검증 대기”로 표시되고 작동하는 것처럼 제공하지 않는다 |
| FX-1 (프레임 개선 검증, 사전 등록) | F1 PASS · F2 **미판정(판정 실행의 러너 오류)** · F3 PASS(경고 경로 실제 실행) · F4 PASS · F5 PASS |
| EVP-2 | **판정 없음** — 시도 a3 11/40에서 외부 CPU 360%로 등록된 중단 작동, a4는 조건 미충족으로 시작 못 함 |
| 사용자 가치 | 실험 환경 구현. **검증하지 않음** (참가자·승인 없음) |
| 구매 추천 | 엔진이 차단 (`requirement-only`). My Specs는 개인 성능 목표 명세서 |

## 1. Starter 개선 전후

| | 전 (Phase 1, [`starter.png`](../../v3/archive/phase1-prototype.tar.gz) 보존본) | 후 ([`starter.png`](../../v3/results/screenshots/starter.png), [`starter-mobile.png`](../../v3/results/screenshots/starter-mobile.png), [`starter-dark.png`](../../v3/results/screenshots/starter-dark.png)) |
|---|---|---|
| 첫 화면 | 프레임 프리뷰 1종 + 6개 카테고리 카드 | 작업 탭(게임·3D 렌더링·멀티태스킹, 개발은 검증 후) 아래 **바로 조작·재생되는 프리뷰**. 탭마다 실측 재생 또는 직접 조작 |
| 카테고리 정보 | 질문 + 범위 설명 | **프로그램·작업 / 체험 / 확인할 수 있는 차이 / 지원 상태·근거(등급 태그)** 4칸 |
| 다음 단계 | 카테고리 → 사양팩 선택 → Studio | **한 번 클릭으로 Studio** (실측 우선 추천 조합, 멀티태스킹은 동시 작업 ‘보통’ 적용) |
| 지원 예정 | 비활성 카드 3개(같은 크기) | 하단 한 줄 “준비 중: …”, 조작 불가 |
| 프레임 비교 | 프레임 수 · 끊김 · 입력 지연 | 프레임 수 · **고르지 않은 간격(평균 동일)** · 입력 지연 |

## 2. 작동하는 시뮬레이션

| 시뮬레이션 | 상태 | 근거 |
|---|---|---|
| 프레임 체험 (`simbly-frame-0.2.0`) | available | 조건 예시, 표시 간격·그리기 부하 이 브라우저 실측, 입력→빛 Unknown |
| 타일 렌더 작업 | available | R1·R2 실측, 예시 팩, 모델은 Unknown (EVP-1 V1 / G5) |
| TypeScript 빌드 (`dev-build`) | **pending (검증 대기)** — 구현·실제 실행 가능, DEV-1 판정 전이라 Starter·Studio에서 작동하는 것처럼 보이지 않음 | 실제 tsc 5.9.3 실행 기록 (R1) |
| 영상 편집, 일상 사용 | planned | — |

## 3. Development Simulation 실제 구현 및 실측 결과

**작업 선정** — 설치된 도구 조사: Node 26.13.1, TypeScript 5.9.3(`node_modules`), ESLint, Prettier, Playwright, Java(Maven 없음), Python 3. Go/Rust/esbuild 없음. 새 설치 없이 재현 가능한 실제 개발 작업으로 **TypeScript 컴파일(tsc)** 을 선택했다. 입력은 이 저장소의 자체 코드(`packages/engine-reference` + `contracts`)의 고정 사본 10개 파일 4,037줄(SHA256 매니페스트 `0d9ceea4…9780`). 테스트 실행(`node --test`)은 입력이 계속 바뀌어 제외했다.

**구현** — `v3/measure/dev-harness.mjs`(새 작업 폴더 생성 → 고정 tsconfig·package.json → `node …/tsc -p tsconfig.json --extendedDiagnostics` 실행 → 시작·첫 출력·종료 이벤트, tsc 단계 타이머, 종료 코드, 출력물 해시, 전체 로그), 기록기 `record-dev.mjs`, 평가 `evaluate-dev.mjs`, 엔진 `dev-engine.mjs`(재생·동기화·Unknown 처리), Studio 터미널 레인, 로컬 서버 실제 실행 API(`/v3/api/dev/run`, 열거값만 허용·동시 1회), Compare(빌드 시간·범위·반복성·단계별 시간·이 기기 실행 비교 가능성).

**기록하는 조건** — 작업(`full` 전체 빌드 / `incremental` 파일 1개 수정 후), 캐시 상태(증분 캐시 유무, OS 파일 캐시는 사전 실행으로 데움), 실행 프로파일(R1 기본 / 효율 코어 제한 `taskpolicy -c background`), 동시 작업 0/4, 도구 버전(Node, TypeScript, @types/node), 하네스 버전, 기기 식별, 전원, 외부 CPU.

**실측 결과**

DEV-1 시도 a1 (2026-11-30 02:16–02:21 KST, R1, AC, 저전력 모드 꺼짐) — **non-conforming**: 37/40 실행 후 외부 CPU 194% > 100%로 등록된 중단 조건 작동. 판정 규칙상 판정에 쓰지 않는다. 아래는 **탐색적 요약**이며 앱에서 값으로 쓰지 않는다(비적합 기록은 엔진이 제외).

| 작업 | 프로파일 | 동시 작업 | n | 중앙 (s) | 범위 (s) | CV |
|---|---|---|---|---|---|---|
| 전체 빌드 | 기본 | 0 | 4 | 0.587 | 0.583–0.593 | 0.8% |
| 전체 빌드 | 기본 | 4 | 3 | 0.747 | 0.709–0.784 | 5.0% |
| 전체 빌드 | 효율 코어 제한 | 0 | 5 | 3.354 | 3.325–3.497 | 2.5% |
| 전체 빌드 | 효율 코어 제한 | 4 | 5 | 2.622 | 2.373–2.817 | 6.2% |
| 수정 후 다시 빌드 | 기본 | 0 | 5 | 0.488 | 0.480–0.496 | 1.3% |
| 수정 후 다시 빌드 | 기본 | 4 | 5 | 0.679 | 0.622–0.691 | 4.2% |
| 수정 후 다시 빌드 | 효율 코어 제한 | 0 | 5 | 2.826 | 2.293–2.963 | 9.7% |
| 수정 후 다시 빌드 | 효율 코어 제한 | 4 | 5 | 2.164 | 2.038–2.472 | 7.7% |

- 37회 모두 exit 0, 작업별 출력 해시가 하나(전체 `210b588c…`, 증분 `d6425ec4…`) → 출력은 결정적으로 보인다(D2 판정 아님).
- 단일 연산 탐침: 기본 0.603 s, clamp 1.776 s → 비율 2.94 (D4 기준 1.25 이상이나 판정 아님).
- 같은 기기에서 효율 코어 제한 시 전체 빌드가 약 5.7배 느렸다. 코어 수(8 → 4)보다 코어 종류의 영향이 크다는 정황이나, 이 기기·이 작업·비적합 세션에 한정된다.
- 단위 테스트에서 실제 tsc를 다시 실행해 a1과 같은 출력 해시를 재현했다(같은 입력 → 같은 출력). E2E에서는 로컬 서버를 통한 실제 실행 3회를 확인했다.
- 원본: [`v3/data/measurements/r1-dev1-a1.json`](../../v3/data/measurements/r1-dev1-a1.json), 평가 [`dev1-evaluation.json`](../../v3/results/dev1-evaluation.json) (verdict: not-judged).

판정이 나면 `retry-measurements.sh`가 `evaluate-dev.mjs` → `apply-dev1.mjs` → `build-evidence.mjs` → D3 테스트를 순서대로 실행한다. D2가 PASS이면 개발 시뮬레이션이 자동으로 available이 된다(카탈로그 게이트). UI 경로는 비적합 기록을 임시로 값처럼 쓰는 **UI 스모크 모드**(`SIMBLY_E2E_DEV_UI`, 결과는 scratch 폴더, 근거 아님)로 E2E 23/23을 확인했다. 이 과정에서 실행 프로파일이 다른 팩이 같은 기기의 렌더 측정을 물려받는 잠재 버그를 찾아 고쳤다(테스트 추가).

**구분** — Studio에서 “실측 기록 재생”과 “실제 실행 · 이 기기”를 레인 모드로 구분한다. 사용자 기기 실행은 같은 코드 해시·TypeScript 버전·작업·조건일 때만 기록과 비교 가능하다고 표시하고, 기록과 합치지 않는다. 다른 기기(R2)의 기록은 없으므로 Wide 팩은 이 작업에서 값을 갖지 않는다(Unknown, “기록 없음”).

## 4. Gaming Experience 개선

| 요구 | 구현 | 확인 |
|---|---|---|
| 직접 이동·시점 조작 | 드래그, W A S D·방향키, Q/E | E2E |
| 여러 화면 동일 입력 | 하나의 입력 로그를 모든 레인이 공유 | V7 회귀 PASS |
| 일정 / 불규칙 간격 | 기존 조건 + **paced-30**(평균 33.3 ms 동일, 프레임 번갈아 ±50%) | FX-1 F1 **PASS**: 평균 33.33 vs 33.26 ms(차 0.2%), 간격 SD 0.06 vs 16.6 ms |
| 입력 응답 지연 | 설정 지연(예시) + 측정(미검증 표시 유지, EVP-1 V6 FAIL) | — |
| 초기화·동일 입력 Replay | 초기화, “같은 입력 다시 재생” | E2E |
| 순차 체험 / 나란히 | **하나씩 보기**: A에서 기록한 입력을 B·C에 그대로 적용 | FX-1 F4 **PASS** (지문 동일) |
| 다중 화면 자체 부하 | 갱신당 그리기 시간 p50/p95 측정·표시, 50% 초과 시 경고·하나씩 보기 권장 | FX-1 F2 판정 실행 **러너 오류로 미판정**. 이후 회귀 실행(판정 아님): 3화면 p95 0.2 ms(화면 간격 1.2%) vs 1화면 0.1–0.2 ms, 표시 간격 오차 ≤ 1.1%. 브라우저 `performance.now()` 해상도(0.1 ms) 한계에 걸린 값 |
| 브라우저 한계 처리 | 경고 경로가 **실제로 실행되는** 조건 포함 | FX-1 F3 **PASS**: 메인 스레드 부하에서 느린 갱신 48% → 경고 표시, 부하 없을 때 0% → 경고 없음. (참고: CDP 8배 스로틀은 여전히 느린 갱신 0%로, EVP-1 V9는 공허한 통과로 그대로 둔다) |
| 표현 불가 조건 | 주사율 초과 조건 “볼 수 없음” | E2E |
| 입력→광자 구분 | “브라우저 입력→화면 갱신”(측정·미검증)과 “실제 입력→빛”(장비 없음, Unknown)을 Studio·Compare에서 분리 | FX-1 F5 **PASS** |
| 예측 금지 | 조건은 모두 Illustrative, 특정 게임·GPU·구매 PC 예측 없음 | 문구·테스트 |

FX-1 실행 공개: 러너 첫 호출은 러너 버그(상태 덮어쓰기)로 결과 없이 중단됐다([`fx1-runner-crash-1.log`](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/v3/results/fx1-runner-crash-1.log)). 수정 후 호출이 판정 실행 run 1이며([`fx1-browser-run1.json`](../../v3/results/fx1-browser-run1.json)), 그 안에서 F2만 단일 화면 설정 오류로 평가되지 못했다. 판정 전 개발 중에 같은 기능을 E2E 회귀로 돌려 본 적이 있다.

## 5. 사양팩 생성 및 추천 조건

- 6가지 속성 구분: 물리 사양 / 추상 파라미터 / 작업별 실측 / 검증된 모델 / 사용자 목표 / 근거 적용 범위 ([SPEC_PACK_SCHEMA §6](SPEC_PACK_SCHEMA.md)).
- **시뮬레이션별 구성**: 그 작업의 근거가 있는 팩만 비교 대상. 추천 순서 = 실측 → 검증된 모델 → 예시, 미확인은 추천하지 않고 이유와 함께 “근거가 없어 뺀 구성”에 표시.
- **관측된 장점**: 실측이고 측정 범위가 겹치지 않을 때만. 예: Wide — 동시 작업 ‘많음’ 렌더에서 Balanced보다 빠름(1.135 vs 1.587 s, 서로 다른 기준 기기 주의 표시). 동시 작업 없음(0.790 vs 0.824 s)은 범위가 겹쳐 “확인된 차이 없음”.
- **코어 수로 순위를 정하지 않음**: 처리량 표가 없는 팩은 렌더 작업에서 Unknown(테스트). R1·R2는 장치 기반 참조 프로파일이며 우열이 작업·조건마다 다르다.
- **Essential·Performance**: 예시(Illustrative). 관측된 장점 없음, 구매 사양으로 추천하지 않음.
- **Efficiency**(R1 효율 코어 제한): DEV-1 D4로 제한 효과가 간접 확인될 때만 로드(`requiresEvidence`). 현재 판정이 없어 **제외** 상태(사양팩 화면에 이유와 함께 표시).
- **추천 차단**: `recommendationGate`는 항상 `requirement-only` / `purchaseRecommendation: null`.

## 6. Studio 비교 기능

시뮬레이션 탭 · 근거 우선 추천 팩 · 2–3개 동기화 비교(같은 시작 신호, 작업 지문 동일 불변식) · 하나씩 집중 · 같은 조건을 모든 레인에 적용 · 실행/일시정지·계속/초기화/재생 속도(공유 시계) · 이 기기 실제 실행 1회·3회 반복 · 레인별 사양 바꾸기 → **변경 전후 패널**: `judgeChange`가 다른 시뮬레이션·작업·엔진 버전은 “비교할 수 없음”, 한쪽 미확인은 “판단 불가”, 예시 포함은 “예시 값 차이 — 실제 성능 변화가 아님”, 다른 기기·세션·등급은 “주의 사항 있음”, 같은 기기·세션 실측은 “비교 가능”으로 판정 · 측정 근거와 지원 범위(출처 경로·SHA256·적용 범위·미지원 목록) · 무대가 가장 큰 요소(팩 선택은 레인 머리글의 작은 선택 상자).

스크린샷: [`studio-render.png`](../../v3/results/screenshots/studio-render.png), [`studio-frame.png`](../../v3/results/screenshots/studio-frame.png), [`studio-frame-sequential.png`](../../v3/results/screenshots/studio-frame-sequential.png), [`studio-dark.png`](../../v3/results/screenshots/studio-dark.png), [`studio-mobile.png`](../../v3/results/screenshots/studio-mobile.png).

## 7. Compare 및 My Specs

- Compare는 시뮬레이션마다 의미 있는 지표만: 렌더(완료 시간·근거·가장 빠른 팩 대비·측정 범위·모델 상태·출처·다른 세션) / 빌드(빌드 시간·범위·CV·단계별 시간·이 기기 실행) / 프레임(목표·예상·측정 표시 간격, 간격 편차, 반복 표시, 브라우저 입력→화면 갱신, 실제 입력→빛 Unknown, 표현 가능).
- “어디부터 충분했나”를 사용자가 직접 선택(슬라이더 / 조건 선택) → 요구조건 + 팩별 충족·미충족·판단 불가 + **실측으로 확인된 것**(실측 판정만).
- My Specs = **개인 성능 목표 명세서**: ① 선택한 기준과 작업별 목표(“내가 정한 목표”) ② 확인된 자원 요구조건(실측만) ③ 추가 여유(목표 대비 가장 빠른 실측 구성, 반복 중 최대값 기준) ④ 실측·모델 근거 ID ⑤ 판단할 수 없는 항목(GPU, 메모리 용량, 저장장치, 특정 CPU 모델, 가격). “구매 권장 사양 아님” 고정. 저장 시점 엔진 버전이 다르면 재확인 경고. JSON 내보내기·인쇄. [`my-specs.png`](../../v3/results/screenshots/my-specs.png)

## 8. 사용자 전체 흐름 스크린샷 (실제 Chromium, `v3/results/screenshots/`)

`starter.png` → `studio-render.png` → `compare-render.png` → `studio-frame.png` / `studio-frame-sequential.png` → `compare-frame.png` → `my-specs.png` · `packs.png` · `study.png` · `starter-dark.png` · `studio-dark.png` · `starter-mobile.png` · `studio-mobile.png`. 실행 영상은 만들지 않았다. Phase 1의 같은 이름 스크린샷 중 다시 만들지 않은 2개는 `screenshots/phase1-stale/`로 옮겼다.

## 9. 데이터 출처 및 검증 범위

| 데이터 | 등급 | 범위 |
|---|---|---|
| R1·R2 렌더 완료 시간 (v2, xplat) | Measured | 각 기기, 자체 커널 |
| R1 EVP-1 타일 기록 | Measured (반복성 실패 표시) | 외부 부하 아래 |
| R1 EVP-2 a2·a3 | 비적합 — 값으로 쓰지 않음 | 탐색 |
| R1 tsc 빌드 (DEV-1) | 비적합 시도만 있음 → 값으로 쓰지 않음 (탐색 요약만) | R1, 이 프로젝트, tsc 5.9.3 |
| 이 기기 실제 실행 (브라우저 렌더 / 로컬 서버 tsc) | Measured, n=1–3 | 이 기기, 통제 없음, 기록과 합치지 않음 |
| 프레임 조건 | Illustrative | — |
| 표시 간격·그리기 부하 | Measured (이 브라우저) | 헤드리스 Chromium 타이밍 경로만 |
| 실제 입력→빛, GPU, 저장장치 | Unknown | 장비·측정 없음 |
| R1/R2 Model B | Unknown | EVP-1 V1 FAIL / G5 FAIL |
| 사용자 가치 | 미검증 | 리허설은 근거 아님 |

모든 값은 Evidence Registry(63+ 레코드, 원본 SHA256 재생성 가능)로 추적된다.

## 10. EVP-2 결과 또는 미실행 사유

| 시도 | 시각 (KST) | 결과 |
|---|---|---|
| a1 | 01:14 | non-conforming 0/40 (Phase 1) |
| a2 | 01:40 | non-conforming 33/40 (Phase 1) |
| a3 | 02:04 | non-conforming 11/40 — 3회 연속 외부 CPU ≤ 100% 확인 후 시작, C-p8-b0 rep 3 직전 외부 360%로 등록된 중단 |
| a4 | 02:22 / 02:31~ | 대기만 (측정 시작 안 함). 첫 대기는 제 테스트 실행과 겹치지 않게 제가 중지, 이후 재시도 스크립트로 계속 대기 |

**판정 없음.** EVP-1 실패 조치는 그대로: R1 모델 출력 Unknown, 기본 실측은 v2 확증 측정.

측정 환경 정상화: AC 전원·저전력 모드 꺼짐은 매번 충족. 백그라운드 CPU는 [`measurement-environment-log.jsonl`](../../v3/results/measurement-environment-log.jsonl)에 기록(프로세스 이름·CPU만). 관측된 외부 부하는 다른 프로젝트의 Python 테스트 프로세스(400–700%, 반복 실행)와 데스크톱 앱들(합계 100–200%)이다. 이것을 EVP-1 실패 원인으로 **확정하지 않고** 환경 변수로 기록한다. 다른 프로젝트의 프로세스는 중지하지 않았고, 측정 기준과 안전 정지 조건은 바꾸지 않았다. 측정하지 못한 동안 R1 모델은 Unknown을 유지한다.

## 11. 전체 테스트 결과

| 묶음 | 명령 | 결과 |
|---|---|---|
| 3.0 단위 (기존 49 + 신규: 개발 엔진·재생 충실도·실제 tsc 실행·인사이트·추천 차단·변경 판정·프레임 pacing·검증 상태) | `node --test v3/tests/` | **70/70 PASS** |
| 3.0 브라우저 E2E (Starter·Studio·Compare·My Specs·사양팩·Study·실제 실행·V5/V7/V9 회귀·경고 경로·하나씩 보기·axe-core 9개 화면·키보드·모션 감소·다크·390 px 11개 화면) | `node v3/tests/e2e/starter.e2e.mjs` | **23/23 PASS** |
| FX-1 판정 | `node v3/validation/run-fx1.mjs` (run 1) | F1·F3·F4·F5 PASS, F2 미판정 |
| 3.0 lint | `npx eslint v3` | PASS |
| 기존 제품 | `npm test` | **99/99 PASS** |
| 2.0 엔진 | `node --test lab/v2/tests/` | **14/14 PASS** |
| xplat | `node --test lab/v2/xplat/tests/` | 19/21 — 키트 스모크 2개가 키트 자체 안전 조건(배경 CPU 50% 초과 → 중단)으로 실패. 같은 외부 부하 원인, 코드 변경 없음. 조용할 때 재실행 필요 (Phase 1에서는 AC 전원에서 21/21) |
| lint · 타입 검사 · 계약 | `npm run lint`, `npm run typecheck`, `npm run contracts` | PASS |
| rc.3 검증 (읽기 전용) | `npm run release:verify` | 통과, 상태 `Blocked` (변경 없음) |

실행하지 않은 테스트(PASS로 보고하지 않음): `test:api`, `test:e2e`/`test:secure`(기존 앱, DB·API·OIDC 필요, 3.0이 변경하지 않음), `release:gate`·`local-release-checks`·`wireframe-smoke`(보존 증거 덮어쓰기), 실제 디스플레이·다른 브라우저·실제 모바일·스크린리더, 사용자 가치 실험. Prettier는 Phase 1부터 v3 범위 밖이며 봉인된 fixture를 바꾸지 않기 위해 적용하지 않았다.

## 12. 사용자 가치 검증 환경

`#/study`: 조건 A(수치 표만) / B(프레임·빌드 체험 후 같은 표). 과제 정답은 실행 시점에 엔진이 계산(렌더 배수, 빌드 배수, 목표 충족 최소 구성, 근거 등급 식별, 한계 이해 다중 선택). 기록: 이해도, 충분한 기준 발견, 확신도 1–7, 과도한 사양 선택, 단계별·총 시간, 한계 이해. 실제 참가자 세션 버튼은 **비활성**(승인 전). 리허설 2회(A·B)가 E2E에서 끝까지 동작함을 확인했다 — 이는 사용자 가치 근거가 아니다. 이름·연락처·자유 서술 수집 없음. 초안 [`UV-1.protocol.draft.json`](../../v3/validation/UV-1.protocol.draft.json).

## 13. 실행 방법

```sh
node v3/server.mjs                         # http://127.0.0.1:4317/  (Starter)
node --test v3/tests/                      # 단위
node v3/tests/e2e/starter.e2e.mjs          # 브라우저 E2E (스크린샷 갱신)
node v3/measure/env-check.mjs              # 측정 환경 기록만
sh v3/measure/wait-and-record-dev.sh N     # DEV-1 시도 N
node v3/validation/evaluate-dev.mjs && node v3/tools/build-evidence.mjs
sh v3/measure/wait-and-record.sh N         # EVP-2 시도 N
```

자세한 내용: [v3/README](../../v3/README.md).

## 14. 남은 기술적·제품적 문제

1. **측정 환경**: 같은 기기에서 다른 프로젝트의 무거운 테스트가 반복 실행되어 등록 조건(외부 CPU ≤ 100%)을 채우는 시간이 짧다. EVP-2·DEV-1 판정에 필요한 2–3분 연속 구간 확보가 소유자 일정에 달려 있다.
2. **FX-1 F2 미판정**: 새 프로토콜(FX-2)로 등록해 판정해야 한다. 그리기 비용은 브라우저 타이머 해상도(0.1 ms)에 걸려 있어 더 무거운 장면이나 다른 측정법이 필요할 수 있다.
3. **실제 디스플레이·입력→빛**: 여전히 미검증(EVP-1 V6 FAIL 유지, 장비 없음).
4. **다른 기기의 개발 작업 기록 없음**: Wide 등은 Unknown. R2 측정에는 사용자 장비가 필요하다.
5. **실행 프로파일의 의미**: Efficiency는 QoS clamp로 만든 조건이며, 실제 효율 코어 4개 PC와 같다는 검증이 없다. 또한 탐색 데이터에서 clamp + 동시 작업 4가 clamp 단독보다 빨랐다(원인 미확인, 시스템 클럭 정책 추정) — 해석 없이 기록만 한다.
6. **실제 실행 API는 로컬 전용**: 공개 호스팅에서는 비활성. 브라우저 내 tsc 실행은 미구현.
7. **사용자 가치 미검증**, 시각 디자인은 실제 사용자 테스트 전.
8. 제품 편입 전(`v3/`), 3D 조립·가격·카탈로그 없음(범위 밖).

## 15. 다음 단계 진행 가능 여부

| 다음 단계 | 판단 |
|---|---|
| 제품 흐름 고도화(실제 서비스 수준 UI, 사용자 테스트 준비) | **진행 가능** — 흐름·근거 표시·추천 차단이 테스트로 고정됨 |
| 개발 시뮬레이션 공개(available) | **조건부** — DEV-1 적합 시도 1회 필요 (조용한 2–3분). 재시도 스크립트가 3시간 동안 자동 시도 중 |
| R1 모델 복원·EVP-2 | **보류** — 적합 시도 필요 |
| FX-1 F2 | FX-2로 새로 등록 후 판정 |
| 사용자 가치 실험(UV-1) | **소유자 승인 필요** (모집·동의·보상·데이터 보관) |
| 구매 사양 추천 | **불가** — 전이 검증(G5) 근거 없음, 현재 설계상 차단 |
| 제품 편입·릴리스 후보·공개 배포 | 범위 밖, 별도 결정 |

필요한 결정: (1) 측정용 조용한 시간대 확보(다른 프로젝트 테스트와 겹치지 않게), (2) UV-1 승인 여부, (3) Blender 설치·측정 승인 여부, (4) R2 장비 접근.
