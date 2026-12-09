# Phase 2 — Build Studio & Product Experience 수행 보고

기준일: **2026-11-26 KST**. 작업·공식 출처 확인은 11월 25일 시작하여 26일 마무리했다. 범위는 **실행 가능한 로컬 Fixture 제품 경험**이다. 실제 데이터 라이선스·운영 인증·원격 CI·공개 배포의 완료를 의미하지 않는다.

## 1. 구현된 기능

Landing / Build Studio / Explore Parts / My Builds / Guide를 일관된 application shell에 연결했다. 부품 검색·실제 사양 필터·정렬·pagination·상세·동일 분류 비교·현재 견적에 추가, 실시간 실제 엔진 Inspector, 잠금·수량·예산·용도, 초안/저장 Revision 구분, 저장·분기·전환·이름 변경·복원·비교, 견적 이름·복제·JSON export·이력 보존 삭제가 동작한다.

기존 8개 카테고리, 독립 reference engine, snapshot 계약, PostgreSQL 불변 Revision, expectedHead/CAS, 최초 저장 idempotency를 재사용했다. 프론트엔드에 별도 규격 비교 알고리즘을 만들지 않았다. 사용하지 못하는 Simulation/Optimize/Assembly와 optional catalog·성능/소비전력·계정/공유는 미지원으로 표시한다.

## 2. 주요 화면과 사용자 흐름

| 화면 | 실제 동작 |
| --- | --- |
| Landing | Start Building, Explore Parts, 현재 Draft에 연결된 제품 프리뷰, 실제 기능 소개, 방법·출처 Guide 진입 |
| Studio | 3열 workspace/부품 목록/Inspector. 이름·Revision·Branch·용도·예산·dirty 표시. 부품 추가/교체/제거/잠금/수량/상세, Draft 초기화 확인, 저장·export |
| Part Selector | Studio를 유지하는 native modal. 카테고리·검색·필터·정렬·paging·source detail·차액·같은 분류 최대 3개 비교. 후보 검사는 서버 engine 결과 사용 |
| Explore | 독립 카탈로그 화면, 같은 selector 기능 재사용, 현재 견적에 추가. 사양이 없는 core count/VRAM/실제 chipset 필터는 만들지 않음 |
| Inspector | 가상 총액/부분합, 예산·완성도, 상태별 개수, 규칙·severity·필요 조건·실제 사양·누락·근거·해결 행동·버전. 관련 행으로 이동 |
| What-if | 저장된 Revision 기준 분기, 원본 부품 유지, Branch별 독립 Draft, 이름/전환/보관 삭제, 실제 Revision 간 부품·비용·호환 상태 diff |
| History | 실제 Revision 목록, Branch/head, 시각·message, 전체 저장 구성, parent/branch origin 조회, JSON export, 새 Revision으로 복원 |
| My Builds | 최근 저장 구성 요약·가상 비용·호환 상태·수정 시각·Revision/Branch 수, 열기·새 구성·이름·복제·서로 비교·최신/전체 이력 export·확인 후 삭제 |
| Guide/Settings | 상태·규칙·보관 정책·미지원·데이터 안내, 라이트/다크, 로컬 게스트 설명, 명령 메뉴 |

검증한 대표 흐름: 랜딩 → CPU 검색/선택 → 다른 화면 이동/복구 → 8개 정상 Fixture → **1,065,000원** 및 범위 내 통과 → DB 저장 → GPU Branch → Long OC로 교체 → 새 Revision 저장 → **+100,000원**, GPU 길이 오류·PSU 주의 비교 → 과거 부품 구성을 새 Revision으로 복원. 원본 Revision 전체 JSON 불변성을 확인했다.

## 3. 디자인 결정과 근거

[Design System](product/DESIGN_SYSTEM.md)에 색·타입·간격·grid·border·radius·elevation·focus·interaction·motion·icon·시각화 색과 공통 UI를 정의했다. 옅은 중립 surface, 짙은 본문, 절제된 주황색 행동, 평면 표·행과 작은 반경을 사용한다. 부품 사진이나 의미 없는 통계·성능 그래프는 넣지 않았다.

