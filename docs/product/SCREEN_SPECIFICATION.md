# SCREEN_SPECIFICATION — 화면 계약

상태: 설계 · 기준일: 2026-11-25 KST · ID/경로: [IA](INFORMATION_ARCHITECTURE.md)

## 공통 화면 계약

모든 비동기 결과는 입력 hash·revision·catalog/ruleset/engine/model version을 참조한다. 편집 중 결과가 오래되면 `재평가 중/이전 결과`를 표시한다. 숫자 0, 미확인, 미지원, 해당 없음은 서로 다르다. 상태는 한 화면의 전역 상태와 각 분석 영역의 상태로 나뉜다. 예: 가격은 Success여도 성능은 Unsupported일 수 있다.

| 상태 | 표시 | 사용자 행동 |
| --- | --- | --- |
| Initial | 시작 안내와 필요한 입력 | 새 구성/기존 작업 열기 |
| Empty | 부품 없음·검색 0건·저장 없음 등 구체적 이유 | 추가/필터 초기화/새로 만들기 |
| Loading | 영역별 skeleton·진행/취소, 기존 결과면 stale 표시 | 기다리기/탐색 취소/다른 작업 |
| Success | 완료 시각·버전·자료 범위 | 결과 검토/다음 단계 |
| Partial Data | 누락 필드·가격 항목·검사·측정 조건 목록 | 출처 확인/부품 교체/미확인 유지 |
| Error | 원인 분류, 요청 ID, 입력 보존 | 수정/재시도/export |
| Unsupported | 현재 기능/조합/환경의 미지원 이유 | 지원 조건/2D 대안/읽기 전용 |
| Offline | 네트워크 불가, 캐시/로컬 데이터 시각 | 로컬 작업/export/재연결 |
| Timeout | 종료 시간과 이미 얻은 유효 결과, 보장 없음 | 조건 축소/재실행/취소 |

숫자에 단위, 가격에 KRW·기준일·세금/배송 범위를 표시한다. 금액 미확인 시 `확인된 부분합`과 미확인 건수를 표시한다. 날짜는 저장 UTC, 화면 KST 기본값이다. Demo 배지는 header와 수치 영역에 유지한다. 오류는 색뿐 아니라 텍스트와 아이콘/행 라벨로 표현한다.

## S01 Landing

- 목적: 제품을 이해하고 구성 작업 시작. 헤드라인 `Build your PC. Before you buy it.`, 보조 문구 `나만의 컴퓨터를 직접 구성하고, 구매 전에 성능을 확인하세요.`
- 구조: wordmark·4개 전역 메뉴, Start Building/Explore Parts, 실제 Studio 기반 프리뷰, What-if·설명 가능한 검증 소개, 방법론·자료 한계 링크, footer.
- 동작: Start는 로컬 작업 존재 시 이어하기/새 구성 선택, Explore는 카탈로그로. fixture preview에는 Demo 표시.
- 상태: preview 실패에도 CTA 유지, offline은 로컬 작업 진입. 정적 화면의 검색 Empty/탐색 Timeout은 해당 없음이며 상태를 억지로 만들지 않는다.

## S02 Builder + Inspector

- 입력: 이름(1–80자), 용도 enum, budget(KRW 양의 정수, 미설정 허용), resolution, 부품 선택 및 placement. 예산은 소프트 경고이며 최적화 실행에서는 상한 hard constraint다.
- 중앙: CPU/GPU/보드/RAM/storage/PSU/case/cooler/fans 행. 카테고리·SKU·주요 사양·기준 가격·자료 상태·잠금·작업 메뉴를 표시한다. 필수/선택 슬롯을 구분한다.
- 동작: Add/Replace는 S03, Remove는 해당 설치 항목 제거, Lock은 수동/자동 변경 보호, specs는 drawer. 제거·교체로 새로운 draft가 생기며 즉시 평가 예약, 저장은 revision 생성과 별도 상태다.
- Inspector: 총액 또는 부분합, 예산 초과액, rule 상태별 수, missing components, power 범위, benchmark coverage, unresolved warnings, 출처/평가 버전.
- 실패: 여러 규칙 오류를 한 번에 수집. unknown 가격은 예산 준수 판단 미확인. CPU 없이 보드를 고르면 CPU 관련 검사는 Unknown(누락), N/A로 처리하지 않는다.
- 상태: Initial/Empty는 필수 행과 Add; Loading은 평가 영역만; Partial은 누락 검사; Error/Offline/Timeout은 draft 유지+재평가. 지원하지 않는 imported 구성은 읽기 전용·export.

## S03 Part Selector

