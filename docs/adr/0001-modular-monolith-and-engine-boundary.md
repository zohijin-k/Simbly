# ADR-0001 — Modular monolith와 엔진 경계

상태: accepted for planning · 날짜: 2026-11-25 KST

배경: 1인 프로젝트에서 Java application과 독립 Rust 엔진을 유지하되 불필요한 서비스 운영·여러 언어의 중복 도메인 구현을 줄여야 한다.

결정: web/API/Postgres 배포, API 내부 catalog/build/evaluation/import modules, 순수 engine port. Phase 1–2 TS reference preview, Phase 3 단일 Rust core crate+native CLI+얇은 WASM adapter. conformance 이후 reference runtime 제거. CLI는 고정 인자·stdin/stdout JSON·bounded process로 API와 연결한다. 실제 설치 버전은 Phase 1 spike와 lockfiles로 고정한다.

대안: Rust부터 전체 구현(초기 통합 비용), Java/TS에 별도 규칙 유지(정확성 불일치), JNI(빌드·메모리 경계 복잡), 별도 solver service(운영·네트워크 비용), 브라우저만(서버 권한/공유 평가 신뢰 불가).

대가: 과도기 계약 일치 검증과 subprocess 비용이 있다. cold start·직렬화·timeout·동시성·native/WASM parity를 TG-4로 측정한다. correctness가 깨지면 제품 공개를 막는다.

재검토: CLI 시작 비용이 목표를 방해하거나 throughput·장기 job·플랫폼 요구가 확인될 때 persistent worker/JNI/embedded WASM을 실험하고 별도 ADR로 변경한다. Redis/마이크로서비스는 측정 근거 전 도입하지 않는다.
