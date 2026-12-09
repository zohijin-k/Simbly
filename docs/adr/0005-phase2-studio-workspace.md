# ADR-0005 — Studio 작업 공간과 이력 보존 정책

상태: 채택 · 2026-11-26 KST

## 배경

Phase 1은 실제 엔진·DB·Revision·Branch를 연결했지만 단일 개발 화면이다. Phase 2는 제품 화면을 분리하고 초안 연속성, 잠금/예산/용도, 견적 관리, 복원과 검색을 완성해야 한다. 기존 core/JSON 계약·불변 trigger를 유지해야 한다.

## 결정

1. Next/React의 같은 application tree에 hash navigation으로 Landing/Studio/Explore/My Builds/Guide를 제공한다. 페이지 전환이 Active Draft를 unmount하지 않는다. 서버 렌더·독립 SEO용 route 분리는 공개 서비스 준비 시 재검토한다.
2. Draft, 저장 baseline, Branch별 draft cache, 서버 BuildData, catalog filter, UI/dialog, async 작업을 분리한다. 전역 상태 라이브러리는 추가하지 않는다. IndexedDB를 유지하고 동기 localStorage 백업을 추가해 새로고침 직전 debounce 손실을 줄인다. 다른 견적·새 구성은 shelf로 보관한다. 탭 간 실시간 초안 동기화는 지원하지 않는다.
3. 잠금은 수동 UI 교체·제거·수량 변경과 복원을 보호한다. Core 입력 Selection은 변경하지 않는다. 예산/용도/잠금은 revision_workspaces에 Revision과 같은 transaction으로 append하고 immutable trigger로 보호한다. 과거 core BuildRevision JSON은 확장하지 않고 BuildData의 workspaces projection으로 읽는다. 잠금은 권한/보안 경계가 아니다.
4. 빌드/Branch 삭제는 archived tombstone으로 목록에서 제외한다. 불변 Revision·FK를 물리 삭제하지 않는다. main 이름/삭제를 보호하고 현재 Branch 삭제는 UI에서 막는다. 복원은 기존 CAS save에 과거 부품 snapshot의 version ID를 전달해 새 Revision을 생성한다. 현재 고정 Fixture version에서는 동일 사양/가격으로 resolve된다. 다른 catalog version을 활성화할 때는 historical restore 정책을 추가 설계해야 한다.
5. 기존 GET catalog cursor 계약은 보존하고 새 /catalog/search에서 parameterized SQL 필터·가격 정렬·page/size를 제공한다. UI는 실제 있는 사양 필드만 선택지로 만든다. 후보 미리보기는 같은 /evaluations와 독립 엔진 결과의 관련 rule을 사용하며 클라이언트에 규격 비교 알고리즘을 복제하지 않는다. 전체 compatibility 필터는 현 19-SKU bounded Fixture에서만 평가한다. 대형 production catalog 도입 전 서버 batch preview/query가 필요하다.
6. 모든 저장은 중복 실행을 동기 guard로 막는다. 평가/검색은 AbortController 및 입력 signature로 오래된 결과를 차단하고 12초 timeout을 표시한다. 초기 저장 idempotency key와 Revision expectedHead는 그대로 유지한다. 응답을 잃은 Revision 저장의 자동 재시도·merge는 하지 않고 충돌한 초안을 별도 견적으로 보관할 수 있게 한다.
7. 인증이 없으므로 기존 loopback/dev/test 경계를 유지한다. 공개 배포/실제 데이터/계정은 Phase 2 완료 범위가 아니다.

## 대가와 후속 조건

localStorage에 작고 비민감한 Fixture 초안을 중복 보관한다. 브라우저 용량·권한 실패는 오류로 표시하고 JSON export를 제공한다. Hash routing은 배포·SEO 최종안이 아니다. 현재 서버 동기 Node CLI는 요청당 실행 비용이 있으며 후보 캐시는 제한된 LRU 형태로 사용한다. 현재 카탈로그는 19개라 virtualization을 추가하지 않았다. 실제 데이터 도입은 schema·권한·장기 보관 게이트를 통과해야 한다.

검증 근거는 [Phase 2 보고](../PHASE_2_REPORT.md)를 따른다.
