"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import {
  CATEGORIES,
  money,
  signedMoney,
  ruleNames,
  type Draft,
  type CatalogItem,
  type BuildDiff,
} from "../model";
import type {
  Objective,
  Requirements,
  SearchCandidate,
  SearchResult,
} from "../../../../packages/engine-reference/src/domain";
import { Status, ErrorBox } from "./ui";
const objectiveLabels: Record<Objective, string> = {
  cost: "가격 최소화",
  additionalCost: "추가 구매 비용 최소화",
  workloadPerformance: "Blender CPU 실측 중앙값 최대화",
  reuse: "현재 부품 유지 최대화",
  preference: "선호 제조사 일치 최대화",
  power: "전력 범위 상한 최소화",
  fixtureCapability: "합성 평가값 최대화",
};
const stateLabels: Record<SearchResult["status"], string> = {
  Optimal: "탐색 완료",
  Feasible: "후보 발견",
  Unresolved: "탐욕 탐색 종료 · 해 존재 여부 미확정",
  Infeasible: "조건을 만족하는 구성 없음",
  InsufficientData: "검증에 필요한 데이터 부족",
  Timeout: "탐색 제한 도달",
  Cancelled: "탐색 취소됨",
  InvalidInput: "입력 오류",
  Error: "탐색 오류",
};
export function Optimizer({
  draft,
  catalog,
  performanceAvailable,
  busy,
  onBudget,
  onSave,
}: {
  draft: Draft;
  catalog: CatalogItem[];
  performanceAvailable?: boolean;
  busy: boolean;
  onBudget: (v: string) => void;
  onSave: (candidate: SearchCandidate, branch: boolean) => Promise<void>;
}) {
  const [memory, setMemory] = useState("16"),
    [storage, setStorage] = useState("1");
  const [policy, setPolicy] = useState<"strict" | "exploratory">("exploratory");
  const [objectives, setObjectives] = useState<Objective[]>(["cost"]);
  const [excluded, setExcluded] = useState<string[]>([]),
    [makers, setMakers] = useState<string[]>([]);
  const [running, setRunning] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<{
    key: string;
    value: SearchResult;
  } | null>(null);
  const [comparison, setComparison] = useState<{
    candidateId: string;
    diff: BuildDiff;
  } | null>(null);
  const [inspected, setInspected] = useState("");
  const active = useRef<{ id: string; controller: AbortController } | null>(
    null,
  );
  const context = JSON.stringify([
    draft.components,
    draft.priceBook,
    draft.preferences,
    draft.buildId,
    draft.branchId,
    draft.expectedHead,
    memory,
    storage,
    policy,
    objectives,
    excluded,
    makers,
  ]);
  const contextRef = useRef(context);
  contextRef.current = context;
  const report = result?.key === context ? result.value : null;
  useEffect(
    () => () => {
      const current = active.current;
      if (current) {
        void api(
          `/optimizations/${current.id}`,
          undefined,
          undefined,
          undefined,
          "DELETE",
        ).catch(() => {});
        current.controller.abort();
        active.current = null;
      }
    },
    [context],
  );
  async function search() {
    if (active.current) return;
    setRunning(true);
    setError("");
    setResult(null);
    setComparison(null);
    const controller = new AbortController(),
      id = crypto.randomUUID();
    active.current = { id, controller };
    const key = context;
    const requirements: Requirements = {
      ...(draft.preferences.budget ? { budget: draft.preferences.budget } : {}),
      minimumMemoryBytes: (BigInt(memory) * 1073741824n).toString(),
      minimumStorageBytes: (BigInt(storage) * 1000000000000n).toString(),
      requiredCategories: CATEGORIES,
      locks: draft.components.filter((x) =>
        draft.preferences.locked.includes(x.slotKey),
      ),
      existing: draft.components,
      excludedIds: excluded,
      preferredManufacturers: makers,
    };
    try {
      const value = await api<SearchResult>(
        `/optimizations/${id}`,
        {
          requirements: {
            ...requirements,
            ownedIds: draft.components
              .filter((x) => x.owned)
              .map((x) => x.componentVersionId),
          },
          catalogVersion: catalog.find(
            (x) => x.id === draft.components[0]?.componentVersionId,
          )?.dataVersion,
          priceSelections: [
            ...(draft.priceBook ?? []).filter(
              (x) =>
                !draft.components.some(
                  (y) => y.componentVersionId === x.componentVersionId,
                ),
            ),
            ...draft.components,
          ],
          options: {
            objectives,
            unknownPolicy: policy,
            maxTimeMs: 2000,
            maxNodes: 100000,
            maxResults: 3,
            strategy: "optimized",
          },
        },
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted && contextRef.current === key)
        setResult({ key, value });
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "탐색 실패");
    } finally {
      if (active.current?.id === id) active.current = null;
      setRunning(false);
    }
  }
  async function cancel() {
    const current = active.current;
    if (!current) return;
    try {
      await api(
        `/optimizations/${current.id}`,
        undefined,
        undefined,
        undefined,
        "DELETE",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "취소 실패");
    }
  }
  const pricedCandidate = (c: SearchCandidate) => ({
    ...c,
    selections: c.selections.map((x) => {
      const selected = draft.components.find(
        (y) => y.componentVersionId === x.componentVersionId,
      );
      const quote =
        selected ??
        draft.priceBook?.find(
          (y) => y.componentVersionId === x.componentVersionId,
        );
      return {
        ...x,
        ...(quote?.userPrice ? { userPrice: quote.userPrice } : {}),
        ...(selected?.owned !== undefined ? { owned: selected.owned } : {}),
      };
    }),
  });
  async function compare(c: SearchCandidate) {
    try {
      setError("");
      const diff = await api<BuildDiff>("/optimizer/compare", {
        before: draft.components,
        after: pricedCandidate(c).selections,
      });
      setComparison({ candidateId: c.id, diff });
    } catch (e) {
      setError(e instanceof Error ? e.message : "비교 실패");
    }
  }
  return (
    <section className="optimizer" aria-label="Build Optimizer">
      <div className="section-heading">
        <div>
          <div className="eyebrow">CONSTRAINT OPTIMIZER</div>
          <h2>조건에 맞는 구성을 탐색하세요.</h2>
          <p className="hint">
            선택한 카탈로그 · 입력 가격과 검증 가능한 목적에 한정한 탐색입니다.
            실데이터 후보는 현재 가격을 입력한 부품으로 제한됩니다.
          </p>
        </div>
      </div>
      <p className="callout">
        현재 카탈로그에는 BIOS·커넥터·슬롯 공유 사양이 부족합니다. Strict는
        미확인 구성을 제외하고, Exploratory는 확인할 조건을 표시한 잠정 후보를
        제공합니다. 실제 하드웨어 전체 호환 보장은 아닙니다.
      </p>
      <fieldset disabled={running || busy} className="optimizer-inputs">
        <legend>탐색 조건</legend>
        <label>
          최대 예산 · KRW
          <input
            aria-label="최대 예산"
            inputMode="numeric"
            placeholder="상한 없음"
            value={draft.preferences.budget}
            onChange={(e) => {
              if (/^$|^[1-9]\d{0,29}$/.test(e.target.value))
                onBudget(e.target.value);
            }}
          />
        </label>
        <label>
          최소 메모리
          <select
            aria-label="최소 메모리"
            value={memory}
            onChange={(e) => setMemory(e.target.value)}
          >
            {["8", "16", "32", "64"].map((x) => (
              <option key={x} value={x}>
                {x} GiB
              </option>
            ))}
          </select>
        </label>
        <label>
          최소 저장 용량
          <select
            aria-label="최소 저장 용량"
            value={storage}
            onChange={(e) => setStorage(e.target.value)}
          >
            {["1", "2", "4"].map((x) => (
              <option key={x} value={x}>
                {x} TB
              </option>
            ))}
          </select>
        </label>
        <label>
          미확인 데이터 정책
          <select
            aria-label="미확인 데이터 정책"
            value={policy}
            onChange={(e) => setPolicy(e.target.value as typeof policy)}
          >
            <option value="strict">Strict · 필수 제약 검증</option>
            <option value="exploratory">Exploratory · 잠정 후보 포함</option>
          </select>
        </label>
        <label>
          목적함수
          <select
            aria-label="목적함수"
            multiple
            value={objectives}
            onChange={(e) => {
              const next = Array.from(
                e.target.selectedOptions,
                (x) => x.value as Objective,
              );
              if (next.length) setObjectives(next);
            }}
          >
            {(
              [
                "cost",
                "reuse",
                "preference",
                ...(catalog.some((x) => !x.isFixture)
                  ? ["additionalCost", "workloadPerformance"]
                  : []),
              ] as Objective[]
            ).map((x) => (
              <option
                key={x}
                value={x}
                disabled={x === "workloadPerformance" && !performanceAvailable}
              >
                {objectiveLabels[x]}
              </option>
            ))}
          </select>
          <small>복수 선택 시 Pareto 대안으로 비교합니다.</small>
        </label>
        <label>
          제외할 부품
          <select
            aria-label="제외할 부품"
            multiple
            value={excluded}
            onChange={(e) =>
              setExcluded(Array.from(e.target.selectedOptions, (x) => x.value))
            }
          >
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.sku.displayName}
              </option>
            ))}
          </select>
        </label>
        <label>
          선호 제조사 · 선택 조건
          <select
            aria-label="선호 제조사"
            multiple
            value={makers}
            onChange={(e) =>
              setMakers(Array.from(e.target.selectedOptions, (x) => x.value))
            }
          >
            {[...new Set(catalog.map((c) => c.sku.manufacturer))].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <small>우선하려면 선호 제조사 목적함수를 선택하세요.</small>
        </label>
        <div>
          <b>필수 부품</b>
          <p className="hint">{CATEGORIES.join(" · ")}</p>
          <b>잠금 유지</b>
          <p data-testid="optimizer-locks">
            {draft.preferences.locked.join(" · ") || "없음"} · Builder에서 설정
          </p>
          <small>
            전력 목적은 데이터 부족으로 미지원입니다. Blender 성능 목적은 지원
            CPU의 동일 장면 실측에 한정합니다.
          </small>
        </div>
      </fieldset>
      <div className="button-row">
        <button
          className="primary"
          disabled={running || busy || !catalog.length}
          onClick={() => void search()}
        >
          {running ? "탐색 중…" : "구성 탐색"}
        </button>
        {running && <button onClick={() => void cancel()}>탐색 취소</button>}
        <span aria-live="polite">
          {running
            ? "실제 엔진 탐색 중"
            : report
              ? stateLabels[report.status]
              : "탐색 준비"}
        </span>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {report && (
        <div data-testid="optimizer-results">
          <h3>{stateLabels[report.status]}</h3>
          <p>
            {report.optimality.guaranteed
              ? "선택한 정책·카탈로그·입력 가격·지원 목적의 탐색 공간 안에서 최적성을 확인했습니다."
              : "최적성이 확인되지 않았습니다."}{" "}
            {report.coverageIncomplete &&
              "사양 또는 목적함수 데이터가 부족한 조건이 있습니다."}
          </p>
          {!report.candidates.length && (
            <p>
              현재 조건의 후보가 없습니다. 아래 제외 근거를 확인하고
              예산·잠금·데이터 정책을 조정하세요.
            </p>
          )}
          {report.candidates.map((c, index) => (
            <article className="optimizer-candidate" key={c.id}>
              <div className="section-heading">
                <h3>후보 {index + 1}</h3>
                <strong>{money(c.totalPrice)}</strong>
              </div>
              <p>
                {c.provisional
                  ? "잠정 후보 · 전체 검사 미확인"
                  : "선언한 검사 범위 내 검증됨"}{" "}
                · <Status status={c.compatibility.aggregateStatus} />
              </p>
              <dl className="optimizer-objectives">
                {report.objectives.map((o) => (
                  <div key={o}>
                    <dt>{objectiveLabels[o]}</dt>
                    <dd>
                      {o === "cost" || o === "additionalCost"
                        ? money(c.objectiveValues[o]!)
                        : o === "workloadPerformance"
                          ? `${(Number(c.objectiveValues[o]) / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 3 })} samples/min · CPU 장면`
                          : c.objectiveValues[o]}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="hint">
                예상 전력:{" "}
                {c.power.estimatedSystemLoad
                  ? `${Number(c.power.estimatedSystemLoad.lowerMw) / 1000}–${Number(c.power.estimatedSystemLoad.upperMw) / 1000} W (명시된 DC 범위 합)`
                  : "데이터 부족 · 총 소비전력을 추정하지 않았습니다."}
              </p>
              <p>
                현재 구성에서 변경:{" "}
                {c.explanation.changedCategories.join(" · ") || "없음"}
              </p>
              <div className="button-row">
                <button
                  onClick={() => setInspected(inspected === c.id ? "" : c.id)}
                >
                  후보 검사
                </button>
                <button disabled={busy} onClick={() => void compare(c)}>
                  현재 구성과 비교
                </button>
                <button
                  disabled={busy || !draft.buildId}
                  onClick={() => void onSave(pricedCandidate(c), true)}
                >
                  실험 Branch로 저장
                </button>
                <button
                  disabled={busy}
                  onClick={() => void onSave(pricedCandidate(c), false)}
                >
                  새 견적으로 저장
                </button>
              </div>
              {!draft.buildId && (
                <small>Branch를 만들려면 현재 견적을 먼저 저장하세요.</small>
              )}
              {inspected === c.id && (
                <div
                  className="optimizer-inspection"
                  data-testid="candidate-inspection"
                >
                  <h4>선택 부품과 검사 근거</h4>
                  <ul>
                    {c.snapshot.installations.map((x) => (
                      <li key={x.slotKey}>
                        {x.slotKey} · {x.componentSnapshot.sku.displayName} ×{" "}
                        {x.quantity}
                      </li>
                    ))}
                  </ul>
                  {c.compatibility.results.map((r) => (
                    <details key={r.ruleId}>
                      <summary>
                        {ruleNames[r.ruleId] || r.ruleId} · {r.status}
                      </summary>
                      <pre>{JSON.stringify(r.explanationArgs, null, 2)}</pre>
                      <p>
                        {r.missingFields.length
                          ? `필요한 자료: ${r.missingFields.join(", ")}`
                          : r.explanationCode}
                      </p>
                      <small>
                        출처: {r.evidenceRefs.join(", ") || "사용자 요구사항"} ·{" "}
                        {r.ruleVersion}
                      </small>
                    </details>
                  ))}
                  <p className="hint">
                    {c.compatibility.limitations.join(" ")}
                  </p>
                </div>
              )}
              {comparison?.candidateId === c.id && (
                <div data-testid="candidate-comparison" className="callout">
                  <h4>현재 초안과 비교</h4>
                  <p>
                    가격 변화:{" "}
                    {comparison.diff.costDelta === null
                      ? "가격 데이터 부족"
                      : signedMoney(comparison.diff.costDelta)}
                  </p>
                  <p>
                    교체:{" "}
                    {comparison.diff.replaced
                      .map((x) => x.slotKey)
                      .join(" · ") || "없음"}{" "}
                    · 추가:{" "}
                    {comparison.diff.added.map((x) => x.slotKey).join(" · ") ||
                      "없음"}
                  </p>
                  <small>
                    현재 카탈로그 가격 기준. 기존 9개 Inspector 규칙의 변화와
                    후보의 v1 검사 범위는 구분됩니다.
                  </small>
                </div>
              )}
            </article>
          ))}
          <details className="optimizer-statistics">
            <summary>탐색 상세 · 통계와 제외 근거</summary>
            <dl>
              {Object.entries(report.statistics).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    {typeof v === "number" && !Number.isInteger(v)
                      ? v.toFixed(2)
                      : v}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              {report.strategy} · {report.engineVersion} ·{" "}
              {report.datasetVersion}
            </p>
            <p>
              탐색 완료 {String(report.searchComplete)} · 전체 frontier{" "}
              {String(report.frontierComplete)} · 반환 제한{" "}
              {String(report.resultsTruncated)}
            </p>
            <pre>{JSON.stringify(report.conflicts, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}
