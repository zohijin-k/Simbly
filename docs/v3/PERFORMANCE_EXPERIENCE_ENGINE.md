# Simbly 3.0 · Performance Experience Engine

2026-11-30 KST · `v3/engine/` · 버전 `simbly-experience-0.1.0`, `simbly-frame-0.1.0`, 재사용 `simbly-sim-0.1.0`.

## 1. 구현 범위 요약

| 기능 | 구현 | 위치 | 검증 |
|---|---|---|---|
| Deterministic Execution | ✓ | `core.mjs` (seeded RNG, fingerprint), DES 재사용 | V8 PASS (`engine.test.mjs`, `frame-engine.test.mjs`) |
| Frame Timing | ✓ | `frame-engine.mjs` planner + mailbox presentation | V5 PASS (headless Chromium만) |
| Input Latency | ✓ (설정 지연 + 표시 실측) | `frame-engine.mjs` integrator, `createLaneStats` | **V6 FAIL** → 측정 지연은 “미검증” 표시 |
| Task Completion | ✓ | `task-engine.mjs` (waiting/running/completed, 타일 queued/running/done) | V4 PASS |
| Resource Contention | ✓ (CPU 연산 경합) | DES `fairSharePolicy` 재사용 | R1 v2 PASS, **EVP-1 V1 FAIL**, R2 G5 FAIL |
| Synchronized Comparison | ✓ | `comparison.mjs`, `web/components/*-lanes.js` | V7 PASS, 작업 fingerprint 불변 조건 |
| Replay & Reset | ✓ | `session.mjs`, 프레임 입력 재생 | 단위 테스트, E2E |
| Evidence Classification | ✓ | `evidence.mjs`, `performance-model.mjs` | `evidence.test.mjs` |

## 2. Deterministic Execution

- 같은 (입력 로그, 시나리오, 성능 모델, seed) → 같은 논리적 결과. 엔진은 `Math.random`·`Date`·DOM을 쓰지 않는다.
- 렌더 작업: DES trace fingerprint와 `runFingerprint`(작업 정의 + 팩 + 결과 값·등급).
- 프레임: 프레임 계획은 `(condition, seed)`의 순수 함수다. 프레임당 난수를 정확히 2번 소비하므로 분기와 관계없이 수열이 같다. `replayLane()` fingerprint는 3회 반복 동일하다.
- 실제 화면 갱신 시각(브라우저 rAF)은 결정적이지 않다. 따라서 “어떤 논리 프레임이 언제 표시되었는가”는 **측정값**이고, “논리 프레임의 내용”은 결정적이다. 둘을 분리해 기록한다.

## 3. Frame Timing

```text
frame k: start s_k, duration d_k = T·(1 + jitter·u_k) + spike_k·spikeMs,  end c_k = s_k + d_k,  s_{k+1} = c_k
u_k ∈ [-1, 1],  P(spike) = T / (spikeEverySec·1000)
display refresh v: show latest k with c_k ≤ v   (mailbox; frames never shown are counted as dropped)
```

- 프레임 k는 세계 상태를 **시작 시각 s_k**에 샘플링한다. 그래서 프레임이 느릴수록 화면에 보이는 상태도 오래된다(지연 증가). 실제 렌더링 파이프라인과 같은 방향이다.
- **표현 가능 범위:** 화면이 초당 R번만 갱신되면 평균 프레임 간격이 1000/R ms보다 짧은 조건의 차이는 보이지 않는다. `representability()`가 이를 판정하고, UI는 “이 화면에서 볼 수 없음”을 표시한다. 체험한 것처럼 주장하지 않는다.
- **측정:** 브라우저 rAF 간격의 20번째 백분위로 갱신 주기를 추정한다(`estimateDisplay`). 레인별 표시 간격의 평균·중앙·p95, 반복 표시 비율, 표시되지 못한 프레임 수를 기록한다.
- **기록되는 한계:** 브라우저 rAF 이후의 합성·스캔아웃·패널 응답은 측정하지 못한다(Unknown).

