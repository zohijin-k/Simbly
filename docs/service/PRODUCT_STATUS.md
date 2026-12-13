# Simbly Product Status

2026-12-01 KST · 로컬 서비스 개발 상태. 엔진 검증 단계와 Service Phase를 구분한다.

| 영역 | 현재 상태 | 완료 범위 / 경계 |
|---|---|---|
| Service Phase 1 · Performance Experience | 시연용 MVP 유지·개선 | CPU·GPU·Memory·Storage, Starter·Explore·Compare. 실제 제품 실행 성능과 연결하지 않음 |
| 체험 기준을 정하는 방식 (2026-12-13) | 구현·자동 검사 완료, 사용자 검증 전 | CPU·GPU는 '단계로 찾기'에서 직접 겪고 '괜찮음'이라고 답한 마지막 단계를 저장하고, '직접 비교'와 상세 비교의 CPU·GPU 탭은 저장하지 않음. 메모리·저장 공간은 직접 고른 용량을 저장하며 보는 용량에 '보는 중' 표시. 작업과 기준은 기준을 문장으로 보여 주고 카드마다 '사양표에서 찾는 곳'을 안내 |
| Service Phase 2 · Configuration Experience | 로컬 구현·검수 완료 | 기존 17개 공식 MacBook 구성, 동일 작업 A/B/C, 옵션 차이, 메모리·파일·시스템 공간·여유 목표, 용량만 탐색 |
| Service Phase 3 · Personal Specification | 기본 기능 로컬 구현·검수 완료 | 목적·다중 작업·체감 기준·이유·스냅샷·차이·복원·보관/복구. 구매용 확정 사양 아님 |
| Service Phase 4 · Custom PC | 시작하지 않음 | 기존 PC 자산 보존 |
| Service Phase 5 · 3D Assembly | 시작하지 않음 | 기존 3D 자산 보존 |
| Next/Spring 통합 | 격리된 준비 구현 | 계약·어댑터·해시·이전 dry-run·DDL 설계 초안 및 테스트. 실제 편입·API·DB·배포 없음 |
| Engine Phase 0–5 | 원본·판정 보존 | G5 FAIL, 미판정 및 구매 추천 차단 유지 |
| 사용자 검증 / 공개 출시 | 완료 아님 | 관찰 세션·실기기 연결·출시 차단은 별도 |

[통합 개발 보고서](MASTER_DEVELOPMENT_REPORT.md), [구성 경험](CONFIGURATION_EXPERIENCE.md), [개인 사양](PERSONAL_SPECIFICATION.md), [남은 조건](REMAINING_BLOCKERS.md)을 현재 기준으로 삼는다. 이전 보고서의 테스트 수와 Phase 2 보류 문구는 해당 작업 시점의 기록이다.