라이트 우선이며 다크는 같은 semantic token으로 제공한다. 기능 버튼의 위치·상태를 일관되게 유지하고 Inspector에서 사양 근거를 펼친다. 색 이외에 기호·텍스트·누락 이유를 사용한다. 검색·선택 dialog와 모바일 Inspector는 native dialog로 focus·Escape·배경 작업 차단을 관리한다.

## 4. 생성·변경 파일

| 경로 | 내용 |
| --- | --- |
| `apps/web/app/page.tsx` | application shell, 5개 화면, Draft/Branch/견적 관리·저장·복원·명령·설정 |
| `apps/web/app/model.ts`, `api.ts` | UI/domain projection 타입, 사양·단위·금액 표시, 실제 fetch/timeout/오류 |
| `apps/web/app/components/ui.tsx` | glyph·상태·dialog·empty·error·skeleton |
| `apps/web/app/components/parts.tsx` | 공유 카탈로그/selector/filter/preview/detail/동일 분류 비교 |
| `apps/web/app/components/inspector.tsx`, `comparison.tsx` | 실제 규칙의 설명·해결, 실제 historical diff 렌더 |
| `apps/web/app/style.css`, `apps/web/next.config.ts` | 디자인 토큰·light/dark·반응형·focus·reduced motion, dev overlay 비노출 |
| `apps/api/.../BuildService.java` | 선택적 작업 설정/이름의 원자적 저장, 보관 상태 검사, workspaces projection |
| `apps/api/.../StudioService.java`, `StudioApi.java` | parameterized SQL 검색, source/summary, rename/archive, cross-build core diff |
| `apps/api/.../db/migration/V3__studio_metadata.sql` | archived 상태, 불변 revision_workspaces, active build index |
| `apps/api/.../IntegrationTest.java` | 기존 migration 기대값 갱신 + 4개 API/DB 검증, 기존 rollback에 atomic rename 검사 추가 |
| `tests/e2e/vertical-slice.spec.ts` | 랜딩 추가에 따른 Studio 경로와 취소 가능한 preview 응답 처리, 기존 A–E 의도 유지 |
| `tests/e2e/product-experience.spec.ts` | 10개 제품·장애·반응형·성능 검증 |
| `docs/api/README.md`, `openapi.json` | additive API/작업 설정/보관/복원 계약 |
| `docs/product/DESIGN_SYSTEM.md` | 디자인과 공통 UI 기준 |
| `docs/data/PHASE_2_DATA_REVIEW.md`, `DATA_FEASIBILITY.md` | 공식 출처 재확인, 6개 유형의 권한·품질·비용·갱신·대체·import 경계 |
| `docs/adr/0005-phase2-studio-workspace.md`, ADR index | 상태 소유권·보관·복원·metadata 결정 |
| `README.md`, `docs/PHASE_2_PLAN.md`, 이 보고서, `.github/workflows/ci.yml` | 실행·사용·범위·검증·CI 명칭 |

기존 core 규칙·schema/generated 계약·Fixture/manifest·Phase 0 문서와 prototype은 재작성하지 않았다. `storage.ts`의 기존 IndexedDB adapter도 재사용했다. source를 별도 서비스로 재구축하지 않았다. 작업 디렉터리는 Git 저장소가 아니므로 commit/PR/원격 diff가 있다고 보고하지 않는다.

## 5. 기존 아키텍처 변경 여부

Next/React → same-origin API → Spring/JDBC/Flyway → PostgreSQL → bounded Node CLI의 의존 방향을 유지한다. core는 UI·DB·AI API에 의존하지 않는다. Rust/WASM 전환도 하지 않았다. 추가된 StudioService는 application projection과 query/mutation 경계다.

작업 설정은 별도 `revision_workspaces`에 같은 transaction으로 저장하고 불변 trigger로 보호한다. 기존 BuildRevision/core Snapshot의 JSON shape는 유지했다. UI는 BuildData의 workspaces map으로 읽는다. 저장 요청의 선택적 name 변경도 Revision·설치 항목·head·설정과 함께 커밋/롤백한다. 상세 근거는 [ADR-0005](adr/0005-phase2-studio-workspace.md).

## 6. 상태 관리와 데이터 연결

