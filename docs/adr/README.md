# 설계 결정 기록

기준일: 2026-11-25 KST. `accepted for planning`은 Phase 0 설계 기준이며 실제 스택·성능 검증이 끝났다는 뜻이 아니다.

| ADR | 결정 | 상태 |
| --- | --- | --- |
| [0001](0001-modular-monolith-and-engine-boundary.md) | modular monolith + 독립 core, 단계적 Rust/native/WASM | accepted for planning, TG-4 검증 전 |
| [0002](0002-versioned-evidence-and-data-gates.md) | field evidence·권한 gate·fixture 분리·불변 snapshot | accepted for planning |
| [0003](0003-workspace-and-mvp-boundaries.md) | 게스트 작업 공간·분기 중심 MVP·데이터 종속 분석 | accepted for planning |

변경 시 배경·선택·대안·대가·검증·재검토 조건을 남긴다. 중요한 결정을 조용히 변경하거나 미검증 기술을 운영 확정으로 바꾸지 않는다.

Phase 1 구현 결정: [ADR-0004 — 실행 스택과 Fixture vertical slice](0004-phase1-executable-fixture-slice.md). 기존 후보 버전, 서버 저장 단계, engine adapter 및 JDBC 선택의 조정 근거를 기록한다.

- [ADR-0005 — Phase 2 Studio 작업 공간과 이력 보존 정책](0005-phase2-studio-workspace.md)

- [ADR-0006 — Phase 3 TypeScript constraint solver와 runtime 경계](0006-phase3-typescript-constraint-solver.md)

- [ADR-0007 — 실제 출처 데이터·가격과 조건별 실측 프로파일](0007-phase4-sourced-data-and-empirical-profiles.md)

- [0008 — Versioned Geometry and display-only assembly](0008-versioned-geometry-and-display-only-assembly.md)

- [ADR-0009 · Secure release boundary and OIDC](0009-production-boundaries-and-oidc.md)
