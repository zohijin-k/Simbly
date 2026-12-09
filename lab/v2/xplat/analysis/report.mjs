// Renders evaluation.json into EVALUATION.md (auto-filled numbers; interpretation
// sections are left as explicit TODO blocks for the analyst, never auto-written).
import { MODEL_A, MODEL_B, SECONDARY } from "./models.mjs";

const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(1)}%`);
const sec = (x) => (x == null ? "—" : `${x.toFixed(3)} s`);
const num = (x, d = 3) => (x == null ? "—" : Number(x).toFixed(d));
const yes = (b) => (b ? "**PASS**" : "**FAIL**");

function modelTable(perModel) {
  const head = "| 모델 | n | 중앙 APE | 최대 APE (시나리오) | 평균 APE | MAE | RMSE | 평균 부호 오차 | 중앙 부호 오차 |\n|---|---|---|---|---|---|---|---|---|";
  const rows = [MODEL_A, MODEL_B, ...SECONDARY]
    .filter((m) => perModel[m])
    .map((m) => {
      const s = perModel[m].heldOut;
      const tag = m === MODEL_B ? " (판정)" : m === MODEL_A ? " (기준)" : " (보조·판정 안 함)";
      return `| ${m}${tag} | ${s.n} | ${pct(s.medianApe)} | ${pct(s.maxApe)} (${s.worst}) | ${pct(s.meanApe)} | ${sec(s.maeSeconds)} | ${sec(s.rmseSeconds)} | ${pct(s.meanSignedPe)} | ${pct(s.medianSignedPe)} |`;
    });
  return [head, ...rows].join("\n");
}

function groupTable(perModel, key, label) {
  const groups = Object.keys(perModel[MODEL_A][key]);
  const models = [MODEL_A, MODEL_B].filter((m) => perModel[m]);
  const head = `| ${label} | n | ${models.map((m) => `${m} 중앙 / 최대 / 부호`).join(" | ")} |\n|---|---|${models.map(() => "---").join("|")}|`;
  const rows = groups.map((g) => {
    const n = perModel[MODEL_A][key][g].n;
    return `| ${g} | ${n} | ${models.map((m) => {
      const s = perModel[m][key][g];
      return s ? `${pct(s.medianApe)} / ${pct(s.maxApe)} / ${pct(s.meanSignedPe)}` : "—";
    }).join(" | ")} |`;
  });
  return [head, ...rows].join("\n");
}

function scenarioTable(rows) {
  const head = "| 시나리오 | 분할 | 스레드 | 실측 중앙 | CV | Model A | Model B | B 부호 오차 |\n|---|---|---|---|---|---|---|---|";
  return [
    head,
    ...rows.map(
      (r) =>
        `| ${r.id} | ${r.split === "calibration" ? "보정" : "보류"} | ${r.threads} | ${sec(r.measuredMedian)} | ${pct(r.measuredCv)} | ${sec(r.predicted[MODEL_A])} | ${r.predicted[MODEL_B] != null ? sec(r.predicted[MODEL_B]) : "—"} | ${r.signedPe[MODEL_B] != null ? pct(r.signedPe[MODEL_B]) : "—"} |`,
    ),
  ].join("\n");
}

function session(idx, s) {
  const d = s.calibration.derived;
  const rep = s.repeatability;
  const tel = s.telemetry;
  const cost = s.calibrationCost;
  return `### 세션 ${idx} (${s.role}${s.conforming ? "" : ", **비적합**"})

#### 보류 시나리오 오차

${modelTable(s.perModel)}

${s.calibration.failures[MODEL_B] ? `> Model B 보정 실패: ${s.calibration.failures[MODEL_B]}\n` : ""}
#### 작업 계열별 (보류)

${groupTable(s.perModel, "byFamily", "계열")}

#### 동시 실행 수준별 (보류)

${groupTable(s.perModel, "byConcurrency", "스레드 수")}

#### 보정 파라미터 (Model B)

| 항목 | 값 |
|---|---|
| P 코어 단독 속도 | ${num(d?.pSingleCUps)} CU/s |
| P 코어 전체 활성 / 단독 | ${num(d?.pAllCoreToSingleRatio)} |
| E 코어 / P 단독 | ${num(d?.eToPSingleRatio)} |
| 메모리 대역폭 상한 | ${num(d?.memoryBandwidthGBps, 1)} GB/s |
| 단일 스레드 스트리밍 | ${num(d?.singleThreadStreamGBps, 1)} GB/s |
| 대역폭 / 단일 스트림 | ${num(d?.bandwidthToSingleStreamRatio, 2)} |

#### 보정 비용

| 모델 | 조건 수 | 실행 수 | 측정 시간 | 세션 대비 |
|---|---|---|---|---|
${Object.entries(cost).map(([m, c]) => `| ${m} | ${c.conditionCount} (${c.conditions.join(", ")}) | ${c.runs} | ${num(c.measuredSeconds, 1)} s | ${pct(c.fractionOfSessionTime)} |`).join("\n")}

#### 반복성·드리프트·측정 환경

