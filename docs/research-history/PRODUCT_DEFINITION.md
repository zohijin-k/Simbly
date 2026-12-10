# Simbly 3.0 · Product Definition

2026-11-30 KST · 상태: **개발 시작 (0.3.0-dev.1 프로토타입)** · 공개 출시 승인 아님.
기존 0.2.0-rc.3과 그 출시 차단 항목, Simbly 2.0 Feasibility Gate(NOT PASSED) 기록은 그대로 유지한다.

## 1. 정체성

| 항목 | 정의 |
|---|---|
| Product | **Simbly** — Simulation + Assembly |
| Category | Interactive PC Performance Simulator |
| Slogan | **Find your performance.** |
| Target | 컴퓨터 전문 지식이 부족하지만 자신에게 맞는 PC를 직접 선택하고 싶은 사용자 |
| Killer feature | Interactive Performance Comparison — 같은 프로그램·같은 입력·같은 조건을 여러 사양에서 동시에 실행해 차이를 직접 경험 |

- **WHY** — 컴퓨터를 잘 모르는 사람도 자신에게 필요한 성능을 이해하고 합리적으로 고를 수 있어야 한다. 기존 구성·추천 서비스는 부품명·사양·벤치마크를 이해한다는 전제를 두는 경우가 있다.
- **HOW** — 사용하려는 작업을 고르고, 서로 다른 사양팩에서의 차이를 인터랙티브 시뮬레이션으로 먼저 체험한 뒤, 수치와 근거를 비교하고 스스로 만족 기준을 정한다.
- **WHAT** — 구매 전 PC 성능 체험, 비교 및 개인 맞춤형 사양 설계 서비스.

## 2. 2.0 대비 변경

| 항목 | Simbly 2.0 (2026-11-29) | Simbly 3.0 |
|---|---|---|
| 슬로건 | Test-drive your PC | Find your performance |
| 중심 질문 | 내가 살 PC를 시간 순으로 가상 실행 | 나에게 **충분한** 성능이 어느 정도인지 체험으로 발견 |
| 하드웨어 표현 | 부품 선택 (실제 부품 카탈로그 전제) | **브랜드 독립 가상 사양팩** (제품명 없음) |
| 첫 화면 | My Environment 입력 | **작동하는 프리뷰** (입력 없이 바로 조작) |
| 결과 | 부품 교체 효과 | 동기화 비교 → 만족 기준 → 성능 요구조건 (My Specs) |
| 근거 등급 | Measured / Approved External / Synthetic / User-provided | **Measured / Modeled / Illustrative / Unknown** (수치마다) |
| 구매 판단 주장 | G5–G7 통과 전 금지 | 동일하게 금지. 사양팩은 구매 권장 사양으로 검증되지 않음 |

## 3. 원칙과 검증 방법

| 원칙 | 구체적 의미 | 검증 |
|---|---|---|
| 체험 먼저 | Starter 첫 화면에서 조작 가능한 비교가 실행된다. 가입·부품명 입력 없음 | E2E `Starter: live preview…` |
| 지원하지 않는 것은 작동하는 척하지 않는다 | 미지원 유형은 “지원 예정”, 비활성 | 단위 테스트 `unsupported scenarios`, E2E |
| 수치마다 근거 | 모든 값은 Evidence Registry 레코드로 추적. 근거 없는 값은 Unknown(null) | `evidence.test.mjs` |
| 실패한 모델은 근거가 아니다 | 사전 등록 검증 실패 모델(R2/G5, R1/EVP-1 V1)의 출력은 Unknown | `evidence.test.mjs` |
| 같은 조건 비교 | 모든 레인은 같은 작업 정의 fingerprint와 같은 입력 로그를 사용 | `engine.test.mjs`, V7 |
| 결정론 | 같은 입력·시나리오·모델·seed → 같은 논리적 결과 | V8 |
| 표현 한계 공개 | 디스플레이 주사율 초과 프레임, 모니터 지연, 검증 실패 지표를 화면에 표시 | V5, V6 조치 |

## 4. 핵심 흐름과 메뉴

Starter → Simulation Selection → Spec Packs → Studio → Compare → My Specs ([STARTER_UX](STARTER_UX.md)).
메뉴: Starter · Simulations · Studio · Compare · My Specs.

## 5. 범위

| 포함 (이번 단계) | 제외 |
|---|---|
| 프레임 체험 (예시 조건, 브라우저 표시 실측) | 제조사별 제품 추천, 실시간 가격, 쇼핑몰 순위·구매 중개 |
| 타일 렌더 작업 (기준 기기 실측·재생·모델·이 기기 실제 실행) | 실제 제품 전체 카탈로그, 범용 하드웨어 성능 예측 |
| 4개 가상 사양팩, 근거 등급, 출처 추적 | 검증되지 않은 게임 FPS 예측 |
| Specification Solver (요구조건 + 예시 탐색) | 3D 조립 기능 추가 개발 (기존 자산은 보존) |
| My Specs (브라우저 로컬 저장, 계정 불필요) | LLM 챗봇 중심 인터페이스 |

## 6. 정직한 상태 (2026-11-30)

- 작동: Starter 프리뷰, 프레임 체험, 타일 렌더 작업, 동기화 비교, 근거 추적, 요구조건 저장.
- 검증: EVP-1 기준 V4·V5·V7·V8 PASS, V9 PASS(공허), **V1·V2·V3·V6 FAIL**. EVP-2는 적합 시도 없음 ([FEASIBILITY_REPORT](FEASIBILITY_REPORT.md)).
- 사용자 가치(이해도·결정 품질)는 **미검증**. 시장 차별성은 가설이다 ([COMPETITIVE_POSITIONING](COMPETITIVE_POSITIONING.md)).