- 최대 폭 720px drawer 또는 중앙 dialog. 제목에 대상 슬롯과 현재 SKU. 검색, 제조사, 가격 min/max, 사양, 호환 전용/Unknown 포함, 정렬, 최대 3개 비교 tray.
- 행: 개별 SKU·사양·현재 구성 호환 결과·원인·가격·교체 차액. 가격 미확인이면 delta도 미확인. 같은 SKU는 `현재 부품`으로 표시.
- 검색 250ms debounce, paging/cursor, filter URL 또는 workspace UI 상태 보존. 선택은 현재 draft hash 기준으로 재검사하고 원래 행으로 focus 복귀.
- 잠근 슬롯은 열람만 가능하며 해제 동작을 안내한다. Escape/닫기는 변경 없이 복귀. 배경 scroll/focus를 가둔다.
- Empty는 filter 초기화; Partial은 unknown 사양·가격; Error/Offline은 캐시 범위·재시도; Timeout은 query 유지; Unsupported는 카테고리 미지원 안내.

## S04 Performance Simulation

- 좌측 모드 유지, 상단 구성/revision 표시. 입력: workload + version, resolution, preset, RT, upscaling mode/version, FG on/off/version. 의미 없는 조합은 비활성화 이유 제공.
- 결과: measured/model badge, avg FPS, 1% low, prediction interval, 추정 제약(CPU/GPU 등의 근거가 있을 때만), typical/peak power, coverage, source/date, model version.
- 실측은 동일 조건을 충족할 때만 실측으로 명명한다. 조건 일부만 같으면 모델 지원 범위 검사 또는 미지원. Avg만 있으면 low tile은 미확인.
- Empty/Initial은 조건 설정; Loading은 이전 조건 결과 분리; Partial/Unsupported는 부족 조건을 나열하고 지원 설정 보기. Error/Offline/Timeout은 조건과 draft 유지. `Run`은 모델 없을 때도 가짜 그래프를 만들지 않는다.

## S05 What-if Lab

- branch selector, Create/Duplicate/Rename/Delete, revision timeline. 중앙은 원본 pinned revision과 실험 branch의 두 열, 아래 structured diff. 변경 행은 이름+`변경` 라벨로 식별한다.
- 비교: 부품·전체 가격, purchased/reused 분리, 성능(동일 조건), power, 규칙 상태, 추가 필요 교체, 추가 비용/성능 향상(근거와 양의 성능 차이가 있을 때만).
- Create는 현재 draft 저장 후 fork; Rename은 branch metadata만 변경; Restore는 새 revision; Apply는 head conflict/lock 확인 후 새 원본 revision; Delete는 확인 dialog와 tombstone.
- Empty는 첫 분기 생성; Loading은 diff 부분; Partial은 비교 불가 필드; Unsupported는 서로 다른 모델/통화 조건; Error/Offline/Timeout은 두 snapshot 유지. 원본이 바뀌면 자동 rebase하지 않는다.

## S06 Optimize

- 입력: max budget, 목적, target resolution/workload, min RAM/storage, soft preference/hard allowed maker, max power, locked/existing/excluded. 규격·가격 버전은 job 시작 시 고정.
- 결과 탭: Best Performance/Best Value/Low Power/Balanced + 데이터 없을 때 활성화 가능한 최소 비용. 비활성 목적은 이유 표시. 후보 표·Pareto plot(축 명시)·선택 이유·알고리즘·방문/제거 수·제한·보장을 제공.
- Run/Cancel/후보를 새 branch로 열기. 실행 중 현재 draft를 바꿔도 진행 job 입력은 변경되지 않으며 결과에 이전 입력 배지.
- NoSolution은 지원 후보 공간에서 모든 탐색이 완료된 경우에만. missing specs 때문에 검증하지 못하면 InsufficientData. timeout 0건은 Timeout, 발견 feasible 후보는 보장 없이 제시. API 오류는 재실행 job 중복 방지 key 사용.

## S07 Assembly

- toolbar: orbit/zoom/pan/reset, exploded, dimensions. 좌측 구성 트리 visibility/highlight, 중앙 단순 geometry, 우측 GPU length/thickness·cooler height·PSU length·board form factor·radiator·RAM clearance 검사표.
- 부품 선택은 Builder와 동기화하되 시각화 visibility는 실제 설치 여부를 바꾸지 않는다. exploded offset은 검사 모델에 반영하지 않는다.
- Partial은 자료 없는 치수·장착점을 표시, Unsupported(WebGL/모델)는 2D 검사표, Error는 canvas 재시작. Loading 취소·Offline 캐시 안내·Timeout 시 표 계속 사용. 근사 bounding box와 검사하지 않은 공간을 상시 고지한다.

## S08 Explore

- category navigation, search/filter/sort, 표, compare tray. 가격·사양·source·last verified·demo/production 구별.
- Add to Build는 선택 작업 공간을 확인하고 S02 draft에 적용. Empty는 filter 초기화; Loading은 skeleton; Partial은 unknown field; Error/Offline/Timeout은 검색 입력 유지+캐시/재시도; Unsupported category는 지원 목록 제공.

## S09 SKU Detail / Compare

