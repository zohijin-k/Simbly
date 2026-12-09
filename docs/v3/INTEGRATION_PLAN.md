# Simbly 3.0 · 기존 제품(Next/Spring) 통합 계획

2026-11-30 KST · Phase 5 · **설계만 했다.** 실제 편입, `apps/`·`packages/`·`scripts/` 변경, 새 릴리스 후보 생성은 별도 승인 전까지 하지 않는다. `apps/` 등을 바꾸면 0.2.0-rc 소스 fingerprint가 바뀌므로, 편입은 새 후보(0.3.0-rc.x) 절차로만 한다.

함께 읽을 문서: [LEGACY_ASSET_AUDIT](LEGACY_ASSET_AUDIT.md)(파일별 재사용 평가), [DEVELOPMENT_ROADMAP](DEVELOPMENT_ROADMAP.md) §2(P1–P3 순서). 이 문서는 그 위에 Phase 5에서 확인한 구조와 재사용 방법을 더한다.

## 1. 현재 구조 (확인한 사실)

| 영역 | 기존 제품 (2.x) | v3 프로토타입 |
|---|---|---|
| 웹 | Next 16.4.6 · React 19.3 · 단일 페이지(`app/page.tsx` 2,686줄)에서 `useState`로 화면 전환. 라우트는 `/`, `/shared/[token]`, `/legal/[page]` | 의존성 없는 vanilla JS, 해시 라우팅(Starter·Simulations·Studio·Compare·My Specs·Study) |
| API | Spring Boot 3.5.16 · Java 21 · 패키지 `dev.simbly` 하나(모듈형 모놀리스) · JDBC + Flyway V1–V6 · Postgres | 로컬 Node 서버(`v3/server.mjs`, loopback, 허용 경로만) |
| 인증 | 서버 세션 쿠키(HttpOnly, SameSite=Lax, 30분) + 세션 CSRF. OIDC는 선택(기본 꺼짐). 비로그인은 `guest:<uuid>`, 로그인 시 `POST /api/v1/auth/migrate`로 이전 | 없음(브라우저 localStorage) |
| 저장·버전 | `builds` / `build_branches` / `build_revisions`(불변 snapshot jsonb, content_hash, parent) / `revision_workspaces`(불변 트리거) | My Specs: 목표 목록(localStorage), JSON 내보내기 |
| 공유 | `build_shares`(토큰 해시만 저장, 30일 만료, 취소 가능, 리비전 1개 고정), `GET /shared/{token}`, `POST /shared/{token}/duplicate` | 없음 |
| 엔진 | `packages/engine-reference`(부품 도메인, tsc 빌드) ← `EnginePort`가 요청마다 Node CLI 실행 | `v3/engine`(브라우저·Node 공용 ESM, DOM 없음) |

**제약:** 기존 리비전은 부품 카탈로그에 묶여 있다(`revision_components` → `component_versions` 외래키, 생성 시 `engine.evaluate` 실행). v3 성능 목표 문서를 그대로 넣을 수 없다.

## 2. 재사용 설계

| 기능 | 재사용 대상 | v3에서의 쓰임 | 바꿀 점 |
|---|---|---|---|
| 인증 | `Security.java`, `OidcConfiguration.java`, `OwnerAccess.java`, `AccountApi.java` | 그대로. 비로그인 사용자는 guest 세션으로 My Specs를 쓰고, 로그인 시 기존 migrate 경로로 이전 | 없음 |
| 저장 | 리비전 패턴(불변 snapshot + content_hash + parent, 삭제 대신 보관) | 새 테이블 `spec_documents` / `spec_revisions`(snapshot = 목표 목록 + 엔진 버전 + 근거 레지스트리 SHA). 부품 외래키 없음 | Flyway V7(새 테이블만, 기존 테이블 변경 없음) |
| Revision/Branch | `build_branches`의 base/head 모델, diff 엔드포인트 구조 | “목표 A안 / B안” 브랜치, 리비전 간 목표 diff | `BuildService`를 복제하지 않고 문서 종류 무관한 작은 서비스로 분리 |
| 공유 | `build_shares` 설계(해시 토큰·만료·취소·복제), `/shared/[token]` 페이지 | My Specs 리비전 1개를 읽기 전용으로 공유. 공유 화면도 “구매용 사양 명세서가 아닙니다”와 근거 등급을 그대로 표시 | 공유 대상 테이블을 `spec_revisions`로 |
| 클라이언트 | `app/api.ts`(CSRF·Idempotency-Key), 디자인 토큰 `style.css` | v3 화면 포팅 시 그대로 | — |
| 엔진 | 패턴만(tsc 빌드, 스키마 → 타입 생성) | `v3/engine`을 `packages/experience-engine`(TS)으로 옮기고 계약 스키마 추가. **브라우저에서 실행**하므로 `EnginePort` 경유 불필요 | 서버는 저장 시 엔진 버전·레지스트리 SHA만 검증 |
| 측정 데이터 | — | `v3/data/evidence/registry.json`과 원본은 정적 자산으로 배포. 서버 DB에 넣지 않음(원본 SHA 검증이 깨지지 않게) | — |

