# Simbly Service Roadmap

2026-12-01 KST · Product: Simbly · *Find your performance.*

Engine Phase와 Service Phase를 구분한다. 최신 Master Development 요청에 따라 기존의 Service Phase 2 개발 보류를 해제하고, 아래 단계 정의로 로컬 기능 개발을 진행했다. 과거 연구 판정이나 출시 승인을 바꾸는 결정은 아니다.

| 단계 | 현재 상태 | 다음 완료 조건 |
|---|---|---|
| Engine Phase 0–5 | 보존 | G5 FAIL, 미판정·추가 측정·출시 차단은 기존 연구 계획을 따름 |
| Service Phase 1 · Performance Experience | 시연용 MVP 유지·개선 | 입문자의 개념 이해를 실제 관찰로 확인 |
| Service Phase 2 · Configuration Experience | 기본 로컬 기능 구현·검수 | MacBook 동일 작업 비교·공식 옵션·용량 조건 이해를 사용자에게 검증 |
| Service Phase 3 · Personal Specification | 기본 로컬 기능 구현·검수 | 목적·체감 기준·여유 목표·구성 기록과 복원이 사용자 선택을 돕는지 검증 |
| Service Phase 4 · Custom PC | 계획 | 공식 데이터·검증 범위를 갖춘 뒤 별도 결정 |
| Service Phase 5 · 3D Assembly | 계획 | 기존 자산 보존, 신규 개발 없음 |
| Product Integration | 격리된 계약·이전 준비 | Next/Spring 전용 계약·실제 데이터 이전·새 릴리스 절차는 별도 |

## 다음 우선순위

1. 실제 사용자에게 처음 체험 → 용량 비교 → 기록 다시 열기를 관찰한다. 모집·세션은 승인된 프로토콜 뒤에 진행한다.
2. VoiceOver, 실제 모션 줄이기, 다른 브라우저·고주사율에서 확인한다.
3. 검증된 기기·작업별 근거가 생긴 범위만 성능 프로필에 연결한다. 공식 옵션만으로 CPU·GPU·SSD 속도를 추정하지 않는다.
4. 저장 계약과 서버 경계를 검토한 뒤 Next/Spring 포팅과 guest → 계정 이전을 진행한다. 기존 PC 리비전·릴리스 후보를 덮어쓰지 않는다.

구체적 구현은 [Configuration Experience](CONFIGURATION_EXPERIENCE.md), [Personal Specification](PERSONAL_SPECIFICATION.md), 현재 범위는 [Product Status](PRODUCT_STATUS.md), 검수와 보존 결과는 [Master Development Report](MASTER_DEVELOPMENT_REPORT.md)를 따른다.