## 4. Input Latency

- 모든 레인은 하나의 입력 로그를 공유한다. 입력은 처리 시각 `t`(논리 시각)와 장치 타임스탬프 `inputTs`(지표용)를 함께 기록한다. 논리 시각을 처리 시각으로 두기 때문에 실시간 진행과 재생 결과가 같다.
- 레인의 추가 지연 L: 입력은 그 레인의 세계에서 `t + L`에 적용된다. 카메라는 240 Hz 고정 스텝으로 적분한다(`createIntegrator`).
- 측정 지연 = (입력이 반영된 첫 표시 갱신 시각) − `inputTs`. “반영 여부”는 적분기의 고정 스텝 규칙과 같은 식(`inputAppliedBy`)으로 판정한다.
- **검증 상태:** EVP-1 V6 FAIL. 30 fps 레인의 중앙값이 80.2 ms로 등록 상한 70.7 ms를 넘었다. 등록한 상한은 “입력이 적용된 뒤 시작된 프레임이 완료되기까지”를 한 프레임으로 잡았지만, 실제로는 최대 두 프레임에 이벤트 정렬 지연이 더해진다(분석은 판정에 쓰지 않음). 등록한 조치에 따라 UI는 측정 지연을 “미검증”으로, 설정 지연만 근거(Illustrative)로 표시한다.

## 5. Task Completion

| 상태 | 정의 |
|---|---|
| Job `waiting` | 공통 시작 신호 이전 |
| Job `running` | 시작 신호 이후, 마지막 타일 완료 전 |
| Job `completed` | 마지막 타일 완료 (= 완료 시간) |
| Tile `queued` / `running` / `done` | 시작 전 / 실행 중 / 완료 |
| Tile `opaque` | 완료 시간만 측정된 세션. 중간 진행을 그리지 않는다 |
| 시분할 대기 (모델) | 스레드 수가 코어 수를 넘으면 각 작업이 코어 시간을 나눠 받는다는 모델 설명 |

타임라인 출처는 네 가지로 구분해 표시한다.

| 모드 | 의미 | 출처 |
|---|---|---|
| `measured-replay` | 기록된 타일별 시작·종료 시각 재생. 타일 내부 진행 막대는 표시용 보간 | EVP 기록 (R1) |
| `measured-completion` | 완료 시각만 실측. 중간 진행 없음 | v2 측정 (R1, R2) |
| `model` | DES가 계산한 정확한 타일 진행 (구간별 일정 속도) | Modeled 또는 Illustrative 팩 |
| `live` | 이 브라우저에서 같은 커널을 실제로 계산한 기록 | 이 기기, n=1 |

진행 표시줄의 속도를 임의로 바꾸지 않는다. “4배 느리게”는 모든 레인에 같은 비율로 적용되는 재생 속도이며, 실제 실행 중에는 사용할 수 없다.

## 6. Resource Contention

- v2 `fairSharePolicy`를 그대로 쓴다. 활성 스레드가 이질 코어 용량(성능 코어 속도표 + 효율 코어 속도)을 공평하게 나누고, 스트림 작업은 대역폭을 max-min으로 나눈다.
- 3.0 작업은 **연산형 백그라운드(0/2/4/8 스레드)만** 다룬다. 메모리 스트림 경합은 R2에서 Model B가 실패한 계열이므로 체험 조건에 넣지 않았다.
- 실패한 일반화 가정(Mac 비율 전이, 다른 CPU로의 일반화)은 구매 판단이나 사양팩 수치에 쓰지 않는다.

## 7. Synchronized Comparison

- 렌더 작업: `synchronizedRun()`이 모든 팩에 같은 `jobDefinition`을 적용하고 fingerprint가 같은지 확인한다. UI의 모든 레인은 같은 rAF 시작 시각을 공유한다.
- 프레임: 모든 레인이 같은 입력 로그와 같은 갱신 시계를 공유한다. 레인별 입력 로그 fingerprint가 같은지 기록한다(V7).
- 서로 다른 조건의 결과는 `comparable()`이 비교를 거부한다.