- CV ≤ 5% 시나리오 비율 ${pct(rep.fractionCvAtMostThreshold)} (기준 ≥ 90%), 최대 CV ${pct(rep.maxCv)}; 초과: ${rep.aboveThreshold.map((x) => `${x.id} ${pct(x.cv)}`).join(", ") || "없음"}
- 드리프트: 실행 순서 대 정규화 값 Spearman ρ = ${num(rep.drift.spearmanOrderVsNormalisedValue)}, 전반 평균 ${num(rep.drift.meanNormalisedFirstHalf)} / 후반 평균 ${num(rep.drift.meanNormalisedSecondHalf)} (시나리오 중앙값 = 1)
- 시작 편차: 중앙 ${sec(rep.startSkew?.medianSeconds)}, 최대 ${sec(rep.startSkew?.maxSeconds)} (makespan 대비 최대 ${pct(rep.startSkew?.maxFractionOfMakespan)})
- 텔레메트리 ${tel.samples}회: 전원 ${tel.powerSources.join(", ") || "—"}, ACPI 온도 ${tel.temperatureC ? `${tel.temperatureC.min}–${tel.temperatureC.max} °C` : "Unknown"}, 유효 성능 ${tel.effectivePerformancePct ? `${num(tel.effectivePerformancePct.min, 0)}–${num(tel.effectivePerformancePct.max, 0)}% (중앙 ${num(tel.effectivePerformancePct.median, 0)}%)` : "Unknown"}, passive limit 표본 ${tel.passiveLimitedSamples}, 열 정지 ${tel.thermalPauses.length}회
- 측정 전 배경 CPU ${tel.preIdle?.busyFraction != null ? pct(tel.preIdle.busyFraction) : "Unknown"} (${tel.preIdle?.verdict ?? "—"})
- 편차 기록: ${(s.deviations ?? []).map((x) => x.type).join(", ") || "없음"}

<details><summary>시나리오별 결과</summary>

${scenarioTable(s.rows)}

</details>
`;
}

export function renderReport(ev) {
  const a = ev.acceptance;
  const mac = ev.macComparison;
  const s1 = ev.perSession[1];
  const dW = s1?.calibration.derived;
  const fields = ev.device.metadataFields;
  const fv = (k) => {
    const f = fields[k];
    if (!f) return "—";
    if (f.status === "Unknown") return "Unknown";
    return typeof f.value === "object" ? "`" + JSON.stringify(f.value).slice(0, 160) + "`" : String(f.value);
  };
  return `# Cross-platform Simulation Validation · ${ev.result.label}