- 단일 SKU: manufacturer+MPN+revision/region, 구조화 사양, 호환 참고, benchmark 조건·가격 기준·출처, Add/Compare.
- 비교는 같은 category 최대 3개를 열로, 사양/자료 상태를 행으로 표시한다. 칩셋과 판매 SKU를 혼동하지 않는다. 최저가만으로 우승 표시하지 않는다.
- 사양 누락은 미확인, 제품 철회/미등록은 404와 카탈로그 복귀, 캐시 자료는 확인 날짜 고지. 비교 SKU 0개는 선택 안내. 미지원·오프라인·조회 오류·timeout은 나머지 SKU를 유지한다.

## S10 My Builds / History

- 로컬/계정 scope, name/update/date/branch count/data version 목록. Create/Rename/Duplicate/Delete/Compare/Share/Export/History.
- history는 revision과 parent, 생성 시각·설명·평가 시점. 복원 preview → 새 revision 생성. 삭제 범위·참조 공유 영향을 확인하고 가능한 undo 기간은 Phase 6 정책으로 확정한다.
- Empty는 Create/JSON Import. 저장 실패는 실패로 남기며 success toast를 띄우지 않는다. malformed import는 path별 schema 오류와 원본 파일 보존. quota/offline은 로컬/export, auth 만료는 draft 유지 후 S12, timeout은 중복 생성 방지.

## S11 Share / Export

- 읽기 전용 revision, 데이터 평가 시각, 지원 범위, 부품·근거·비교 요약. Copy/Export는 공유에 허용된 필드만 포함, `내 구성으로 복제`는 새 local build.
- 소유자에게 공유 preview/생성/철회. 토큰은 URL 로그에서 제거하고 검색엔진 index 제외. 만료/철회/404는 구체적인 내용 유출 없이 링크 확인·새 구성 안내.
- loading/error/offline/timeout은 안전한 retry, 부분 데이터는 원본 snapshot의 상태 유지, 접근 불가 export는 차단. UI 배지로 수정 권한을 오인하지 않게 한다.

## S12 Sign-in / Guest Migration

- trigger(계정 저장/동기화/공유)를 설명하고 로그인 provider, 취소, draft 보존 상태. provider는 Phase 6에서 선정하며 현재 연결하지 않는다.
- 성공 시 업로드 대상 선택→충돌 사본 보존→저장 상태 확인. session 만료·취소·provider 오류·timeout은 로컬로 복귀. offline에서는 계정 동기화 불가 사유 제공. 개인정보 동의가 필요한 경우 별도 항목, 미동의는 업로드하지 않는다.
- guest build가 없으면 migration Empty, 일부 실패는 성공 항목/실패 항목을 분리하고 실패한 것만 재시도.

## S13 Guide

- 시작하기·호환 상태 해석·branching·성능/전력 방법론·가격 시점·지원 SKU 범위·출처/버전·미지원 목록.
- 일반 소비자가 읽을 설명을 먼저, 기술적 engine version/실험 문서는 상세 영역에 둔다. 사용자 흐름에 내부 인프라 설명을 노출하지 않는다.
- 문서가 없으면 `작성 중`과 제품에서 지원하지 않는 기능 범위 구분. 정적 페이지에 비해당 실행 상태는 만들지 않는다. 문서 조회 error/offline은 기본 방법론 로컬 fallback.

## S14 Admin / Import Review

- sidebar: catalog/spec corrections, benchmark/price imports, sources/permissions, duplicate candidates, import history, rules, errors/audit.
- import: file/source version → staging table(행 오류·중복·권한) → diff → publish. preview는 public catalog와 분리. 모든 mutation은 서버 관리자 권한·CSRF·감사 actor·사유 필요.
- 부품 정정은 revision 비교, 규칙 변경은 regression 실행 결과, benchmark는 조건/반복/단위/권한 검증, 가격은 currency/date/scope 검증. publish 전 동일 import checksum 중복을 검사한다.
- Empty는 데이터 추가, Loading은 job 진행·취소, Partial은 격리 행, Error는 이전 public version 유지, Unsupported format은 schema 안내, Offline/Timeout은 job ID로 상태 조회. 권한 없음은 접근 차단이며 admin UI 숨김만으로 보호하지 않는다.

## 공통 승인·파괴 작업과 접근성

branch/build 삭제와 공유 공개 범위 변경은 대상과 영향을 보여준 후 실행한다. 덮어쓰기 충돌은 사본 보존을 기본 선택으로 둔다. 단순 부품 선택은 추가 확인 없이 실행하고 undo를 제공한다.

대화상자는 제목 연결, 초기 focus, trap, Escape, 복귀 focus를 갖춘다. 표에는 caption/header scope, 비동기 결과에는 과도하지 않은 live region을 적용한다. keyboard-only·200% 확대·고대비·작은 화면에서도 경고와 주요 행동이 사라지지 않아야 한다.
