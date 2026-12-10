# Simbly 2.0 · Simulation Architecture

2026-11-29 KST · 프로토타입 `lab/v2/sim/engine.mjs` (`simbly-sim-0.1.0`) 기준. 제품 코드(`packages/`)에는 아직 편입하지 않았다.

## 1. 계층

```mermaid
flowchart LR
  ENV[My Environment<br/>목적·프로그램·동시 작업] --> WM[Workload Model<br/>프로그램 → 작업 템플릿]
  BUILD[Build<br/>부품 선택] --> HM[Virtual Hardware Model<br/>코어·속도·대역폭 프로필]
  WM --> SC[Scenario<br/>jobs + background]
  HM --> SIM
  SC --> SIM[Simulation Core<br/>Clock · Scheduler · Allocation]
  SIM --> TR[(Simulation Trace<br/>segments + events + fingerprint)]
  TR --> VA[Visualization Adapter<br/>frameAt · explain]
  VA --> R2[2D renderer<br/>SVG wireframe]
  VA -.future.-> R3[3D renderer<br/>기존 Three.js / Geometry]
  TR --> EXP[Experiment Management<br/>Revision · Branch · compare]
```

시뮬레이션 코어는 DOM·Node·시계·난수에 의존하지 않는다. 렌더러는 trace만 읽는다. 따라서 같은 trace를 2D와 3D가 공유할 수 있다.

## 2. 모듈별 검토와 결정

| 모듈 | 필요성 | 이번 구현 | 검증 | 결정 |
|---|---|---|---|---|
| Virtual Hardware Model | 필수 | `Hardware` = P/E 코어 수, 활성 P 수별 속도표, E 속도, 스트리밍 속도, 대역폭 상한 | 1대 실측 보정 | 유지. 필드마다 근거 등급 필요 |
| Workload Model | 필수 | `Job`(타일 수·워커 수·타일 작업량·도착) / `Background`(무한 스레드) | 자체 커널만 | **가장 큰 공백.** 실제 프로그램 매핑 근거가 없음 |
| Discrete Event Simulation | 필수 | 구간별 일정 속도 fluid DES. 사건 = 도착, 타일 완료, 작업 완료 | 해석해 테스트 | 유지 |
| Simulation Clock | 필수 | 연속 시간(초), 다음 사건까지 정확히 전진. 고정 tick 없음 | 작업량 보존 테스트 | 유지 |
| Event Scheduler | 필수 | (시간, id) 정렬 agenda, 동시 완료는 id 순 처리 | 결정성 테스트 | 유지. 우선순위 큐는 사건 수가 늘면 도입 |
| Resource Allocation | 필수 | `fairSharePolicy`, `staticPolicy` 교체 가능 | M2/M3/M4 실측 비교 | 정책은 측정으로 선택 |
| Queueing Model | 필수 | 작업별 타일 큐, 워커가 완료 시 다음 타일을 가져감 | C 계열 실측 (6–8% 편향) | 유지, 편향 원인 조사 |
| Resource Contention | 필수 | CPU 시분할 + 대역폭 max-min water-filling | B·D·E 계열 실측 | 유지. 캐시·열·용량은 근거 생길 때 |
| Experiment Management | 필수 | `compareTraces`(같은 시나리오만 비교), 와이어프레임 메모리 상태 | UI 스모크 | 제품화 시 기존 Revision/Branch 확장 |
| Deterministic Replay | 필수 | 입력 지문, trace 지문(FNV-1a 64, canonical JSON) | 테스트 | 유지. 보안 해시 아님 |
| Simulation Trace | 필수 | segments(구간별 스레드 속도·자원 상태), events | Seek 테스트 | 유지. 장시간 시나리오는 크기 제한 필요 |
| Visualization Adapter | 필수 | `frameAt(trace,t)` 정확 보간, `explain()` | UI 스모크 | 유지 |
| 확률적 변동 (seed RNG) | 보류 | 없음 | — | 측정 노이즈 분포 근거가 쌓이면 범위 표시용으로 도입 |
| 열·전력 모델 | 보류 | 없음 | — | 장시간 측정 근거 없음 |
| GPU·저장장치·메모리 용량 | 보류 | 없음 | — | 지원 범위 밖으로 표시 |

