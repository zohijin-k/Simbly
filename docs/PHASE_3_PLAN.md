# Phase 3 구현 계획

기준일: 2026-11-26 KST. 기존 Phase 0–2 보고서, ADR 0001–0005, domain/architecture/engine/data 문서, 계약·fixture·core·제품 테스트를 검토했다. 저장소는 Git 초기화 전 상태다.

## 기준과 설계

현재 실행 경계는 Next → Spring/JDBC/PostgreSQL → bounded Node CLI → 순수 TypeScript core다. 기존 evaluate/diff 계약과 불변 Revision을 보존하고 같은 core 패키지에 v1 constraint/search/power API를 추가한다. Rust/WASM은 실제 이점과 conformance 근거가 없어 추가하지 않는다(ADR-0006).

8개 category 변수, GPU는 명시적 iGPU 구성에서만 생략 가능하다. Memory/Storage는 같은 SKU의 유한 수량만 지원한다. 다른 SKU 혼합·장착 위치 탐색·멀티 GPU는 미지원이다. 새로운 규칙은 명시적 fixture evidence만 사용하며 기존 fixture에 없는 사양은 Unknown이다.

## 실행 순서

1. 기준 core/contract 27, API 17, E2E 15, prototype 7 실행·로그 확보.
2. domain/registry/evidence, unary/binary/global 규칙과 partial/complete 의미 구현.
3. 모든 leaf를 검증하는 exhaustive와 greedy 기준 구현.
4. backtracking → forward checking → MRV/degree → 안전한 cost bound 구현. 동일 validator 외에 독립 수식 oracle로 교차 검증.
5. 방향이 명시된 목적과 전체 구성 Pareto, unknown 정책, 실제 카운터·time/node/cancel 구현.
6. 독립 CLI·결정적 synthetic generator·반복 benchmark 및 raw JSON/CSV/차트 생성.
7. 기존 Optimize에 실제 서버 엔진 연결, 후보 inspect/compare/new build/branch 저장. 원본 자동 적용 없음.
8. property/differential/failure/API/E2E/반응형/다크 회귀·빌드·문서·데이터 gate 갱신.

## 주요 위험과 대응

- 잘못된 pruning: definite violation만 partial pruning, remaining-domain 최소 가격 합만 bound, complete Pareto만 dominance. exhaustive 대비 확인한다.
- 데이터 부족과 infeasible 혼동: strict의 검증 불가 leaf를 기록하고 InsufficientData/coverageIncomplete로 구분한다.
- 시간/노드 제한을 최적이라고 표현: 종료 이유·proof scope·frontier completeness를 별도 반환한다. greedy 실패는 infeasible 증명이 아니다.
- UI/server 차단: Node subprocess에 짧은 engine deadline, 기존 동시성/외부 timeout, cooperative cancellation API 및 CLI signal. API 실행 취소는 별도 job cancel 경로로 process에 전달한다.
- BIOS/connector/geometry 일반화: 공급자별 비교를 발명하지 않고 명시적 support membership·native connector count·설정별 envelope만 지원한다.
- 전력 오도: TDP/limit/recommended PSU는 합산하지 않는다. 같은 방법의 DC 범위만 subtotal로 계산하고 누락·방법을 반환한다.
- 벤치마크 과장: synthetic 전용, warmup/repeats/environment/limits 기록, 불완전 run은 gap/최적성으로 꾸미지 않는다.

완료 증거와 한계는 PHASE_3_REPORT에 실제 실행 후 기록한다.