## 3. 통합 대상과 제거(동결) 대상

**통합:** Starter, Simulations, Studio(프레임·TypeScript 빌드·타일 렌더), Compare, My Specs, Spec Packs, Evidence Registry, Spec Intelligence(3계층·목표 기반 고르기·추천 차단), 인증·저장·공유·리비전.

**동결 후 제거 후보** (v3가 제품이 될 때, 각각 별도 승인):

| 모듈 | 이유 |
|---|---|
| 부품 카탈로그·가격 (`component_*`, `price_observations`, `catalog_imports`, `/catalog*`, `DataApi`, `scripts/hardware-data.mjs`) | 이번 단계 범위 밖(실제 부품 카탈로그·실시간 가격 금지). DATA-01/02/03 차단 조건의 원인 |
| 3D 조립·형상 (`assembly*.tsx`, three.js, `GeometryApi`) | 3D 조립 기능 개발 금지. 감사 문서에서 추가 개발 없음으로 분류 |
| 부품 최적화·제약 풀이 (`OptimizerApi`, `optimizer.tsx`, `parts.tsx`) | 범용 하드웨어 성능 예측을 하지 않는다. 나중에 실제 부품 연결 시 재검토(보존) |
| 기존 “Simulation” 모드 (`performance.tsx`) | v3 시뮬레이션과 다른 개념. SCOPE-01 |
| `EnginePort` 프로세스-요청 브리지 | v3 엔진은 브라우저에서 실행 |

제거는 코드 삭제가 아니라 먼저 기능 플래그로 숨기고, rc.1–rc.3 보존본과 마이그레이션 기록은 그대로 둔다.

## 4. 순서 (승인 단위)

1. **P1 엔진 패키지화** — `packages/experience-engine` + 계약 스키마. v3 단위 테스트 전체를 그 패키지에서 다시 통과. 새 후보 번호 필요.
2. **P2 화면 포팅** — `app/page.tsx`의 단일 상태 전환 대신 App Router 경로(`/`, `/studio/[sim]`, `/compare/[sim]`, `/my-specs`). v3 E2E 24개를 Next 대상으로 옮김.
3. **P3 저장·공유** — Flyway V7, `spec_documents`/`spec_revisions`/공유 테이블, guest → 계정 이전 재사용.
4. **P4 동결** — 3절 모듈을 플래그로 숨김. 공개 출시 차단 조건 재평가.

## 5. 통합 후에도 남는 출시 차단 조건

부품 카탈로그를 빼면 DATA-01/02/03과 REL-03의 원인은 사라진다(재평가 필요). 호스팅하는 한 그대로 남는 것: CI-01, STAGE-01, SEC-01, SEC-02, LEGAL-01, OPS-01, OPS-02, QA-01. v3 자체의 차단 조건(G5 FAIL, 실측 기기 2대, UV-1 미실시 등)은 [PHASE_5_REPORT](PHASE_5_REPORT.md) §12에 있다.

## 6. 2026-12-01 · Service Phase 2/3 격리된 통합 준비

이번 요청으로 `v3/integration/`에 다음 준비 코드를 추가했다. 기존 Next/Spring 앱과 DB는 바꾸지 않았다. 이 절이 첫 문장의 ‘설계만’ 상태를 **격리된 준비 구현까지** 갱신한다. 실제 편입은 여전히 완료가 아니다.

- `configuration-import.schema.json`: 실행 중인 API와 분리한 import 초안 계약. 구매 추천 null, 임의 owner 필드 거부.
- `configuration-adapter.mjs`: 불변 작업 스냅샷 복사, 안정적인 키 순서의 SHA-256, 부모 ID 보존, 중복 import 분류, 손상 입력 원본 격리, 쓰기 없는 dry-run.
- `configuration-storage.DRAFT.sql`: 별도 구성 문서와 보관 상태를 나눈 DDL 초안. Flyway 이름·경로에 넣지 않았고 실행하지 않았다.
- `configuration-integration.test.mjs`: 스키마, 해시, 불변성, 멱등 분류, 격리, owner 주장·구매 추천 거부, 기존 PC 리비전으로의 잘못된 변환 차단 검증.

`BuildRevision.snapshot`은 BOM과 evaluation을 요구한다. MacBook 기록을 가짜 부품 ID나 가짜 평가로 채우지 않는다. 서버 통합 때 owner는 세션에서 결정하고, 기존 `OwnerAccess`·CSRF·guest 이전·리비전 불변 패턴을 재사용한다. 서버가 계약과 해시를 다시 검증하고, 부모 소유권·동시 편집·중복 처리·크기 제한·트랜잭션·복구를 갖춘 전용 경계를 구현해야 한다. 로컬 parent ID를 검증 없이 DB 외래키로 신뢰하지 않는다.

기존 `apps/`, `packages/`, 루트 `scripts/`, 계약과 rc 소스 fingerprint 대상은 이번 적용에서 제외했다. 실제 포팅·새 DB 마이그레이션·공유·계정 이전·새 후보 생성은 하지 않았다.