**모든 모듈을 즉시 구현하지 않는다**는 원칙에 따라, 실측으로 오차를 확인할 수 있는 CPU·메모리 대역폭 경합만 구현했다.

## 3. 시뮬레이션 코어

```
loop while foreground job unfinished:
  admit arrivals at t (deterministic order)
  rates, resources = policy(active threads, hardware)
  dt = min(next arrival - t, min_i remaining_i / rate_i)
  append segment [t, t+dt) with every thread's rate and remaining
  t += dt; subtract rate*dt; finished threads (sorted by id) take next tile or exit
  job ends when all its tiles end; background threads stop when all foreground jobs end
```

- **Fair share** (`fairSharePolicy`): n 스레드, 활성 P = min(n, P), 활성 E = min(max(n−P,0), E).
  용량 = 활성P × speedP(활성P) + 활성E × speedE. 스레드당 CPU 속도 = 용량 / n.
- **Bandwidth**: 스트리밍 스레드 i의 상한 = CPU 속도_i × streamRatePerSpeed. 대역폭 B를 상한 안에서 max-min 공정 분배.
- **Static** (`staticPolicy`): 입장 시 P 또는 E에 고정하고 이동하지 않는다. 비교 실험용.
- 구간 안에서 속도가 일정하므로 `frameAt`은 재시뮬레이션 없이 임의 시점의 정확한 상태를 복원한다 (Seek).

## 4. 결정성 계약

| 항목 | 보장 |
|---|---|
| 입력 지문 | 엔진 버전 + 하드웨어 + 시나리오 + 정책의 canonical JSON → FNV-1a 64 |
| trace 지문 | segments + events + summary |
| 금지 | `Math.random`, `Date`, 실행 환경 의존 반복 순서 |
| 테스트 | 같은 입력 → 같은 trace 지문, 파라미터 0.01 변경 → 다른 지문 |

JavaScript 부동소수점 연산은 같은 연산 순서에서 결정적이다. 다른 언어로 포팅하면 지문 동일성은 별도 검증이 필요하다.

## 5. 기존 시스템과의 연결 (제품화 시)

| 연결 | 방법 |
|---|---|
| 계약 | `datasets/schemas`에 `SimHardwareProfile`, `SimScenario`, `SimTraceSummary` 추가 (SemVer major/minor 규칙 준수) |
| 엔진 위치 | `packages/engine-reference/src/simulation/`로 이동하고 TypeScript 타입 부여. 브라우저와 API CLI가 같은 코드 사용 |
| 저장 | Revision snapshot에 environment, scenario, profile 버전, engine 버전, trace 지문 추가. trace 자체는 재계산 가능하므로 요약만 저장 |
| 호환성 | 기존 `constraints-1.0.0` 결과를 Build·Compare에 그대로 표시 |
| 3D | Visualization Adapter의 frame을 기존 Assembly 렌더러가 소비. Geometry Engine은 공간 레이어로 유지 |

이 편입은 [FEASIBILITY_REPORT](FEASIBILITY_REPORT.md)의 차단이 풀리기 전에는 하지 않는다. 편입하면 rc 소스 fingerprint가 바뀌므로 새 후보 버전으로만 진행한다.

## 6. 알려진 한계

- 렌더형 풀에서 6–8% 과대 예측 (원인 미확정).
- 사건 수 = 타일 수 × 스레드 수 수준. 수천 타일·수백 스레드는 미측정.
- 표시용 코어 배치는 비율 표현이며 실제 OS 배치가 아니다 (화면에 명시).
