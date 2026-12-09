# DEVELOPMENT_ROADMAP — 단계별 계획과 완료 조건

상태: 계획 · 기준일: 2026-11-25 KST

## 실행 원칙

이번 작업은 Phase 0이다. 후속 구현·외부 계정 연결·유료 서비스·배포는 실행하지 않았다. 아래 순서로 작은 vertical slice를 구현하고 매번 코드·테스트·검토·문서·실행 증거를 남긴다. 문서가 있다는 이유로 제품 Phase가 완료되지 않는다. 일정은 1인 개발 기준으로 재산정하며 확정 출시일을 약속하지 않는다.

```text
Phase 0 설계/권한 조사
  → Phase 1 계약/기술 spike/fixture
  → Phase 2 Builder vertical slice
  → Phase 3 독립 엔진/solver 검증
  → Phase 4 branch/diff/근거 기반 분석 → MVP
  → Phase 5 규격 geometry/assembly
  → Phase 6 권한/실데이터/운영 → Public Beta
  → Phase 7 검증/피드백/실험 문서 → Flagship

병렬 의존성(작업 순서의 뜻, 에이전트 위임 지시 아님):
데이터 권한 확보 DG-1~3 → 실제 카탈로그 공개
측정 DG-4 → exact lookup → 예측 평가 DG-5 → 성능 최적화
```

## Phase 0 — Planning & Feasibility

진입: master request·저장소 확인. 수행: 제품 정의, 경쟁 서비스 공개 기능 검토, 자료/권한 타당성, 기술 문서의 버전 제약, IA/flow/screen/wireframe, domain/engine, 테스트/리스크/후속 게이트.

완료 기준: 요청한 13개 문서 존재, 핵심 요구사항 추적, 설계/실측 구분, 출처와 접근 실패 기록, 데이터 blocker·기술 전제 명시, 모든 주요 화면의 구조 검토 가능. optional 프로토타입은 실제 제품과 분리하고 fixture를 표시한다. 현재 수행 증거는 [PHASE_0_REPORT](../PHASE_0_REPORT.md) 참조.

미해결을 남길 수 있는 범위: 사용권 승인·장비 확보·유저 테스트·전체 스택 실제 통합은 후속 gate로 명시한다. 이 미해결을 Phase 0 완료와 함께 숨기지 않는다.

## Phase 1 — Foundation

진입: Phase 0 계약 기준선. 작업 순서:

1. 버전 후보 spike: Web build/worker/IndexedDB, Java+DB+Flyway+Security deny/allow. 공식 문서와 registry peer dependency·보안 상태 확인 후 lockfiles/toolchain을 고정한다.
2. datasets/schemas에 SpecValue/Money/Component/Snapshot/RuleResult/Evaluation/manifest 계약과 valid/invalid examples 작성. 동일 JSON을 TS/Java에서 round-trip.
3. 자체 가상 SKU fixture, source registry와 fixture production 차단. unit/schema/property tests부터 작성한다.
4. API catalog read→web table→선택 draft 한 slice. 최소 DB migration과 OpenAPI, 공통 UI tokens/table/dialog/error state.
5. CI에서 schema/typecheck/unit/migration/build, dependency/secret 검사. 실제로 쓰는 폴더만 생성한다.

종료: TG-1–3 통과 로그, clean DB upgrade 확인, schema validation과 fixture separation, basic API integration, 재현 가능한 로컬 실행 문서. 데이터 권한 없이도 fixture로 통과 가능. 아직 구매 판단용 production으로 공개하지 않는다.

## Phase 2 — Build Studio

진입: 고정 schema와 fixture. 작업: 9종 부품 행·search/filter/sort/compare·selector·lock·가격 부분합/예산·기본 Inspector·local save/export/import·게스트 restore·설명 가능한 기본 9개 규칙.

검증: SC-01/02/03/05, malformed import, callback 응답 역전, offline/quota 실패, modal keyboard, 새로고침·모드 이동 상태 유지. 아직 구현하지 않은 9개 규칙은 Unknown+coverage, 가짜 Compatible 없음.

종료: 사용자가 게스트로 구성→충돌 근거 확인→부품 교체→저장→새로고침→JSON 복구를 완료한다. 핵심 도메인 로직은 component 밖 reference library에 존재하고 latency는 실제 protocol로 기록한다. 사용자별 계정 저장은 이 단계에 없다.

## Phase 3 — Core Engine

진입: schema/reference scenario suite. 작업: 단일 core crate·CLI·WASM adapter, 나머지 전기적/논리 규칙, exhaustive/greedy baseline→candidate filtering/propagation/MRV/backtracking→budget/안전한 bound pruning→Pareto, server bounded process integration.