- Server state: catalog·sources, BuildData/history, summary, saved evaluation/diff.
- Active Draft: selections·name·budget/useCase/locks, expectedHead, saved baseline. Revision은 변경하지 않는다.
- Branch state: 활성 Branch와 Branch별 Draft cache. 다른 견적·저장 전 구성은 로컬 shelf에 보관한다.
- UI/filter state: 화면 hash·mode·dialog·search/filters/sort/page·비교 선택. 별도 전역 store를 추가하지 않았다.
- Async state: 작업 동기 guard, busy/error, query/evaluation cancellation, 80ms 평가 예약·250ms 검색 debounce, 12초 fetch timeout. 최신 component signature와 AbortSignal로 오래된 결과의 덮어쓰기를 차단한다.

IndexedDB를 유지하고 동기 localStorage 백업을 추가했다. 로컬 자동 보관 실패는 오류와 export 대안을 보여준다. beforeunload는 변경된 초안이 있으면 이탈 경고를 요청한다. 페이지 모드 전환은 Draft를 유지한다. 초기 저장은 동일 payload/key 재시도, 이후 저장은 expectedHead 기반 충돌을 사용한다. 충돌/실패에서 초안을 유지하고 별도 견적으로 저장할 수 있다.

잠금은 UI의 수동 부품·수량 변경과 복원을 보호하며 권한/보안 경계가 아니다. API 소비자가 잠금 상태를 조작하지 못하게 하는 인증 기능은 없다. 서버는 기존 dev/test/loopback 제한을 유지한다.

## 7. 실제 테스트 명령과 결과

변경 전 기준: core/contract **27 PASS**, API/DB **13 PASS**, browser **5 PASS**, prototype **7 PASS**, Phase 0 링크 검사 PASS. 기준 Maven 실행은 sandbox cache 쓰기 오류 후 권한 있는 로컬 실행으로 통과했다.

| 실제 명령 | 결과 | 증거 |
| --- | --- | --- |
| `npm test` | 27 PASS, 0 fail | `.runtime/phase2-core.log` |
| `npm run contracts` | PASS · 19 SKU / 19 가격 / 11 scenario | `.runtime/phase2-contracts.log` |
| `bash scripts/maven.sh -B -f apps/api/pom.xml package` | 17 PASS, JAR package PASS | `.runtime/phase2-api.log`, `apps/api/target/surefire-reports/` |
| `npm run test:e2e` | 15 PASS, 0 fail | `.runtime/phase2-e2e.log`, `test-results/e2e-results.json` |
| `node --test scripts/verify_wireframe.cjs` | 기존 7 PASS | `.runtime/phase2-prototype.log` |
| `npm run lint` | PASS | `.runtime/phase2-lint.log` |
| `npm run typecheck` | PASS | `.runtime/phase2-typecheck.log` |
| `npm run format:check` | PASS · JS/TS/CSS/JSON/YAML/Java | `.runtime/phase2-format-check.log` |
| `npm run build` | PASS · core + Next production build | `.runtime/phase2-build.log` |
| `python3 scripts/validate_phase0.py` | PASS · 문서 구조/로컬 링크 | 최종 콘솔 출력 |

제품 테스트는 **59개(27+17+15)**다. prototype 7개는 별도로 유지했다. 4개 추가 API 검사는 검색·sort/page·source, metadata 검증/불변성, rename/archive·쓰기 거부/이력 보존, cross-build diff/새 Revision 복원이다. 기존 rollback 검사도 이름 변경 보존까지 확장했다. 새로운 E2E는 사용자 작업/실패/화면 크기/실측을 검증하며 단순 렌더 문자열 검사를 늘리지 않았다.

## 8. 브라우저 검증 결과

실제 Chromium → Next → Spring → PostgreSQL → core 경로다. 기존 A–E의 전체 정상 구성·API 재시작·소켓/Unknown·Branch diff·DB transaction 실패·빠른 교체 회귀를 유지했다. 추가로 Landing/내비게이션/새로고침, 검색/실제 사양 필터/정렬/상세/비교, 잠금/예산/reset, Branch 초안 격리/이름/복원/보관, My Builds 관리/export/견적 비교, 저장 충돌 사본 복구, 호환성 preview 필터, timeout/offline을 통과했다.

