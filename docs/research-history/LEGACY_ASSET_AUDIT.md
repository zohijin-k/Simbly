# Simbly 3.0 · Legacy Asset Audit

2026-11-30 KST · 기준: 실제 소스·데이터 파일. 문서에만 있는 기능은 구현으로 세지 않았다.
분류: **Reuse**(수정 없이 사용) · **Reuse-pattern**(설계를 따라 새로 작성) · **Preserve**(보존, 3.0 흐름 밖) · **Not used**.

## 1. 보존 확인 (작업 시작 시 기록 → 종료 시 재검증)

기준선: [`v3/validation/PRESERVATION_BASELINE.json`](../../research/validation/PRESERVATION_BASELINE.json). 모든 값은 `v3/tests/integrity.test.mjs`가 매 실행마다 다시 확인한다.

| 대상 | 값 | 상태 |
|---|---|---|
| rc 소스 fingerprint (`scripts/release-source.mjs`) | `727ae8e4…20b8` | 변경 없음. 3.0은 fingerprint 범위(`apps packages scripts tests datasets/schemas deploy .github` + 루트 설정) 밖의 `v3/`, `docs/v3/`에만 있음 |
| rc.1 / rc.2 / rc.3 아카이브 | `550c0b09…` / `e61222be…` / `636b9829…` | 변경 없음 |
| MacBook Air M2 실측 280회 (`lab/v2/results/measurements-m2-run1/2.json`) | `6acb293f…` / `cfe2ae5f…` | 변경 없음 |
| Galaxy Book3 실측 280회 (`lab/v2/xplat/results/devices/win-20261129-144502Z/session-1/2`) + 원본 zip | `0b8e1809…` / `9f47d3bd…` / zip `2ae2b2f6…` | 변경 없음 |
| 사전 등록 프로토콜 (protocol-v1/v2, xplat-protocol-1 + REGISTRATION) | — | 변경 없음 |
| 모델·분석 결과 (validation-run1/2, cross-hardware, evaluation, diagnostics) | — | 변경 없음 |
| Feasibility Gate (`feasibility-gate.json`, `…reassessment-xplat-1.json`) | NOT PASSED, G5 FAIL (evaluated) | 변경 없음. 테스트가 PASS 재작성을 막음 |
| telemetry-missing 기록 (Windows 세션 2) | reassessment JSON `telemetryDeviation` | 변경 없음. 3.0 registry에도 `deviation`으로 전달 |
| 출시 차단 (DATA-01/02/03, CI-01, STAGE-01, SEC-01/02, LEGAL-01, OPS-01/02, QA-01, REL-03) | `docs/release/RELEASE_BLOCKERS.md` | 변경 없음 |

**기존 릴리스 범위와 3.0 범위의 분리:** 3.0 코드는 `apps/`·`packages/`에 넣지 않았다. 넣으면 rc 소스 fingerprint가 바뀌어 새 후보 버전이 필요하다. 3.0을 제품 코드로 편입하는 일은 별도 결정이다 ([DEVELOPMENT_ROADMAP](DEVELOPMENT_ROADMAP.md) P1).

## 2. 자산별 평가 (파일 단위)

