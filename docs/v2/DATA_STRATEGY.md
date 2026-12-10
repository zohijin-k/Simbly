# Simbly 2.0 · Data Strategy

2026-11-29 KST. 기존 데이터 사용권·공개 카탈로그 문제는 **해결되지 않았다.** DATA-01/02/03, REL-03은 [Release Blocker Register](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/docs/release/RELEASE_BLOCKERS.md) 그대로다.

## 1. 데이터 유형

| 유형 | 정의 | 현재 보유 | 사용 가능 범위 | 화면 표시 |
|---|---|---|---|---|
| **Self-authored Synthetic** | 프로젝트가 직접 만든 가상 값 | fixture 19 SKU, synthetic 9종, 2.0 가상 CPU A–D와 가상 가격 | 알고리즘 검증, UI 동작, 개념 테스트 | “가상 데이터” 배지. 실제 제품·가격처럼 보이는 이름 금지 |
| **Directly Measured** | 프로젝트가 통제된 프로토콜로 직접 측정 | Apple M2 1대 × 프로토콜 2종 × 140회 (`lab/v2/results/measurements-*`) | 그 기기·그 커널의 모델 보정과 검증 | “실측 보정 · 1대”. 기기·조건·오차 함께 표시 |
| **Approved External** | 권리 근거가 확인된 외부 자료 | Blender Open Data 보존 아카이브(CC0 근거, [감사](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/docs/release/DATA_LICENSE_AUDIT.md)) | 내부 분석. 공개 후보에는 측정값을 포함하지 않는 기존 결정 유지 | 출처·버전·조건 |
| **Restricted Internal** | 개발용이며 공개권 미확인 | RealUnverified 97부품(TechFuelHQ/제조사 기반), raw HTML, 기존 CPU 프로파일-카탈로그 매핑 | 내부 개발만 | 공개 화면에 사용 금지 |
| **User-provided** | 사용자가 입력 | 가격, 보유 부품, (향후) 자기 PC 측정 | 그 사용자의 실험 | “사용자 입력” |

## 2. 시뮬레이션에 필요한 데이터와 확보 가능성

| 필요한 데이터 | 용도 | 확보 경로 | 확보 가능성 평가 |
|---|---|---|---|
| CPU 코어 구성 (P/E 수) | 하드웨어 모델 | 제조사 공개 사양 (사실 정보) | 높음. 단 출처 사용권 검토 절차는 DATA-01과 동일하게 필요 |
| 코어 등급별 상대 속도, 다중 코어 속도 저하 | 경합 모델 | **직접 측정만 확인됨** | 낮음–중간. 기기당 측정 필요, 기기 확보 비용 |
| 메모리 대역폭 상한 | 경합 모델 | 직접 측정 | 낮음–중간. 메모리 구성(채널·속도)별로 달라짐 |
| 프로그램별 자원 수요 | Workload 모델 | 프로그램을 실제로 실행해 측정 | **미확인.** 프로그램·버전·입력 파일마다 다름 |
| 실제 부품 가격 | 견적 | 사용자 입력만 (기존 결정 유지) | 실시간 가격은 계약 필요 |
| 공개 벤치마크 | 계열 내 단일 처리량 전이 | Blender Open Data | 단일 처리량에 한정. 경합 파라미터 없음 |

**핵심 판단:** 경합 모델에 필요한 하드웨어 파라미터는 공개 데이터에 없고, 직접 측정 외 확보 경로가 확인되지 않았다.
측정 대상 기기를 늘리는 것이 2.0 성립의 선행 조건이다.

## 3. 사용자 측정 기여 (검토안, 미구현)

사용자가 자기 PC에서 동일 프로토콜을 실행해 결과를 제출하는 방식은 기기 수 문제를 줄일 수 있다. 다만:

- 프로토콜 파일·하네스 버전·원본 SHA를 함께 받아야 한다.
- 개인정보: 기기 모델·OS 외 식별 정보 수집 금지. LEGAL-01(운영자·보관·삭제 정책) 해결 전에는 수집하지 않는다.
- 제출 데이터는 User-provided로 분리하고, 독립 재현 전 Measured로 승격하지 않는다 (기존 Blender 커뮤니티 제출과 같은 원칙).

## 4. 무결성 규칙 (기존 파이프라인 재사용)

1. 측정 원본은 수정하지 않는다. 새 측정은 새 파일 + SHA.
2. 보정은 프로토콜에 등록된 훈련 시나리오에서만 한다. 검증 데이터로 파라미터를 맞추지 않는다.
3. 프로필은 생성 스크립트로만 만든다 (`lab/v2/analysis/export-profiles.mjs` → `profiles.mjs`, 수동 편집 금지).
4. 가상 프로필은 측정 프로필에서 파생됐더라도 Synthetic이다.
5. 가상 자원 단위(CU)를 실제 프로그램 시간·FPS·전력으로 변환하지 않는다.

## 5. 결정

- 초기 알고리즘 검증에는 Self-authored Synthetic + Directly Measured(1대)를 사용했다.
- 실제 구매 지원 기능은 Approved External 또는 다기기 Directly Measured 근거가 확보될 때까지 **구현하지 않는다.**
- 데이터 확보 가능성이 입증되기 전 대규모 제품 구현을 진행하지 않는다 → [DEVELOPMENT_ROADMAP](DEVELOPMENT_ROADMAP.md).
