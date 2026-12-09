# INFORMATION_ARCHITECTURE — 화면·경로·상태

상태: 설계 · 기준일: 2026-11-25 KST

## 1. 전체 구조

```text
Simbly /
├─ Studio /studio
│  └─ Workspace /studio/:workspaceId
│     ├─ Builder    /builder
│     ├─ Simulation /simulation
│     ├─ What-if    /what-if
│     ├─ Optimize   /optimize
│     └─ Assembly   /assembly
├─ Explore /explore
│  ├─ Category /explore/:category
│  ├─ SKU detail /parts/:skuId
│  └─ Comparison /explore/compare?sku=...
├─ My Builds /builds
│  └─ Detail & History /builds/:buildId
├─ Guide /guide
│  ├─ Getting started /guide/getting-started
│  ├─ Analysis methodology /guide/methodology
│  └─ Sources & support /guide/data
├─ Read-only share /s/:token
├─ Auth callback /auth/callback
└─ Admin /admin (전역 메뉴에 일반 노출하지 않음)
   ├─ Catalog /catalog
   ├─ Import jobs /imports/:importId
   ├─ Sources & permissions /sources
   ├─ Rules /rules
   └─ Errors & audit /operations
```

경로는 제품 설계다. 현재 로컬 프로토타입은 hash 기반 화면 전환으로만 대응한다. workspaceId와 buildId는 서로 다르다. workspace는 편집 세션, build는 이력의 집합이며 branch는 build 내부의 revision 포인터다.

## 2. 화면 식별자

| ID | 화면 | 접근 / 단계 |
| --- | --- | --- |
| S01 | Landing | 공개 / 2 |
| S02 | Studio Builder + Inspector | 게스트·소유자 / 2 |
| S03 | Part Selector | S02·What-if에서 열리는 modal/drawer / 2 |
| S04 | Performance Simulation | 게스트·소유자 / 4 |
| S05 | What-if Lab | 게스트·소유자 / 4 |
| S06 | Build Optimizer | 게스트·소유자 / 3 |
| S07 | Virtual Assembly | 게스트·소유자 / 5 |
| S08 | Explore Parts | 공개 / 2 |
| S09 | SKU Detail & Part Comparison | 공개 / 2 |
| S10 | My Builds + Revision History | 로컬은 게스트, 동기화는 로그인 / 2·4·6 |
| S11 | Read-only Share & Export | 링크 보유자, 공개 범위 표시 / 6 |
| S12 | Sign-in & Guest Migration | 로그인 필요 시 / 6 |
| S13 | Guide & Methodology | 공개 / 2 |
| S14 | Admin Console & Import Review | 관리자 / 최소 수입 도구 1, 운영 UI 6 |

## 3. 작업 공간 유지

`WorkspaceShell`이 5개 모드 위에 남는다. 좌측 모드 메뉴, 중앙 콘텐츠, 우측 Inspector를 공유한다. What-if의 비교 영역은 중앙을 확장하되 Inspector는 접을 수 있다. URL의 mode/branch/revision 선택은 history를 지원하며 뒤로 가기로 선택을 복원한다.

| 상태 | 소유 위치 | 저장/전파 정책 |
| --- | --- | --- |
| 현재 build/branch의 draft·lock·예산 | workspace store | IndexedDB에 debounce 저장, 저장 실패 표시 |
| 마지막 저장 revision / parent 참조 | revision repository | 불변, 버전 고정 |
| 카탈로그·가격·ruleset | 서버 snapshot + query cache | 명시적 version key, 최신값과 과거값 분리 |
| 평가 결과 | 입력 hash+버전으로 keyed cache | draft 변경 시 이전 응답 무효화, stale 표기 |
| 필터·정렬·비교 SKU | URL search params | 개인정보 없이 공유 가능한 탐색 조건 |
| selector 열림·focus·hover | UI component | 뒤로 가기/닫기 시 원래 행으로 focus 복귀 |
| 사용자·관리 권한 | 서버 session | UI 표시와 별도로 API 권한 검사 |

게스트 URL을 다른 기기에서 열면 서버 데이터가 없으므로 빈 화면 대신 `이 기기에 저장된 작업입니다`와 JSON 가져오기/새 구성 경로를 제공한다. 계정 데이터도 소유권 없는 deep link는 존재 여부를 노출하지 않는 404로 처리한다.

## 4. 공통 레이아웃과 반응형

Desktop ≥1280px: header 56px, sidebar 176–208px, center min 560px, inspector 288–336px. 768–1279px: sidebar는 좁은 메뉴, Inspector drawer. <768px: 모드 상단 select/tab, 부품 단일 열, 요약 고정 버튼, 비교는 원본/대안 탭과 변경 목록. 숫자는 가로 스크롤 표로 보존한다.

모든 화면에 현재 build명·branch·저장 상태·Demo/실제 데이터 배지를 표시한다. 전역 실패는 요청 ID와 복구 행동을 제공하고 편집 상태를 유지한다. Admin은 일반 제품 탐색 흐름과 분리한다.
