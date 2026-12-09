# Demo 1 Scope — Interactive Performance Experience

Service Phase 1 · 2026-11-30 · Simbly · *Find your performance.*

## 개발 단계 구분

| 구분 | 내용 |
|---|---|
| Engine Development Phase 0–5 | 성능 경험 엔진, 실측(v2·v3), 검증 프로토콜(EVP·DEV·FX·BLD), 근거 체계. 결과와 기록은 그대로 보존한다 |
| **Service Phase 1 (이번)** | 엔진 자산 위에서 만든 첫 시연용 서비스 MVP. 새 성능 예측 모델을 만들지 않는다 |

## 누구를 위한가

컴퓨터나 노트북을 처음 사는 사람이다. 첫 구매 시나리오는 MacBook 세부 사양(칩, 통합 메모리, SSD) 선택이다. 플랫폼은 데스크톱 웹이고, 반응형과 라이트·다크 모드를 지원한다. 목표 시연 시간은 3~5분이다.

## 판단 기준

컴퓨터 지식이 없는 사용자도 성능 차이를 **직접 조작해 보고** 이해할 수 있는가.

## 포함 범위

| 화면 | 주소 | 핵심 |
|---|---|---|
| Starter | `#/` | 네 가지 체험의 작동하는 프리뷰를 먼저 보여준다(설문·가입 없음). MacBook 가이드로 바로 간다 |
| Explore | `#/explore` | 사양표 용어 → 경험하는 차이 → 뜻하지 않는 것 → 라이브 프리뷰 |
| Studio | `#/studio/cpu·gpu·memory·storage` | 같은 작업을 2개 이상의 조건에서 동기화해 실행한다. 조건 변경, 실행, 초기화, 반복, 결과 수치, ‘충분’ 선택 |
| Compare | `#/compare/cpu·gpu·memory·storage` | Studio 설정을 엔진에서 다시 계산한 비교와 동기화 재실행, 체험 결과 요약, JSON 내보내기 |
| MacBook 구성 가이드 | `#/mac` | MacBook Air (13-inch, M5)의 칩, 메모리, SSD 옵션(공식 출처와 확인 날짜). 각 옵션을 관련 체험과 연결 |
| My Specs | `#/my-specs` | Demo 1 체험 요약을 위에, 기존 연구 성능 목표를 아래에 둔다 |

### 체험별 기본 조건 (모두 Illustrative)

| 체험 | 조건 | 엔진 |
|---|---|---|
| CPU | 가상 처리량 1.0x · 1.5x · 2.0x, 복잡도 단순·보통·정교 | v2 Discrete Event Engine `simbly-sim-0.1.0` (해시 고정) + v3 Task Completion |
| GPU | 30 · 45 · 60 fps × 추가 지연 0 · 60 · 150 ms × 간격 일정·불규칙 (각 축 독립) | v3 Frame Experience Engine `simbly-frame-0.2.0` |
| Memory | 16 · 24 · 32GB, 가상 프로그램 9종과 작업 데이터 4종(수요 수정 가능) | 서비스 엔진 (순수 계산) |
| Storage | 512GB · 1TB · 2TB(가이드에서 4TB 추가), 500 · 1,500 · 3,000 MB/s | 서비스 엔진 (순수 계산) |

## 지키는 규칙

- 가상 조건은 화면마다 **‘가상 조건’**으로 표시한다. 수치에는 근거 등급 태그(◇ 예시)를 붙인다.
- 가상 배율을 CPU 모델 성능으로, fps를 칩이나 게임 성능으로 표현하지 않는다.
- 실제 제품 사양(옵션)과 가상 성능을 자동으로 연결하지 않는다. 24GB를 골라도 아무것도 빨라지지 않는다.
- 메모리 초과 시 스왑과 지연은 예측하지 않는다(Unknown). 실제 메모리를 할당하지 않는다.
- 저장 용량은 전송 시간 계산의 입력이 아니다. 실제 파일을 만들거나 디스크를 쓰지 않는다.
- 용량 표기(10진)와 2진 표시, OS 예약 공간을 구분한다.
- 비교 수치는 저장된 값이 아니라 그 자리에서 엔진으로 계산한다.
- 실시간 가격, 구매 추천, 실제 구매용 사양 추천은 제공하지 않는다(차단 유지).
- 사용자 화면에 ‘시승하기’라는 표현을 쓰지 않는다.

## 제외 범위

실제 MacBook 성능 전체 예측, 실제 상품·가격 추천, 게임별 FPS 예측, Model C, Blender와 Windows 추가 실측, Next/Spring 제품 통합, 새 릴리스 후보, 회원가입과 인증, 3D 조립, 공개 배포.

## 보존 대상 (변경 없음)

rc.1–rc.3 아카이브와 소스 fingerprint, v2·v3 실측 원본, G5 FAIL, EVP·DEV·FX 검증 기록, BLD-1 미판정과 중단 기록, BLD-2 제안, Windows Workload Kit, 출시 차단 기록. `node --test v3/tests/`의 integrity·evidence 테스트로 확인한다.
