# Simbly 2.0 · Information Architecture

2026-11-29 KST. 기존 IA([docs/product/INFORMATION_ARCHITECTURE.md](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/docs/product/INFORMATION_ARCHITECTURE.md))는 견적 Studio 중심이며 이력으로 보존한다.

## 1. 최상위 구조

```
Simbly
├─ Landing ─ "Test-drive your PC" · 지원 범위 · 근거 수준 안내
├─ Project (사용자의 PC 계획 1개)
│  ├─ 1 My Environment   목적 · 프로그램 · 동시 작업 · 사용 패턴 · 예산 · 보유 부품
│  ├─ 2 Build            가상 구성 · 부품 교체 · 가격 · 호환성 · 부품 역할
│  ├─ 3 Simulate ★       2D Virtual PC · 재생 제어 · 대기열 · 자원 상태 · 타임라인 · 설명 · 근거
│  ├─ 4 Experiment       기준 보존 · 실험 분기 · 부품/작업/자원 조건 변경
│  ├─ 5 Compare          같은 작업 조건 · 비용 · 결과 · 제약 · 호환성 차이
│  └─ 6 Final Build      부품 목록 · 견적 · 선택 근거 · 확인/미확인 · 구매 체크리스트
├─ My Projects  저장된 계획 목록 (기존 My Builds 확장)
├─ Learn        코어·대역폭·대기열을 시뮬레이션 예시로 설명 (기존 Guide 대체)
└─ Account      기존 OIDC · 공유
```

★ Simulate가 대표 화면이다. 다른 단계는 Simulate의 입력(1·2), 변형(4), 해석(5·6)이다.

## 2. 객체 모델

| 객체 | 정의 | 기존 대응 | 불변성 |
|---|---|---|---|
| Project | 한 사람의 PC 계획 | Build | 가변 (이름 등) |
| Environment | 사용 목적·프로그램·동시 작업·패턴·예산 | 없음 (신규) | Revision에 snapshot |
| Hardware Profile | 시뮬레이션용 하드웨어 파라미터 + 근거 등급 | Component의 일부 | 버전 고정, 수정 시 새 버전 |
| Configuration | 선택된 부품 + 대응 Hardware Profile | Revision의 installations | Revision에 snapshot |
| Scenario | Environment × Hardware에서 생성된 작업 정의 | 없음 | 파생값 (지문만 저장) |
| Simulation Run | engine 버전 + 입력 지문 + trace 지문 + 요약 | 없음 | 불변 |
| Experiment | 기준 Revision에서 분기한 변경 묶음 | Branch | Branch 규칙 그대로 (base 불변) |
| Comparison | 같은 Scenario 조건의 두 Run | Revision diff + comparePerformance | 계산값 |

## 3. 내비게이션 규칙

- 단계는 순서가 있지만 잠기지 않는다. 입력이 부족한 단계는 이유와 이동 버튼을 보여준다.
- Simulate·Compare 상단에는 항상 “실행 대상”과 근거 배지가 있다.
- 지원하지 않는 프로그램은 숨기지 않고 비활성 + 이유로 보여준다 (사용자가 범위를 알게 한다).
- 전문 용어는 결과 설명에서 처음 등장하고, Learn으로 연결된다.

## 4. 기존 화면 매핑

| 기존 | 2.0 |
|---|---|
| Home | Landing (메시지 교체) |
| Studio · Builder/Inspector | Build |
| Studio · Simulation (`PerformancePanel`) | Simulate의 “실측 근거” 보조 카드 |
| Studio · What-if | Experiment + Compare |
| Studio · Optimize | Build의 고급 옵션 (Deprioritize) |
| Studio · Assembly | 3D 보기 (핵심 흐름 밖, 보존) |
| Explore | Build의 부품 교체 패널 |
| My Builds | My Projects |
| Guide | Learn |
| Account / Shared | 유지 |
