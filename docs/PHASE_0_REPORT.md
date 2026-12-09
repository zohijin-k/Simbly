# Phase 0 수행 보고

기준일: 2026-11-25 KST · 범위: Planning & Feasibility

## 완료된 작업

작업 시작 시 `/Users/zohijin/Desktop/Simbly`는 비어 있었고 기존 코드·package·Git 저장소·프로젝트별 AGENTS.md가 없었다. 기존 파일을 교체하거나 삭제하지 않았다. 사용자 요청의 Phase 0에 한정해 제품 정의, 전체 요구사항과 MVP 경계, 공식 출처 조사, 아키텍처·도메인·엔진 계약, IA·flow·screen·wireframe, 단계별 계획과 테스트·리스크 문서를 작성했다.

요청한 13개 문서는 [README 문서 인덱스](../README.md)에 모두 연결했다. 요구사항은 REQ-01–20, 주요 화면은 S01–S14, 시나리오는 SC-01–10, 불변 조건은 INV-01–12, 데이터 게이트는 DG-1–5, 기술 게이트는 TG-1–4로 추적한다. 별도의 로컬 와이어프레임은 18개 자체 가상 SKU를 사용한다.

## 생성·변경 파일

| 경로 | 산출물 |
| --- | --- |
| docs/product/ | PRODUCT_BRIEF, PRD, INFORMATION_ARCHITECTURE, USER_FLOW, SCREEN_SPECIFICATION, WIREFRAMES, DEVELOPMENT_ROADMAP |
| docs/data/ | DATA_FEASIBILITY, SOURCES |
| docs/architecture/ | SYSTEM_ARCHITECTURE, DOMAIN_MODEL, RISK_REGISTER |
| docs/algorithms/ | ENGINE_SPECIFICATION |
| docs/testing/ | TEST_STRATEGY |
| docs/adr/ | ADR index, 0001/0002/0003 |
| prototypes/phase-0/ | index.html, wireframe.css, wireframe.js, README |
| scripts/ | validate_phase0.py, verify_wireframe.cjs |
| 저장소 루트 / docs/ | README.md, 이 보고서 |

## 주요 설계 결정

- [ADR-0001](adr/0001-modular-monolith-and-engine-boundary.md): modular monolith, 독립 core, 참조 구현에서 Rust native/WASM으로 단계적 전환. 한 core crate부터 시작한다.
- [ADR-0002](adr/0002-versioned-evidence-and-data-gates.md): unknown/unsupported/n_a 분리, field evidence·권한 gate, 실제/fixture manifest 경계, immutable snapshot.
- [ADR-0003](adr/0003-workspace-and-mvp-boundaries.md): 게스트 작업 공간과 branch/diff를 MVP 중심으로 유지. FPS·성능 목적 최적화는 자료가 있어야 활성화한다.

## 검증 기록

환경: macOS 26.6.2 (25G83), Node v26.13.1, Python 3.14.6. 제품 toolchain으로 이 버전을 고정했다는 뜻은 아니다.

| 실제 실행 | 결과 | 검증 범위 |
| --- | --- | --- |
| `python3 scripts/validate_phase0.py` | PASS | 요청 문서 13개/Markdown 21개/로컬 참조 47개, S01–S14·REQ-01–20·9개 공통 상태 구조 |
| `node --check prototypes/phase-0/wireframe.js` | PASS (exit 0) | JavaScript 구문 |
| `node --test scripts/verify_wireframe.cjs` | 7 tests PASS, 0 fail | VM 기반 화면/상태 렌더 문자열·잠금·분기/이력 격리·복원·selector 필터·잘못된 예산·이름 escape·비교 제한·fixture export |
| Chrome 로컬 file UI 수동 확인 | 확인 | Landing→Builder, CPU 선택 dialog→선택 반영/가격 부분합, 잠금 후 교체/제거 비활성, 실험 branch 생성·What-if 표시, 새로고침 메모리 초기화, 수정 후 선택 버튼 focus 복귀 |

화면 스크린샷으로 현재 Chrome 창 폭에서 표·좌측 모드·검토 도구의 배치를 확인했다. 브라우저 DOM host가 사용 불가여서 CUA의 Chrome 앱 UI로 확인했으며 자동 browser E2E는 실행하지 않았다. 전체 14화면×9상태 조합은 VM render smoke 범위이며 실제 브라우저에서 전수 검증한 결과가 아니다.

검토 중 선택 후 rerender로 focus가 소실되는 문제와 skip link의 hash navigation 충돌을 수정했다. 문서 검토에서는 측정 계획의 곱셈을 12조건×3회=36 run으로 바로잡았고, geometry Unknown인 solver 후보를 완전 유효 결과로 반환하지 않는 정책을 명확히 했다.

이 결과는 Phase 0 산출물과 프로토타입의 검증이다. 제품 엔진 Unit/Property/API/E2E·보안·성능 테스트 또는 모델 정확도 검증으로 해석하지 않는다. 외부 URL 전체 가용성이나 자료 사용권 승인을 검증한 것도 아니다.

## 발견된 제약과 미수행

- 데이터 공개권·장기 보관권·지속 가격 피드·실측 benchmark를 확보하지 못했다. 자료와 조항 관찰은 [DATA_FEASIBILITY](data/DATA_FEASIBILITY.md), 공식 링크·접근 실패는 [SOURCES](data/SOURCES.md)에 기록했다. 문의·계약·크롤링·유료 연결은 실행하지 않았다.
- 경쟁 분석은 BuildCores/Newegg 공식 공개 설명의 desk research다. PCPartPicker는 403으로 세부 확인을 못 했다. 실제 사용자 테스트·전체 경쟁 UI 실험은 미수행이다.
- 공식 기술 문서로 버전 후보와 제약은 확인했으나 Next/Java/Spring/Postgres/Rust/WASM 전체 스택 설치·컴파일·DB migration·integration은 하지 않았다. cargo/docker는 현재 PATH에서 찾지 못했으며 Java는 실행 파일 경로만 확인했다. 정확한 toolchain 검증은 TG gate에 남겼다.
- 성능·메모리·API latency·예측 오차를 측정하지 않았다. 문서의 숫자는 목표·실험 설계 또는 fixture다.
- 프로토타입은 페이지 메모리만 사용한다. 새로고침 시 초기화된다. auth/server save/share/import/optimization/model/3D/admin 게시와 실제 compatibility engine은 미구현이다. 비활성 제어와 한계를 표시했다.
- 보안·접근성·반응형·여러 브라우저 전체 검증 및 production 배포는 후속 단계다.

## 다음 단계

Phase 1 첫 slice: JSON Schema·단위·SpecValue·snapshot 계약→자체 fixture valid/invalid examples→TS/Java 계약 round-trip→최소 web/API/DB 통합 spike. 성공 로그와 버전/lockfile을 남긴 후 catalog read→부품 선택 vertical slice를 구현한다. 권한 확보 전에도 fixture로 correctness 개발은 가능하지만 실제 데이터 공개·수치 예측은 DG gate를 통과해야 한다.

Phase 0 산출물 완료는 실제 서비스 또는 상용 데이터 확보 완료를 의미하지 않는다.
