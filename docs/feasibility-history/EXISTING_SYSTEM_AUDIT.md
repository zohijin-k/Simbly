# Simbly 2.0 · Existing System Audit

2026-11-29 KST · 기준 후보 **0.2.0-rc.3 (공개 출시 Blocked)** · 감사 방법: 실제 소스·테스트·데이터 파일 확인.
설계 문서에만 있는 기능은 구현으로 세지 않았다.

## 1. 보존 확인

| 대상 | 확인 결과 |
|---|---|
| rc.3 아카이브 | `.runtime/releases/simbly-0.2.0-rc.3.tar.gz` SHA256 `636b9829…2fb2a` — Phase 7 기록과 일치 |
| rc.1 / rc.2 | 아카이브와 `.sha256` sidecar 그대로 존재. 수정하지 않음 |
| 소스 fingerprint | 작업 시작 시 `scripts/release-source.mjs` 재계산 `727ae8e4…20b8` = rc.3 기록 |
| v2 작업 위치 | `lab/v2/`, `prototypes/v2-wireframe/`, `docs/v2/`. 모두 fingerprint 범위(`apps packages scripts tests datasets/schemas deploy .github` + 루트 설정 파일) **밖**. rc.3 소스 바인딩과 release gate 결과에 영향 없음 |
| 기존 테스트·데이터 | 수정·삭제하지 않음. `package.json` 스크립트도 바꾸지 않음 |
| 출시 차단 항목 | [Release Blocker Register](https://github.com/zohijin-k/Simbly/blob/archive/pc-platform/docs/release/RELEASE_BLOCKERS.md)의 DATA-01/02/03, CI-01, STAGE-01, SEC-01/02, LEGAL-01, OPS-01/02, QA-01, REL-03 모두 **유지** |

## 2. 실제 구현 목록 (코드 기준)

| 영역 | 실제 위치 | 규모 | 실제 동작 |
|---|---|---|---|
| 제약조건 엔진 | `packages/engine-reference/src/constraints.ts` | 562줄 | 규칙 레지스트리, Unary/Binary/Global 규칙, Known/Unknown 구분, `constraints-1.0.0` |
| 조합 최적화 Solver | `solver.ts` | 948줄 | exhaustive, backtracking, forward checking, MRV/degree, 단일 비용 B&B, Pareto |
| 전력 범위 | `power.ts` | 111줄 | 동일 방법 DC 범위 합. 전기·열 시뮬레이션 아님 |
| 실측 성능 | `performance.ts` | 278줄 | Blender 측정 집계, 동일 조건 비교. **예측 모델 없음 (`predictionModel: null`)** |
| Geometry | `geometry.ts` | 608줄 | 정수 µm AABB, 직교 회전, clearance, broad phase |
| CLI | `cli.ts` | 204줄 | JSON operation 입출력 |
| API | `apps/api` (Spring Boot, Java 21) | 21 main 파일 / 약 3.6k줄 | 빌드·Revision·Branch·카탈로그·최적화·공유·계정·geometry·performance 41 endpoint, Flyway V1–V6 |
| Web | `apps/web` (Next/React) | `page.tsx` 2,686줄 + 컴포넌트 9개 | Home/Studio/Explore/My Builds/Guide. Studio 모드: Inspector, Optimize, Assembly, Simulation(아래 주의), What-if |
| 데이터 | `datasets/` | — | fixture 19 SKU, synthetic 9종, RealUnverified 97부품, Blender CPU 2,627측정/23프로파일/18CPU, production manifest **0부품** |
| 테스트 | `tests/`, `apps/api/src/test` | — | Phase 7 기록 기준 제품 169 + 프로토타입 7 통과 (이번 작업에서 재실행하지 않음, 수정도 하지 않음) |

**주의 — 기존 “Simulation” 모드.** `page.tsx`의 `mode === "simulation"`은 `PerformancePanel`을 렌더한다.
이 패널은 저장된 Blender 측정 분포를 장치별로 **조회·비교**한다. 시간 진행, 작업 대기열, 자원 경쟁, 이벤트가 없다.
Simbly 2.0이 말하는 시뮬레이션은 기존 코드에 **존재하지 않는다.** 2.0에서 이 이름을 그대로 쓰면 혼동을 만든다.

## 3. 분류

분류 정의: **Reuse** 그대로 사용 · **Refactor** 구조 변경 후 사용 · **Extend** 새 기능의 기반으로 확장 ·
**Deprioritize** 보존하되 핵심 흐름에서 제외 · **Replace** 2.0 목적에 맞지 않아 새 구현으로 대체 (기존 코드는 삭제하지 않음).

| 기존 구현 | 분류 | 근거 | 2.0에서의 역할 |
|---|---|---|---|
| 계약 schema·Known/Unknown/Unsupported 의미 (`datasets/schemas`, `generated.ts`) | **Reuse** | 데이터 무결성 원칙과 정확히 일치 | 시뮬레이션 근거 표시(Measured/Synthetic/Unsupported)의 기준 어휘 |
| 제약조건 엔진 | **Reuse** | 호환성은 시뮬레이션과 독립된 검증 | Build·Compare의 “호환성” 열. 실제 부품 연결 시 그대로 호출 |
| Solver (B&B, Pareto) | **Deprioritize** | 견적 최적화는 2.0 핵심 흐름이 아님. 단 정확성 증거는 유효 | 향후 “환경에 맞는 초기 구성” 후보 생성기로 재검토 (시뮬레이션 평가를 목적함수로 쓰려면 별도 검증 필요) |
| 불변 Revision / Branch / 동시성 보호 (`BuildService`, V2–V3) | **Extend** | Experiment = 기준 보존 + 분기의 정확한 선행 구현 | Experiment/Compare의 저장 모델. Revision에 환경·시나리오·엔진 버전·trace 지문 추가 필요 |
| Revision diff (`index.ts diff`, `/builds/{id}/diff`) | **Extend** | 부품 변경 비교 존재 | Compare의 “부품·비용 변경” 부분 |
| 실측 성능 집계 (`performance.ts`) | **Refactor** | 측정 조건 키·표본 수·비교 거부 규칙은 유효. 하지만 장치 단독 분포라 시간 모델 입력이 아님 | 측정 데이터 계층(조건 키, 최소 표본, 비교 가능성 판정)을 시뮬레이션 보정 데이터에도 적용 |
| Studio “Simulation” 모드 (`PerformancePanel`) | **Replace** | 이름과 달리 조회 기능 | 2.0 Simulate 화면으로 대체. 패널은 “실측 근거” 보조 카드로 이동 가능 |
| 전력 범위 (`power.ts`) | **Reuse** | 정직한 범위 계산, 시뮬레이션과 무관 | Final Build의 확인 항목 |
| Geometry Engine | **Deprioritize** | 정확하지만 2.0 핵심 질문(작동 경험)과 무관. 사용자 요구대로 삭제하지 않음 | 3D 확장 단계에서 Visualization Adapter의 공간 레이어 |
| 3D Assembly (`assembly*.tsx`, Three.js) | **Deprioritize** | 표시 전용. 핵심 흐름에서 분리 | 추후 같은 시뮬레이션 상태를 3D로 표현하는 렌더러 후보 |
| 데이터 파이프라인 (SHA, manifest, import/rollback) | **Reuse** | 데이터 전략의 무결성 요구 그대로 | 측정 데이터셋·하드웨어 프로필 발행에 동일 절차 적용 |
| 출처 검토·사용권 감사 | **Reuse** | 2.0도 같은 차단 상태 | DATA_STRATEGY의 데이터 유형 판정 근거 |
| OIDC·소유권·공유·게스트 이전 | **Reuse** | 제품 방향과 무관하게 필요 | 실험·결과 공유 |
| Explore / Selector / Inspector UI | **Refactor** | 전문가용 사양 중심 UI | Build 화면의 부품 교체·역할 설명으로 재구성 (입문자 언어) |
| Optimize UI | **Deprioritize** | 견적 최적화 중심 | 고급 기능으로 이동 |
| Guide / Landing | **Replace** | 견적 서비스 메시지 | “Test-drive your PC” 메시지와 지원 범위 설명 |
| Phase 0 와이어프레임 | **Reuse (보존)** | 이력 자료 | 2.0 와이어프레임은 별도 디렉터리 |
| 내부 Blender CPU 프로파일 | **Extend (분석용)** | 단일 처리량의 계열 내 전이 근거를 제공 (아래 Feasibility 참조) | 동시 실행 파라미터가 없어 시뮬레이션 보정에는 불충분 |

## 4. 2.0 신규로 필요한 것 (기존에 없음)

| 신규 | 이번 작업 상태 |
|---|---|
| 시간 기반 자원 시뮬레이션 엔진 | `lab/v2/sim/engine.mjs` 프로토타입 (실험실 코드, 제품 미편입) |
| 하드웨어 동시 실행 파라미터 (P/E 속도, DVFS, 대역폭) | 개발 Mac 1대 실측 보정만 존재 |
| Workload 모델 (프로그램 → 자원 수요) | 자체 커널 3종만. 실제 프로그램 매핑 없음 |
| 측정 하네스 | `lab/v2/measure/` |
| 2D 시각화 adapter | `frameAt()` + 와이어프레임 SVG |
| Experiment 저장 모델 (환경·시나리오·trace 지문) | 미구현 (와이어프레임 메모리 상태만) |

## 5. 결론

기존 시스템은 **데이터 무결성, 호환성 검증, 불변 실험 분기**에서 2.0의 기반이 된다.
2.0의 핵심인 **시간 기반 시뮬레이션과 그 보정 데이터는 기존에 없다.** 따라서 2.0의 성립 여부는 기존 자산이 아니라
새 시뮬레이션의 근거 확보 가능성에 달려 있다 → [FEASIBILITY_REPORT](FEASIBILITY_REPORT.md).