## 8. Replay & Reset

- 렌더 세션 `{packIds, condition, sessions}` → 언제든 같은 `runFingerprint`로 재실행.
- 프레임 세션 `{conditions, seed, log, durationMs}` → `replayFrameSession()`. UI의 “입력 다시 재생”은 기록한 로그를 모든 레인에 처음부터 다시 공급한다.
- 초기화는 선택은 유지하고 실행 결과·입력 로그를 버린다.

## 9. Evidence Classification

| 등급 | 조건 | 예 |
|---|---|---|
| Measured | 이 조건의 실측 레코드가 있음 (기준 기기 또는 이 브라우저) | Balanced 팩, 동시 작업 4 → R1 v2 확증 측정 1.168 s |
| Modeled | 사전 등록 검증과 체험 검증을 모두 통과한 모델 | 현재 없음 (R1은 EVP-1 V1 실패로 강등) |
| Illustrative | 원리를 보여주기 위한 지정값 | Essential·Performance 팩, 프레임 조건 |
| Unknown | 근거 없음, 또는 검증 실패 모델 | Wide 팩의 측정하지 않은 조건 (R2 G5 FAIL), GPU·저장장치 |

모든 값은 `traceProvenance()`로 원본 파일 경로·SHA256·프로토콜·시나리오·범위·권리까지 추적된다.

## 10. Phase 2·3 추가 (`simbly-experience-0.2.0`, `simbly-frame-0.2.0`, `simbly-dev-0.1.0`)

| 기능 | 위치 | 검증 |
|---|---|---|
| 개발 작업 재생·비교 (실측만, 모델 없음) | `dev-engine.mjs` `evaluateDev`, `synchronizedDevRun`, `devLifecycleAt` | D3 재생 충실도 단위 테스트, E2E |
| 실제 tsc 실행 하네스 | `v3/measure/dev-harness.mjs` (기록기·로컬 서버 공용) | 단위 테스트에서 실제 실행 + 출력 해시 |
| 비적합 기록 제외 | 렌더와 같은 규칙: `preference > 0` 또는 `deviation === null`만 값으로 사용 | 단위 테스트 |
| 차이 확인 규칙 | `observedDifference`: 측정 범위가 겹치지 않을 때만 | 단위 테스트 |
| 변경 전후 비교 가능성 | `judgeChange`: not-comparable(다른 시뮬레이션·작업·엔진 버전) / unknown / illustrative-only / comparable-with-caveats(다른 기기·세션·등급) / comparable | 단위 테스트, E2E |
| 관측된 장점·추천 순서·추천 차단·목표 명세서 | `insights.mjs` | 단위 테스트 |
| 프레임 간격 엇갈림(pacing) | `frame-engine.mjs` `d_k = T(1 + jitter·u_k ± pacing)` (짝수 +, 홀수 −) — 평균 불변 | 단위 테스트, FX-1 F1 |
| 표시 간격 편차 | `createLaneStats().presentedIntervalSdMs` | 단위 테스트 |
| 그리기 부하 | `frame-lanes.js` 갱신당 그리기 시간 p50/p95, 화면 간격 대비 비율 | FX-1 F2 |
| 하나씩 보기 입력 인계 | `getLog()` → 다음 조건 `initialLog` | FX-1 F4, E2E |
| 공유 재생 시계 | `web/components/playback.js` (일시정지·계속·속도) | E2E |
| 검증 게이트 | `catalog.applyValidation` | 단위 테스트, E2E |

개발 작업의 단계 경계는 tsc가 스스로 잰 시간(10 ms 해상도)이고, 시작(Node·컴파일러 로드) 구간은 “첫 출력 시각 − tsc 총 시간”으로 계산한다. 단계 내부의 막대 위치만 표시용으로 보간한다.