자동 생성 ${ev.evaluatedAt} · 프로토콜 \`${ev.protocol.id}\` (SHA256 \`${ev.protocol.sha256.slice(0, 12)}…\`) · 엔진 \`${ev.engine}\`
원본: \`${ev.result.folder}\` (manifest SHA256 \`${ev.result.manifestSha256.slice(0, 12)}…\`)

> 이 문서의 수치 표는 \`evaluate.mjs\`가 측정 원본에서 계산했다. **해석(§6)은 분석자가 작성**하며 자동 생성되지 않는다.

## 0. 판정

| 항목 | 결과 | 값 |
|---|---|---|
| 평가 가능 여부 | ${ev.status.join("; ")} | 위상 출처: ${ev.device.topology.source} |
| 측정 유효성 | ${yes(a.measurementValidity.pass)} | 검증기 ${ev.validation.ok ? "PASS" : "FAIL"} |
| 반복성 (세션 1) | ${yes(a.repeatability.pass)} | ${pct(a.repeatability.session1)} (세션 2: ${pct(a.repeatability.session2)}) |
| Model B 교차 장비 | ${yes(a.crossDeviceModelValid.pass)} | 중앙 ${pct(a.crossDeviceModelValid.medianApe)} / 최대 ${pct(a.crossDeviceModelValid.maxApe)} (기준 ≤10% / ≤20%) |
| 경합 모델 가치 | ${yes(a.contentionMatters.pass)} | Model A ${pct(a.contentionMatters.modelAMedianApe)} ÷ Model B ${pct(a.contentionMatters.modelBMedianApe)} = ${num(a.contentionMatters.ratio, 1)}배 (기준 ≥2배) |

**G5:** ${ev.g5.outcome} — ${ev.g5.statement}

${ev.gatesUnchanged}

결론으로 삼지 않는 대상: ${ev.neverConcluded.join(", ")}.

## 1. 측정 장비 (수집값)

| 항목 | 값 |
|---|---|
| CPU | ${fv("cpuModel")} |
| 위상 | ${fv("topology")} |
| 물리 코어 / 논리 프로세서 | ${fv("physicalCores")} / ${fv("logicalProcessors")} |
| 메모리 | ${fv("memoryCapacityBytes")} bytes, 모듈 ${fv("memoryModules")} |
| OS | ${fv("osName")} ${fv("osVersion")} (build ${fv("osBuild")}) |
| 런타임 / JIT | ${fv("runtime")} / ${fv("jitCompiler")} |
| 전원 / 전원 계획 / 전원 모드 | ${fv("powerSource")} / ${fv("powerPlan")} / ${fv("powerMode")} |
| 온도 / 주파수 | ${fv("temperature")} / ${fv("cpuFrequency")} |
| 배경 CPU | ${fv("backgroundCpuBusy")} |

Unknown은 측정 장비에서 읽을 수 없었던 값이다. 공급사 사양으로 대체하지 않았다.

## 2. 측정 세션

${ev.sessionsFound.map((s) => `- 세션 ${s.index}: ${s.status}${s.abortReason ? ` (${s.abortReason})` : ""}, ${s.runs}회`).join("\n")}
${ev.validation.warnings.length ? "\n검증 경고:\n" + ev.validation.warnings.map((w) => `- ${w}`).join("\n") : ""}

## 3. 세션별 결과

${Object.entries(ev.perSession).map(([i, s]) => session(i, s)).join("\n")}

## 4. 세션 간 전이 (판정 안 함)

| 보정 | 검증 | Model B 중앙 / 최대 | Model A 중앙 / 최대 |
|---|---|---|---|
${ev.sessionTransfer.map((t) => `| 세션 ${t.calibratedOn} | 세션 ${t.testedOn} | ${pct(t.modelB?.medianApe)} / ${pct(t.modelB?.maxApe)} | ${pct(t.modelA.medianApe)} / ${pct(t.modelA.maxApe)} |`).join("\n") || "| — | — | — | — |"}

## 5. Mac (동일 장비) 대 측정 장비 (교차 장비 보정)

동일 장비 예측과 교차 장비 보정 후 예측은 다른 질문이다. Mac 수치는 기존 run 2 원본을 같은 코드로 다시 계산한 것이며 원본은 변경하지 않았다.

| 항목 | Mac M2 (${mac?.role ?? "—"}) | 측정 장비 세션 1 |
|---|---|---|
| Model B 중앙 / 최대 APE | ${pct(mac?.modelB.medianApe)} / ${pct(mac?.modelB.maxApe)} | ${pct(s1?.perModel[MODEL_B]?.heldOut.medianApe)} / ${pct(s1?.perModel[MODEL_B]?.heldOut.maxApe)} |
| Model B MAE / RMSE | ${sec(mac?.modelB.maeSeconds)} / ${sec(mac?.modelB.rmseSeconds)} | ${sec(s1?.perModel[MODEL_B]?.heldOut.maeSeconds)} / ${sec(s1?.perModel[MODEL_B]?.heldOut.rmseSeconds)} |
| Model B 평균 부호 오차 | ${pct(mac?.modelB.meanSignedPe)} | ${pct(s1?.perModel[MODEL_B]?.heldOut.meanSignedPe)} |
| Model A 중앙 / 최대 APE | ${pct(mac?.modelA.medianApe)} / ${pct(mac?.modelA.maxApe)} | ${pct(s1?.perModel[MODEL_A]?.heldOut.medianApe)} / ${pct(s1?.perModel[MODEL_A]?.heldOut.maxApe)} |
| 반복성 | ${pct(mac?.repeatability)} | ${pct(s1?.repeatability.fractionCvAtMostThreshold)} |
| E / P 단독 속도비 | ${num(mac?.derived?.eToPSingleRatio)} | ${num(dW?.eToPSingleRatio)} |
| P 전체 활성 / 단독 | ${num(mac?.derived?.pAllCoreToSingleRatio)} | ${num(dW?.pAllCoreToSingleRatio)} |
| 메모리 대역폭 상한 | ${num(mac?.derived?.memoryBandwidthGBps, 1)} GB/s | ${num(dW?.memoryBandwidthGBps, 1)} GB/s |
| 단일 스레드 스트리밍 | ${num(mac?.derived?.singleThreadStreamGBps, 1)} GB/s | ${num(dW?.singleThreadStreamGBps, 1)} GB/s |

## 6. 해석 (분석자 작성)

> TODO — 아래 질문에 측정 근거로만 답한다. 근거 없는 메커니즘(클럭, 스케줄러 내부 동작)을 사실처럼 쓰지 않는다.
>
> 1. Model B가 통과/실패한 이유는 어느 계열·동시 실행 수준의 오차에서 오는가? (SMT 범위 11–12 스레드, E 코어 진입 구간)
> 2. 렌더형 풀(C 계열) 편향이 Mac(+6–8%)과 같은 방향인가?
> 3. 보조 모델(M2 정적 배치, M1 논리=물리, ratio 전이) 결과가 Windows 스케줄링에 대해 무엇을 시사하는가? 더 나은 보조 모델은 Model C **후보**일 뿐이며 새 프로토콜·새 측정 없이는 검증으로 주장하지 않는다.
> 4. 드리프트·유효 성능·passive limit 기록이 지속 부하 전력/열 제한을 시사하는가?
> 5. 이 결과가 G5에 주는 부분 근거와, 여전히 미검증인 대상(제3 하드웨어, 데스크톱, 외장 GPU, 실제 프로그램).
`;
}
