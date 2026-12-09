# Phase 1 구현 계획

기준일: 2026-11-25 KST. Phase 0의 README, 13개 설계 문서, SOURCES, 보고서, ADR 0001–0003, 14화면 wireframe 및 prototype 코드를 검토했다. 아래 항목은 계획이며 성공 기록이 아니다.

## 검토 결과와 해결할 충돌

- Phase 0는 서버 저장·branch UI를 후속 단계에 배치했지만 이번 요청은 Phase 1의 필수다. 개발 fixture 전용 slice로 앞당기고 인증·공유·운영 출시는 제외한다.
- 가격/길이/전력 단위는 이번 요청의 표시 단위 KRW/mm/W와 Phase 0의 정규 단위 decimal-string KRW/µm/mW/bytes를 adapter에서 변환한다. Unknown/Unsupported/NotApplicable을 보존한다.
- 소켓 통과는 BIOS·CPU support·connector 전체 호환을 뜻하지 않는다. 초기 8개 검사와 fixture PSU 권고만 구현하고 report/UI에 지원 범위를 표시한다.
- 설치된 Node 26.13.1, Java 27, 기존 Maven 3.10.0을 발견했다. Maven은 PATH 밖에 있다. Docker/PostgreSQL 실행 파일은 PATH에 없다. 실제 PostgreSQL 바이너리 기반 로컬 launcher를 검증한다. 정확한 패키지 선택과 변경은 ADR-0004에 기록한다.
- 이 디렉터리는 Git 저장소가 아니다. GitHub 원격 CI 실행 결과를 만들 수 없으며 워크플로우와 로컬 실행 결과를 구분한다.

## 구현 순서와 검증

1. 고정 버전 workspace, JSON Schema 2020-12, TypeScript 계약, 단위 변환, 자체 fixture/manifest/validator. 정상·오류·누락 예시로 계약 검증.
2. IO 없는 TS core, typed 규칙 registry, 결정적 report/hash와 historical diff, stdin/stdout CLI. 경계·복합 오류·Unknown·단위·결정성 단위 테스트.
3. Spring modular monolith + 실제 PostgreSQL, Flyway migrations, seed, relational FK/unique/index, append-only snapshot, 트랜잭션/CAS. DB rollback/직접 mutation/동시성 테스트.
4. Phase 0 /api/v1/catalog, evaluations, builds, revisions, branches와 필요한 GET/diff endpoint. 서버 catalog resolve와 core CLI를 연결. request/error/paging/404/409 검증.
5. Next Studio의 좌측 navigation·중앙 builder/selector/history/diff·우측 Inspector. stale response 방지, draft 보존, 저장/branch/revision 비교. 미구현 메뉴 비활성.
6. 실제 browser→Next proxy→Spring→PostgreSQL→engine E2E. A 정상/재시작, B socket 오류/해소, C Unknown, D branch 원본 보존·가격 차이, E 저장 장애/rollback/재시도 검증.
7. format/lint/typecheck/build/unit/integration/contract/E2E, 실행 가이드·API 문서·CI와 사실 기반 보고서.

## 완료 조건

빈 scaffolding은 완료가 아니다. 부품 조회→선택→평가→저장→revision→branch→diff가 실제 DB와 연결되어야 한다. 불변 revision과 고정 평가 context, 참조 오류 거부, optimistic conflict, 장애 rollback, fixture 표시, 지원 범위가 검증되어야 한다. 각 실행 명령·결과·제약은 PHASE_1_REPORT에 기록한다. 원격 CI/운영 배포/Rust conformance/실데이터 구매 보장은 완료로 주장하지 않는다.
