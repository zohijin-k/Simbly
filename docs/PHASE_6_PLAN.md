# Phase 6 실행 계획 · 2026-11-26 KST

실제 스택: Next 16.4.6 / React 19.3.0, Java 21 / Spring Boot 3.5.16,
PostgreSQL 17.11 / JDBC / Flyway, 독립 TypeScript 엔진을 bounded Node CLI로 실행한다.
Rust, Redis, Kubernetes, LLM을 추가하지 않는다. 기존 원본·Revision·315회 측정을 보존한다.

## 기준과 진행 순서

1. 90 core + 30 API/DB + 23 실제 Chromium 및 prototype 7개 기준 재실행.
2. 데이터·라이선스 필드 감사, 공개 manifest와 개발 데이터 분리. 미확인 필드는 Unknown/Unverified 유지.
3. GPU archive 조사 재현. 정확한 SKU 대응이 없으면 GPU/FPS Unsupported.
4. 기존 differential/Pareto 회귀 유지, API 탐색 제한·취소 소유권 보강.
5. Spring Security OIDC 로그인, 서버 세션, 소유권, 게스트 이전, 특정 Revision 공유와 폐기.
6. body/depth/rate/concurrency 제한, 안전한 오류·로그, readiness.
7. 실제 임시 PostgreSQL 백업/복원, 브라우저 보안·키보드·반응형·로컬 성능/부하 검증.
8. staging/production 설정·배포 artifact/체크섬·CI·runbook 작성 및 로컬 실행.
9. 외부 권한 없는 원격 CI/HTTPS staging/유료 운영은 Blocked로 보고.

## 사전 문제 분류

| 심각도 | 발견 사항 | 출시 조건 |
|---|---|---|
| Release Blocker | 인증·소유권 없음, 모든 로컬 견적 열람 가능 | 서버 인증/교차 계정 테스트 |
| Release Blocker | 상위 사양 원출처 재배포 권한 미확정 | 공개 검토 승인 전 데이터 격리 |
| Release Blocker | 완전 검증한 PC 구성 없음·공식 쿨러 0개 | 실제 구성 핵심 필드/BIOS/연결 검증 |
| Release Blocker | Git/remote 없음, 원격 CI·staging·운영 승인 없음 | 원격 CI/실제 HTTPS 통합/비용 승인 |
| High | Content-Length만 검사, chunked/deep JSON 보호 부족 | 실제 바이트·JSON depth 제한 |
| High | 검색 ID를 아는 다른 사용자가 취소 가능 | 주체별 검색 namespace |
| High | 백업 실제 복원·관측·운영 환경 없음 | 별도 DB 복원·readiness·로그 |
| Medium | 게스트/공유/계정 화면 미구현 | 기존 디자인으로 연결 |
| Future Enhancement | GPU AIB 매핑·게임 실측·정밀 장착 좌표 없음 | 근거 확보 후 별도 지원 |

공개 운영 gate는 전부 AND 조건이다. 테스트 개수만으로 출시하지 않는다.
외부 서비스 가입·결제·공개 배포·운영 DB 파괴 작업은 수행하지 않는다.