Timeout은 해당 catalog 요청 전달 지연, offline은 Chromium offline 전환, 응답 역전은 실제 API 결과 전달 지연을 사용했다. DB 저장 실패는 기존 테스트가 해당 build에 한정한 PostgreSQL trigger로 실제 transaction을 실패시킨다. 네트워크 제어를 사용한 검증을 서버의 실장애 발생으로 표현하지 않는다.

수동 CUA Chrome 연결은 browser access host 사용 불가로 열지 못했다. 이는 Playwright 실행을 대체한 성공 주장이 아니다. Playwright의 브라우저 실행·캡처와 로컬 PNG 시각 검토는 실제 수행했다. Firefox/WebKit·실제 모바일 기기·스크린리더 수동 사용은 미수행이다.

## 9. 접근성·반응형 검증

[보존한 브라우저 검증 자료](testing/phase2/README.md)의 landing-desktop, studio-desktop/tablet/mobile, studio-dark PNG를 확보했다. Desktop **1440×1000**, Tablet **834×1112**, Mobile **390×844**에서 document scrollWidth가 viewport width와 같음을 검사했다. 모바일에서는 부품 행을 재배치하고 Inspector를 dialog로 열어 총액을 확인했다. 캡처에서 글자 크기를 검토해 사양/규칙/가격의 작은 글자를 개선했다.

실제 테스트로 dialog 내부 keyboard focus, Escape 종료 후 교체 버튼으로 focus 복귀, command menu, label 접근, 테마 전환, reduced-motion media 적용을 확인했다. 핵심 선택·교체는 모바일 40px, 아이콘 조작은 36px 폭/40px 높이와 간격을 제공한다. 200% 확대/전체 touch target·전체 키보드 순서/스크린리더 호환을 전수 검증한 것은 아니다.

실제 브라우저에서 읽은 token의 surface 대비 계산: Light text **14.80:1**, muted **5.33:1**, 상태 **5.68–7.20:1**, primary **4.94:1**. Dark text **14.19:1**, muted **7.72:1**, 상태 **8.40–9.85:1**, primary **6.17:1**. 대표 토큰의 4.5:1 이상을 확인했으며 모든 배경·disabled·hover 조합의 WCAG 인증은 아니다.

## 10. 성능 측정

`test-results/phase2-metrics.json`, `phase2-api-metrics.json`에 실제 측정 샘플을 남겼고 `docs/testing/phase2/`에도 최종 자료를 보존했다. 로컬 Next dev proxy / Spring / PostgreSQL / TS CLI / Chromium / Fixture 19 SKU, warm sequential 실행이다. 운영 SLO나 통계적 benchmark 결과로 해석하지 않는다.

| 항목 | 실제 측정 |
| --- | --- |
| 초기 landing 사용 버튼 표시 | 최종 전체 실행 922ms · 브라우저 이동 시작부터 visible |
| 부품 교체 | 최종 전체 실행 504ms · selector 열기/선택/Inspector 총액 반영 포함 |
| catalog 검색 API · 5회 | median 3ms, 2–6ms |
| 완성 구성 evaluation API · 5회 | median 124ms, 123–127ms |
| 서로 다른 구성 연속 평가 · 10회 | median 125ms, 123–133ms, Compatible/Incompatible 교대 결과 확인 |
| saved Revision 비교 API · 5회 | median 125ms, 122–126ms |
| 화면 캡처·교체 흐름 API 요청 수 | 15회 · 해당 테스트 흐름에 한정 |

SQL pagination·AbortController·debounce·제한된 후보 cache를 적용했다. 대형 licensed catalog 렌더링·부하·병렬 수천 요청·저사양 기기·cold production page load는 측정하지 않았다. 비교 렌더의 정량 latency는 별도 측정하지 않았고 실제 브라우저 기능은 검증했다. 이 단계에서 측정 없이 virtualization이나 worker/인프라 확장을 추가하지 않았다.

## 11. 실제 데이터 확보 현황

[데이터 재검토](data/PHASE_2_DATA_REVIEW.md)에 Manufacturer Specification/Product SKU/Price Observation/Benchmark Result/Component Image/Geometry Data를 구분해 접근·재배포·품질·누락·비용·갱신·대체 전략을 기록했다. AMD/Intel 조건, Amazon Creators API의 자격/지역 라이선스와 PA-API 종료, OpenBenchmarking legal 403을 확인했다.