| 자산 | 실제 파일 | 분류 | 3.0에서의 사용 |
|---|---|---|---|
| Discrete Event Simulation Engine | `lab/v2/sim/engine.mjs` (451줄, `simbly-sim-0.1.0`, SHA `19049e62…`) | **Reuse** | `v3/engine/core.mjs`가 그대로 re-export. 렌더 작업의 모델 재현, 타일 수명주기(`frameAt`) |
| Deterministic Replay | 같은 파일의 `canonical`, `fingerprint`(FNV-1a 64) | **Reuse** | 작업 정의·실행 결과·입력 로그·프레임 상태 fingerprint |
| Resource Contention Model | 같은 파일의 `fairSharePolicy`(이질 코어 공평 분배 + 다중 P 속도표 + 대역폭 max-min) | **Reuse (범위 제한)** | 백그라운드 연산 경합. 메모리 스트림 계열은 R2에서 실패했으므로 3.0 작업은 연산형(C 계열)만 사용 |
| Model B 보정 레시피 | `lab/v2/xplat/analysis/models.mjs` (`observe`, `calibrate`, `predictAll`) | **Reuse** | `v3/tools/build-evidence.mjs`가 호출해 R1/R2 파라미터와 시나리오 계열별 오차를 재계산. v2 판정값(2.84%/8.44%, 6.37%/22.84%)을 정확히 재현 (`evidence.test.mjs`) |
| 측정 하네스 | `lab/v2/measure/worker.mjs`, `kernels.mjs` | **Reuse** | `v3/measure/record-tiles.mjs`가 같은 worker를 띄워 타일별 시각을 보존. 브라우저 실제 실행도 같은 `computeKernel` 사용 (checksum 1735417422로 일치 확인) |
| Cross-platform Measurement Kit | `lab/v2/xplat/kit/node/*.mjs`, `kit/windows/*.ps1`, `build-kit.mjs`, `validate-result.mjs` | **Preserve / Reuse-pattern** | 3.0에서 Windows 측정은 하지 않았다. 안전 정지·텔레메트리·manifest 방식을 EVP 기록기의 사전 조건(전원·외부 CPU)에 적용 |
| Constraint Solver | `packages/engine-reference/src/constraints.ts` (562줄), `index.ts` 규칙 레지스트리 | **Preserve** | 실제 부품 호환성은 3.0 범위 밖(가상 사양팩). 실제 부품 연결 단계에서 그대로 호출 |
| Pareto Optimization | `packages/engine-reference/src/solver.ts` (`dominates`, B&B, Pareto) | **Reuse-pattern** | Specification Solver(`v3/engine/solver.mjs`)가 같은 dominance 의미(모든 목적에서 같거나 낫고 하나 이상 엄격히 나음)를 코어 구성 탐색에 적용. 부품 도메인 타입에 묶여 있어 직접 import하지 않음 |
| Revision / Branch | `apps/api/.../BuildService.java` (1,046줄), Flyway `V2__branch_identity.sql`, `V3__studio_metadata.sql` | **Preserve (향후 Extend)** | 3.0 세션은 직렬화 가능한 입력(`session.mjs`)으로 설계해 나중에 Revision snapshot에 저장할 수 있게 했다. 이번에는 브라우저 로컬 저장만 |
| Data Provenance Pipeline | `scripts/hardware-data.mjs`, `verify-data.mjs`, `publish-dataset.mjs`, `datasets/manifests`, `source-registry.json` | **Reuse-pattern** | Evidence Registry가 원본 SHA256 검증, 결정론적 재생성(`--check`), 권리 필드, 사용 범위를 같은 규율로 관리 |
| Geometry Engine | `packages/engine-reference/src/geometry.ts` (608줄), `datasets/geometry` | **Preserve** | 3D 조립 추가 개발 제외. 향후 확장 대상 |
| 3D Assembly UI | `apps/web/app/components/assembly*.tsx` (Three.js) | **Preserve** | 동일 |
| 인증·저장·공유 | `Security.java`, `OidcConfiguration.java`, `OwnerAccess.java`, `ShareApi.java`, Flyway `V6__ownership_and_revision_shares.sql` | **Preserve** | 3.0은 가입을 강제하지 않는다. My Specs는 로컬 저장. 공유가 필요해지면 Revision 공유를 재사용 |
| 디자인 토큰 | `docs/product/DESIGN_SYSTEM.md`, `apps/web/app/style.css`, `prototypes/v2-wireframe/style.css` | **Reuse** | `v3/web/styles.css`가 같은 semantic token(라이트/다크) 사용 |
| Blender CPU 실측 | `datasets/benchmarks/blender-2026-11-25-cpu-v3.*` (CC0 아카이브 기반) | **Not used (검토 완료)** | 사용권은 CC0이지만, 장치별 단일 렌더 점수여서 시간축·동시 실행 조건·가상 사양팩과의 대응이 없다. 실제 제품명 데이터이며 Blender 점수를 다른 지표로 바꾸지 않는 기존 원칙에 따라 3.0 체험에 쓰지 않음 |
| 기존 Studio “Simulation” 모드 | `apps/web/app/components/performance.tsx` | **Preserve** | 측정 분포 조회 기능. 3.0 Studio와 별개 |

## 3. Model B와 G5 실패의 재사용 범위

| 근거 | 내용 | 3.0에서의 결정 |
|---|---|---|
| R1 (M2) Model B | protocol-2 사전 등록 보류 22개 중앙 2.8%, 최대 8.4% **PASS**. C 계열 중앙 6.9%, 최대 8.4% (계열 분할은 사후) | 렌더 작업의 **Modeled** 후보. 단, 3.0 EVP-1 V1 실패로 현재 Unknown으로 강등 |
| R2 (i7-1355U) Model B | xplat-1 사전 등록 중앙 6.4%, 최대 22.8% **FAIL (G5)**. 오차는 메모리 스트림(B)·혼합(D) 계열 −16~−25%. C 계열 사후 분할 중앙 5.7%, 최대 11.0% | 판정을 계열 분할로 우회하지 않는다. R2 모델 출력은 **Unknown**. 측정 조건(C-p8-b0/2/4/8, C-p4-b0/4)은 **Measured**로만 표시 |
| Mac 비율의 다른 기기 전이 (B-ratio-transfer) | 중앙 21.5%, 최대 37.0% (판정 대상 아님) | 사용하지 않음. 예시 사양팩은 “예시”로만 표시 |
| 다른 CPU·데스크톱·GPU·실제 프로그램 | 평가된 적 없음 (`neverConcluded`) | 사양팩의 GPU·저장장치 성능은 Unknown. 구매 사양 주장 없음 |

결론: 3.0은 **측정된 조건의 재생**과 **예시 조건**으로 체험을 만든다. 검증된 모델 추정은 사전 등록 검증을 모두 통과한 경우에만 Modeled로 표시한다. 기존 실패를 PASS로 바꾸지 않았다.