검증: TG-4, 작은 완전 탐색과 결과 집합·최적값 일치, 잠금·예산·unknown 불변, 동일 fixture native/WASM 결과, timeout/crash/cancel/메모리, 서버 프로세스 overhead와 탐색 benchmark. 가능한 최소 비용/사양 목적을 먼저 지원한다.

종료: 모든 mandatory constraint를 통과한 후보만 반환, 보장 범위·종료 원인·통계 출력, 독립 CLI 실행 문서, reference를 runtime에서 제거(계약 fixture/oracle는 유지). 검증된 성능 데이터가 없다면 성능 목적은 Unsupported. geometry 규칙이 Phase 5까지 Unknown인 구성은 완전한 유효 후보로 반환하지 않고 InsufficientData로 남긴다. Phase 3 correctness는 모든 필수 치수 근거를 명시한 fixture에서도 검증한다.

## Phase 4 — Simulation & What-if / MVP

진입: 독립 core 계약/평가. 작업: immutable revisions·branch graph/timeline·multi-part diff·rename/duplicate/delete/restore/apply·충돌·lock protection, 가격 공통 재평가/과거 비교, 근거별 power, exact measured lookup/지원 조건 UI.

DG-4가 없으면 FPS 없는 Simulation+지원 안내를 완성한다. DG-5가 있을 때만 prediction/성능 최적화 도입. 예측 성능을 MVP 완료 조건으로 위조하지 않는다.

종료: SC-04/06/07, 원본 변경 후 base 불변, restore/apply 새 revision, 비교 조건 다르면 NotComparable, 지원 범위 밖 수치 없음, 비용/전력 미확인 상태 보존. fixture 기반 **내부 MVP** 실행·review·문서 완료. 실데이터 공개는 DG-1–3 별도다.

## Phase 5 — Virtual Assembly

진입: unit·placement·mount contract 및 자료 범위. 작업: geometry kernel, 규격 primitive, 장착점·AABB/OBB·clearance, front radiator conditional envelope·RAM clearance, renderer(Three/Fiber) lazy loading·orbit/pan/zoom/exploded/highlight/visibility/dimensions.

검증: SC-10, 치수 경계 equality/±1µm, 허용 접촉·미모델링·conservative false positive, exploded가 물리 결과에 영향 없음, WebGL/context loss fallback, GPU memory disposal.

종료: 정확 수치 rule/근사 collision/미확인을 구분, 2D 대안, geometry 독립 unit/property tests와 렌더 상태 수동 검토. CFD·제조사별 상세 mesh는 제외한다.

## Phase 6 — Production Readiness / Public Beta

진입: 기능이 검증된 내부 MVP+assembly, 공개할 dataset의 DG-1–3. 작업: 운영용 admin import/source/correction/rules/audit, 계정·guest migration·server save/share·권한, schema compatibility·보안·접근성·반응형·실패 복구, 환경별 secrets·Docker images·DB backup/restore·migrations·traces/alerts·배포 문서.

검증: SC-08/09, API 소유권/IDOR/CSRF/token revoke, import 공격·source rights publication, 부하와 rate limit, 장애/저장 실패 복구, backup restore rehearsal, WCAG 점검. 실제 배포 대상·예산·공개 범위·약관은 배포 시점에 구체화한다.

종료: 승인된 실제 카탈로그 범위와 가격 날짜 공개, 보안 중요 결함 0, 운영 체크 통과, rollback/restore 실행 증거. 권한이 없으면 Public Beta 명칭·구매 판단용 공개를 보류하고 Demo 배포만 별도 검토한다. 실제 공개 배포는 그때 사용자 권한/지시 범위에서 수행한다.

## Phase 7 — Flagship Release

진입: 운영 가능한 beta와 실제 피드백. 작업: 5명 이상 핵심 과제 관찰, 버그/흐름 보완, 알고리즘 비교 결과·환경·한계 문서, model 평가(출시할 경우), 데이터 정정 루프, 기술 설명과 시연 시나리오, 정식 release notes.

종료: 요구사항 verified/released 상태와 traceability, user issues triage, 재현 가능한 실험 산출물, 측정하지 않은 홍보 수치 없음. 성능 모델을 출시하지 않았다면 그 이유/지원 범위가 명시된 상태로 release 범위를 확정한다. 미지원 상태 UI의 구현과 기능 자체의 구현을 구분해서 보고한다.

## 매 단계 보고 형식

```text
완료된 작업: 요구사항 ID와 실제 실행 기능
생성/변경 파일: 경로·역할
주요 결정: ADR ID와 이유/대안
검증: 명령·환경·입력/version·결과/실패
문제/제약: 데이터·권한·외부 의존·미지원
다음 단계: 가장 작은 slice와 진입 gate
```

실패한 테스트는 삭제하거나 success로 바꾸지 않고 원인·회귀 사례와 함께 해결한다. 범위·의존성이 달라지면 이 문서와 관련 PRD/테스트/ADR을 함께 수정한다.