승인된 실제 데이터는 **0건**이다. 가격 공급처·benchmark·사진·geometry를 확보하지 않았다. 약관 열람을 허가로 해석하거나 무단 수집하지 않았다. 기존 Dataset schema/validateDataset/manifest/seed 검증 경계를 확인했으며 production import는 현재 fixture-only schema/DB CHECK로 차단된다. 실데이터 교체에 필요한 권한/evidence/staging/version migration을 문서화했다.

## 12. 미구현 기능

운영 인증·계정·공유·public hosting, 실제 데이터 importer/실시간 가격, 전체 solver/최적화, Rust/WASM, FPS/성능/소비전력 예측, 정밀 3D/CFD, 자동 merge/rebase/apply, JSON import, 완전 offline catalog·탭 간 실시간 초안 동기화는 제공하지 않는다. 팬·액세서리의 optional component catalog와 BIOS·connector·slot topology·radiator/메모리 간섭 등의 후속 규칙도 미지원이다.

## 13. 발견된 문제·제약

- 구현 중 Spring transaction proxy의 필드를 직접 읽던 Studio projection 오류를 발견했다. DB/mapper/engine을 constructor로 직접 주입해 수정했고 API와 실제 브라우저로 재검증했다.
- 새 migration으로 기존 migration 개수 기대값을 2→3으로 갱신했다. 불변성·rollback·CAS 시나리오는 유지했다.
- UI 라벨을 명확히 하고 Skeleton을 progressbar로 바꿔 불필요한 중복 status live region을 제거했다. Fixture 이름을 잘못 적은 새 테스트를 실제 카탈로그 이름으로 바로잡았다.
- 브라우저 실행 중 JAR를 재패키징하던 중간 실행은 class-loading 오류가 났다. 최종 실행은 JAR package 완료 후 고정된 파일로 수행했다. 해당 실패를 제품 통과로 기록하지 않았다.
- Fixture는 19개, UI facet용 catalog는 최대 100개, compatibility filter batch는 최대 50개, My Builds summary는 최대 100개다. 현 catalog 범위에서 동작하며 production 규모의 필터/preview/list pagination은 별도 작업이다.
- Revision 복원은 현재 고정된 fixture version의 ID로 서버 resolve한다. 여러 production catalog version이 활성화되면 과거 사양/가격의 restore와 현재 재평가 정책을 추가해야 한다.
- Hash navigation과 큰 application orchestration component는 현 로컬 제품 경계를 위한 결정이다. 공개 경로/SEO·더 복잡한 화면·인증을 추가할 때 route 및 feature hook 분리를 검토한다.
- 초안 탭 간 동기화·브라우저 저장소 quota/corruption 전체·OS crash recovery는 전수 검증하지 않았다. 실패 시 export 안내를 제공한다.
- 원격 CI·Linux 실행·운영 배포·보안 감사·다중 브라우저·전체 접근성 검증은 미수행이다. CI 파일 수정은 원격 CI 통과가 아니다.

## 14. Phase 3 진입 조건

1. 현재 Fixture 계약/59개 제품/7개 prototype 회귀와 실제 DB 불변성·CAS를 유지한다.
2. 실제 데이터 source별 권한·보관/재배포·필드 근거 및 schema/manifest migration을 승인한다. 가격·benchmark 모델은 별도 DG gate를 통과한다.
3. Rust/native/WASM을 도입한다면 기존 oracle snapshot/evaluation/diff conformance를 먼저 통과한다.
4. 더 큰 catalog/견적 수에서 server facets·batch preview·pagination·취소·수정 latency와 API 요청 수를 측정한다.
5. 운영 환경 전에 인증·소유권·권한·네트워크 경계·migration/backup/recovery·Linux CI·다중 브라우저/접근성을 검증한다.

Phase 2의 핵심 구성·검사·저장·분기·비교 제품 흐름은 로컬 Fixture 범위에서 구현·검증했다. 실제 구매용 데이터와 운영 출시 준비의 완료를 주장하지 않는다.
