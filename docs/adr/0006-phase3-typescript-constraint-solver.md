# ADR-0006 — 독립 TypeScript Constraint Solver v1

상태: accepted for local fixture development · 날짜: 2026-11-26 KST

Phase 0 ADR-0001의 Phase 3 Rust/WASM 전환은 설치·성능·conformance 검증 전 계획이었다. 현재 TypeScript CLI는 실제 API/DB/Revision 경계에서 동작한다. 이번 단계는 같은 언어에 CSP·참조 탐색·안전한 bound·Pareto를 구현한다. 추가 언어 도입이 correctness나 현재의 작은 fixture 속도를 개선한다는 증거가 없어 Rust/WASM을 추가하지 않는다. TG-4의 native/WASM parity는 수행한 것으로 기록하지 않는다.

순수 core 모듈은 domain, constraints, solver, power, public engine으로 구분한다. CLI만 filesystem/schema/signal/serialization을 다룬다. HTTP와 DB는 Spring adapter에 남긴다. 별도 solver 서비스나 LLM은 없다.

기존 `evaluate`/`diff`, schema 1.0.0의 Snapshot/Evaluation, 과거 Revision/19개 catalog version은 변경하지 않는다. additive Engine* 계약과 `validate_build`/`optimize` operation을 추가한다. 기존 9개 평가와 확장 v1 rule coverage를 명시적으로 구분한다. 새 결과에 Incomplete를 추가하되 과거 Unknown 저장값은 수정하지 않는다.

정확 탐색은 exhaustive leaf 검증 → backtracking → Forward Checking → fixed/MRV/degree ordering → 단일 비용 목적의 안전한 Branch and Bound다. AC-3와 개별 SKU dominance는 미구현이다. 완성 구성에서만 Pareto dominance를 적용한다. Frontier 저장 한도는 10000, 출력 한도는 100이다. 한도 종료는 최적성 증명이 아니다.

Node 탐색은 cooperative yield/time/node limits를 지원한다. API는 동시 subprocess 2개, queue 최대 2초, subprocess 8초, 탐색 최대 3초/100000 nodes/3 results, 출력 2 MiB다. 취소 endpoint는 일시적 marker를 만들고 CLI가 이를 poll한다. core에는 filesystem 의존성이 없다. marker는 finally에서 삭제한다. SIGINT/SIGTERM도 cooperative cancellation을 요청한다. 프로세스 crash나 API timeout은 API error이며 solver Infeasible로 바꾸지 않는다.

대안인 persistent worker·Rust native·WASM은 향후 실제 catalog·cold-start·메모리·throughput 요구를 측정한 뒤 결정한다. 현 벤치마크는 core steady-state만 비교하며 subprocess 시작 비용을 가리지 않는다. 장기 job queue/재시작 복구/운영 인증은 이번 범위가 아니다.
