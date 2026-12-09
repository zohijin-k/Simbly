# Phase 2 — Build Studio & Product Experience

기준일: 2026-11-25 KST. 기존 Next/React → Spring/JDBC → PostgreSQL → 독립 TS 엔진을 유지한다. 운영 배포는 범위 밖이며 실제 데이터 권한 확보 전에는 Fixture만 사용한다.

## 사전 검토와 기준 상태

README, Phase 0/1 보고, PRD, SCREEN_SPECIFICATION, WIREFRAMES, SYSTEM_ARCHITECTURE, DOMAIN_MODEL, ENGINE_SPECIFICATION, ADR 0001–0004, DATA_FEASIBILITY, 정적 prototype 및 실제 web/API/core/schema/test를 검토했다.

문서와 구현의 차이: Phase 0 화면 명세의 Explore/랜딩/잠금/예산/용도/견적 관리/복원은 Phase 1에는 없다. Phase 1에는 서버 저장과 분기가 앞당겨 구현되어 있으므로 이를 재사용한다. 현재 Git 저장소는 없으며 원격 CI/배포 증거도 없다. Fixture에는 core count/VRAM/실제 chipset/이미지/geometry/benchmark가 없어 해당 필터·시각화는 제공하지 않는다.

변경 전 코어·계약 27개, prototype 7개, 문서 구조 검사가 통과했다. API·브라우저 기준 검사는 로컬 실행 중이며 최종 결과는 보고서에 기록한다. Maven의 cache 쓰기는 sandbox 권한이 필요하다.

## 실행 순서

1. 기반: 의미 기반 light/dark 토큰, 공통 입력/상태/버튼/dialog/empty/error/skeleton, 명확한 키보드 focus, 실제 상태 라벨. 라이트 우선, 다크는 같은 토큰 적용.
2. 서버 확장: 기존 계약을 유지하는 catalog query/facets와 source 조회; build/branch metadata 이름 수정 및 보관 삭제; 견적 요약; 다른 견적 간 실제 core diff. 불변 Revision/trigger/CAS를 유지한다.
3. 앱 shell: Landing/Studio/Explore/My Builds/Guide를 URL hash와 연결하고 활성 Draft를 IndexedDB에 보존한다. 서버 상태, Draft, saved baseline, Branch별 초안, 필터, 요청 상태를 분리한다.
4. Studio: 3영역, 8개 필수 부품 행, 잠금·수량·교체·제거·상세, 예산·용도, dirty status, reset 확인, Inspector의 실제 규칙 근거와 교체 연결.
5. Catalog: Studio dialog와 Explore가 같은 검색/필터/정렬/페이지/상세/동일 분류 비교를 사용한다. 현재 구성에 대한 preview는 서버의 기존 엔진만 호출한다. Unknown은 통과에 포함하지 않는다.
6. 저장/분기: 저장·실패·충돌 안내, 분기 생성/이름/전환/보관, 실제 Revision 이력과 parent 조회, 복원은 새로운 Revision 저장, 실제 diff.
7. 견적 관리: 목록/열기/새 구성/이름/복제/보관/서로 비교/export. 비가역 물리 삭제 대신 확인 후 보관하고 이력을 보존한다.
8. 검증: 기존 45개 제품/7개 prototype 유지, 실제 UI/API/DB E2E 추가. Desktop/Tablet/Mobile 스크린샷과 overflow/focus/명암/reduced-motion 검사, 응답시간과 요청 수를 실제 측정한다.
9. 데이터 공식 출처와 사용 조건 재확인, importer 경계 검증, README/Design System/ADR/Phase 2 보고 작성.

## 완료 조건

Landing → Studio → 검색/필터/선택 → 서버 Inspector → 저장 → 분기 → 변경 → 저장 → 비교가 실제 API/DB로 통과해야 한다. 잠금·삭제·복원·네트워크/저장 실패가 초안을 훼손하지 않아야 한다. 미완성·Unknown·미지원·Fixture를 명시한다. 기존 검사와 새로운 E2E 실행 결과를 기록하고 미검증 항목은 성공으로 기록하지 않는다. 모바일에서 핵심 구성·Inspector가 사용 가능해야 한다. 성능/FPS/정밀3D/실시간가격/운영인증은 구현하지 않는다.

## 완료 기록

2026-11-26 KST: 핵심 흐름 구현과 로컬 검증을 완료했다. 제품 59개/prototype 7개, 포맷·lint·타입·계약·build가 통과했다. 실제 범위·미검증·데이터/규모 제약은 [최종 보고](PHASE_2_REPORT.md)에 기록한다.
