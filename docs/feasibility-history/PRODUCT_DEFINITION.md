# Simbly 2.0 · Product Definition

2026-11-29 KST · 상태: **제품 방향 정의 완료 / 본격 개발은 Feasibility Gate 결과에 따름** ([FEASIBILITY_REPORT](FEASIBILITY_REPORT.md)).
기존 0.2.0-rc.3과 출시 차단 항목은 그대로 유지한다.

## 1. 정체성

| 항목 | 정의 |
|---|---|
| Name | **Simbly** — Simulation + Assembly |
| Category | Interactive DIY PC Simulator |
| Slogan | **Test-drive your PC.** |
| Primary target | 완제품이 아닌 부품을 직접 사서 첫 컴퓨터를 구성하려는 입문자 |
| Keypoint | 컴퓨터도 구매하기 전에 시승할 수 있다 |
| Kick | 내가 쓸 컴퓨터를 가상으로 작동시키고, 부품을 바꿨을 때의 차이를 직접 본다 |

- **WHY** — 조립 PC 구매자는 선택한 컴퓨터를 사기 전에 경험할 수 없다.
- **HOW** — 개인의 사용 환경과 하드웨어 구성을 가상으로 모델링하고, 반복 가능한 실험 환경을 제공한다.
- **WHAT** — 사용자가 구성한 가상 컴퓨터를 작동시키고, 부품과 작업 조건을 바꾸며 결과를 시각적으로 비교하는 PC 시뮬레이터.

## 2. 제품이 아닌 것

| 아닌 것 | 이유 |
|---|---|
| 견적 추천 서비스 | 견적은 Final Build의 출력일 뿐, 가치의 중심이 아니다 |
| FPS 계산기 | 게임·GPU 실측 근거가 없다. 가상 자원 단위를 FPS로 바꾸지 않는다 |
| 3D 모델 뷰어 | 3D는 같은 시뮬레이션 상태의 다른 표현이며 핵심 흐름에서 분리 |
| LLM 추천 서비스 | 결과는 결정론적 엔진과 측정 근거에서 나온다. LLM은 사용할 경우 설명 보조로 제한 |
| 가짜 시뮬레이션 | 화면의 모든 움직임은 엔진 trace에서 재구성한다. 계산 없는 연출 금지 |

## 3. 개발 원칙과 검증 가능한 정의

| 원칙 | 이 제품에서의 구체적 의미 | 검증 방법 |
|---|---|---|
| Simulation First | 핵심 화면은 Simulate. 다른 화면은 시뮬레이션 입력·비교·출력 | IA에서 Simulate가 흐름 중심 ([INFORMATION_ARCHITECTURE](INFORMATION_ARCHITECTURE.md)) |
| Beginner First | 입력은 사용 목적·프로그램·동시 작업·예산. 코어/대역폭 용어는 결과 설명에서 처음 등장 | 비개발자 과제 테스트 (미실행, 로드맵) |
| Evidence-based Modeling | 모든 하드웨어 파라미터에 Measured / Approved External / Synthetic / User-provided 표시 | 프로필 schema 필수 필드 |
| Interactive Experience | Play/Pause/Reset/Seek, 부품·작업 교체 즉시 재계산 | 와이어프레임 동작 |
| Explainable Results | 각 시점의 속도 저하 원인을 모델 상태(시분할, E코어, DVFS, 대역폭)로 설명 | `explain()` 출력 |
| Deterministic Experiment | 같은 입력 → 같은 trace 지문 | 엔진 단위 테스트 |
| Data Integrity | 측정 원본 SHA·프로토콜 SHA·사전 등록 분할, 기존 사용권 차단 유지 | `lab/v2/results/*.json` |

## 4. 핵심 사용자 흐름

My Environment → Build → Simulate → Experiment → Compare → Final Build
([USER_FLOW](USER_FLOW.md), [SCREEN_SPECIFICATION](SCREEN_SPECIFICATION.md)).

## 5. 정직한 범위 선언 (2026-11-29)

| 범위 | 상태 |
|---|---|
| 동시 CPU 작업 간 코어 경쟁, P/E 코어, 다중 코어 클럭 하락, 메모리 대역폭 경쟁 | 개발 Mac 1대·자체 커널에서 모델 검증 ([결과](FEASIBILITY_REPORT.md)) |
| 다른 CPU로의 일반화 | **미검증** — 측정 기기 1대 |
| 실제 프로그램(Blender, 게임, 브라우저, 영상 편집) | **미지원** — 프로그램 → 자원 수요 매핑 근거 없음 |
| GPU, 메모리 용량/스왑, 저장장치, 발열 스로틀링, 전력 | **미지원** |
| 실제 부품 카탈로그와 가격 | **Blocked** (DATA-01/02/03 유지) |

## 6. 성공 기준 (제품 수준)

1. 입문자가 하드웨어 용어 없이 자기 작업 환경을 입력할 수 있다.
2. 부품 하나를 바꿨을 때 “어떤 작업이, 언제, 왜 느려지거나 빨라지는지”를 화면에서 설명할 수 있다.
3. 화면의 수치는 측정과 비교해 오차가 공개된 모델에서만 나온다.
4. 구매 판단에 쓰일 수 있다고 표시하려면 **대상 하드웨어 계열에서 검증된 정확도**가 있어야 한다 (현재 미충족).
