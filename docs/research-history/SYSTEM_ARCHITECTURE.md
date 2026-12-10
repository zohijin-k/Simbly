# Simbly 3.0 · System Architecture

2026-11-30 KST · 코드: [`v3/`](../../research) · 엔진 `simbly-experience-0.1.0` (+ 재사용 `simbly-sim-0.1.0`, `simbly-frame-0.1.0`).

## 1. 배치와 기술 선택

| 결정 | 이유 |
|---|---|
| 3.0을 `v3/`에 둔다 (apps/packages 아님) | rc 소스 fingerprint와 기존 릴리스 범위를 바꾸지 않기 위해. 제품 편입은 새 후보 버전으로 따로 결정 ([ROADMAP P1](DEVELOPMENT_ROADMAP.md)) |
| 엔진은 의존성 없는 ES module | v2 DES 엔진과 같은 방식. Node(테스트·도구)와 브라우저(UI)가 같은 코드를 실행 |
| UI는 정적 HTML + ES module, Canvas 2D | 프로토타입 단계에서 빌드 단계 없이 실행·검증. 기존 Next/React 앱으로 옮길 때 엔진은 그대로 사용 |
| 서버는 Node 내장 `http`, loopback, 허용 경로만 | 저장소의 측정 원본·릴리스 아카이브를 노출하지 않음. CSP `default-src 'self'` |
| 도구·테스트는 Node 내장 `node:test`, Playwright(루트 설치본) | 새 의존성 설치 없음 |

```mermaid
flowchart LR
  subgraph Browser
    UI[Starter · Simulations · Studio · Compare · My Specs<br/>v3/web/views] --> CMP[Canvas renderers<br/>scene.js · render-lanes.js]
    UI --> LIVE[Actual run<br/>Web Workers + reference kernel]
  end
  UI --> ENG
  subgraph ENG[Performance Experience Engine · v3/engine — no DOM]
    CAT[Simulation Catalog] --> WL[Workload Model]
    SP[Spec Pack Engine] --> PM[Performance Model]
    WL --> PM
    EV[(Evidence Registry)] --> PM
    PM --> CE[Comparison Engine]
    FE[Experience Engine<br/>frame · task] --> CE
    CE --> SS[Specification Solver]
    DES[v2 DES engine<br/>lab/v2/sim/engine.mjs] --> PM
    DES --> FE
  end
  RAW[(Preserved raw measurements<br/>lab/v2 · v3/data/measurements)] --> BUILD[tools/build-evidence.mjs<br/>SHA verify · Model B reuse] --> EV
```

## 2. 계층별 책임과 입출력 계약

| 계층 | 파일 | 입력 | 출력 | 불변 조건 |
|---|---|---|---|---|
| Simulation Catalog | `engine/catalog.mjs` | category id | `resolveSimulation()` → `{ok, simulation, preset}` 또는 `{ok:false, reason}` | `planned`·`unsupported`는 절대 실행 객체를 반환하지 않음 |
| Workload Model | `engine/workload.mjs` | workload id, condition `{workers, background}` | `jobDefinition()`(논리 작업), `renderScenario()`(DES 시나리오) | 조건은 지원 값만 허용(`validateCondition`). 작업 정의는 기기와 무관 |
| Spec Pack Engine | `engine/spec-packs.mjs`, `data/spec-packs.json` | pack set JSON, registry | 검증된 pack 목록, `resolveField()` | 물리 사양·파라미터·직접 측정을 분리. 처리량은 코어별 속도표에서만. Unknown은 null |
| Performance Model | `engine/performance-model.mjs` | pack, condition, registry | `evaluateRender()` → completion(evidenced), measured, model, otherSessions, timeline | 분류 우선순위: Measured → Modeled(검증 통과) → Illustrative → Unknown |
| Experience Engine | `engine/frame-engine.mjs`, `engine/task-engine.mjs` | frame condition + seed + input log / timeline + t | 표시할 프레임 상태, 표시 통계 / 작업·타일 상태 | 순수 함수(시계·난수 없음). 브라우저 시계는 UI가 주입 |
| Comparison Engine | `engine/comparison.mjs` | packs, condition (또는 frame lanes) | rows, `jobFingerprint`, `runFingerprint` | 모든 레인의 작업 fingerprint 동일 (위반 시 예외) |
| Specification Solver | `engine/solver.mjs` | 만족 기준 `{maxSeconds, workers, background}` | 요구조건 문장, 팩별 verdict(+근거 등급), 예시 구성 탐색(Pareto 최소) | 근거 없는 팩은 “판단 불가”. 탐색 결과는 항상 Illustrative |
| Evidence Registry | `engine/evidence.mjs`, `data/evidence/registry.json` | 생성된 registry JSON | `get/require/findMeasurements`, `traceProvenance()` | 레코드 스키마 검증 실패 시 로드 거부. Modeled 레코드는 사전 등록 PASS 필수 |
| Replay & Reset | `engine/session.mjs` | 세션(선택·조건·seed·입력 로그) | 재실행 결과·fingerprint | 세션은 입력만 담는다. 결과는 언제나 재계산 |

UI는 `engine/index.mjs`만 import한다. 엔진은 UI를 모른다. 브라우저 전용 기능(rAF 시계, Web Worker 실제 실행)은 `web/`에만 있다.

## 3. 주요 데이터 계약

```text
Evidenced     { value: number|object|null, class: Measured|Modeled|Illustrative|Unknown, evidence: [recordId], …extra }
              class=Unknown ⇒ value=null (estimate는 전문가 보기용 별도 필드)
Measurement   { id, kind:"measurement", class:"Measured", device, workload, condition, stats{n,values,median,min,max,cv},
                timeline|null, source{path, sha256, protocol, protocolSha256, scenario, session}, environment, deviation,
                quality, scope, rights, uncertainty, preference }
Model         { id, kind:"model", class, device, engine, hardware, work, policy, calibration{source…},
                validation{status, heldOut, families}, experienceValidations[], classReason }
RunResult     { jobFingerprint, rows[{packId, completion, relativeToFastest, measured, otherSessions, model, modelError, timelineMode}], runFingerprint }
FrameStats    { presentedIntervalMean/Median/P95Ms, repeatFraction, droppedFrames, inputLatencyMedianMs, inputLatencySamples }
```

## 4. 데이터 흐름과 재현성

1. 원본 측정(`lab/v2/...`, `v3/data/measurements/...`)은 읽기 전용이다. 생성기가 SHA256을 기준선과 대조한다.
2. `node v3/tools/build-evidence.mjs`가 Model B 보정을 v2 코드 그대로 재실행하고, EVP 평가 결과를 반영해 `registry.json`을 만든다. 출력은 결정론적이며 테스트가 `--check`로 재생성 일치를 확인한다.
3. 브라우저는 registry와 pack JSON만 읽고, 모든 비교 수치를 엔진으로 다시 계산한다. Compare 화면은 Studio의 숫자를 캐시하지 않는다.

## 5. 보안·개인정보

- 서버: 127.0.0.1 전용, 허용 경로(`v3/web/`, `v3/engine/`, `v3/data/`, 재사용 엔진·커널 2개 파일)만 제공. 그 외 404 (`engine.test.mjs`).
- 계정·개인 데이터 없음. My Specs와 선택 상태는 브라우저 localStorage에만 저장되며, 저장이 실패해도 화면은 동작한다.
- 외부 요청 없음 (CSP `connect-src 'self'`).
