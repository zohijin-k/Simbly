"use client";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { download, isDirty, type Draft, type CatalogItem } from "../model";
import type { Component } from "../../../../packages/contracts/src/generated";
import type {
  GeometryReport,
  GeometryRecord,
  Fact,
} from "../../../../packages/engine-reference/src/geometry";
import type { DisplayModel } from "./assembly-canvas";
const Canvas = lazy(() => import("./assembly-canvas"));
type Report = GeometryReport & {
  inputHash: string;
  geometryRecords: GeometryRecord[];
  evaluatedComponents: Component[];
};
const fact = (f: Fact | undefined) =>
  f?.state === "Known" ? f.value : undefined;
const geometryFieldNames: Record<string, string> = {
  lengthUm: "길이",
  widthUm: "폭",
  thicknessUm: "두께",
  dimensionsUm: "외형 (X × Y × Z)",
  boardSizeUm: "보드 크기",
  maxGpuLengthUm: "GPU 최대 길이",
  maxGpuThicknessUm: "GPU 최대 두께",
  maxCoolerHeightUm: "쿨러 최대 높이",
  maxPsuLengthUm: "PSU 최대 길이",
  supportedBoardForms: "지원 메인보드",
  supportedPsuForms: "지원 PSU",
  radiatorSupport: "라디에이터 지원 (mm)",
  frontBaseline: "전면 팬 기준",
  conditions: "설치 조건",
  heightUm: "높이",
  ramClearanceUm: "RAM 높이 한도",
  formFactor: "폼팩터",
  coupledClearance: "GPU · 쿨러 연동",
  geometry: "공간 사양",
};
function displayFact(key: string, f: Fact) {
  if (f.state !== "Known") return "미확인";
  if (key.endsWith("Um"))
    return Array.isArray(f.value)
      ? f.value.map((n) => Number(n) / 1000).join(" × ") + " mm"
      : Number(f.value) / 1000 + " mm";
  if (Array.isArray(f.value)) return f.value.length ? f.value.join(" · ") : "—";
  if (typeof f.value === "boolean") return f.value ? "있음" : "없음";
  return typeof f.value === "string" ? f.value : JSON.stringify(f.value);
}
const names: Record<string, string> = {
  "GEO-GPU-LENGTH": "GPU 길이",
  "GEO-COOLER-HEIGHT": "CPU 쿨러 높이",
  "GEO-GPU-THICKNESS": "GPU 두께",
  "GEO-BOARD-FORM": "메인보드 폼팩터",
  "GEO-PSU-FORM": "PSU 폼팩터",
  "GEO-RAM-COOLER": "RAM · 쿨러 간격",
  "GEO-FRONT-RADIATOR": "전면 라디에이터",
  "GEO-AABB": "근사 간섭",
  "GEO-PLACEMENT-COVERAGE": "장착 좌표 범위",
};
const colors: Record<string, string> = {
  Case: "#8da4b5",
  GPU: "#67d4b0",
  Motherboard: "#80aaff",
  CPU: "#e6b773",
  Cooler: "#b49bf5",
  Memory: "#ef97b2",
  PSU: "#e0c067",
  Storage: "#77cfde",
};
const views: Record<
  string,
  { size: [number, number, number]; position: [number, number, number] }
> = {
  Case: { size: [430, 465, 225], position: [215, 232.5, 112.5] },
  Motherboard: { size: [230, 270, 8], position: [135, 280, 20] },
  GPU: { size: [240, 40, 100], position: [180, 170, 100] },
  CPU: { size: [45, 45, 4], position: [120, 350, 35] },
  Cooler: { size: [90, 90, 90], position: [120, 350, 90] },
  Memory: { size: [8, 110, 30], position: [200, 325, 55] },
  PSU: { size: [150, 86, 150], position: [100, 50, 110] },
  Storage: { size: [65, 6, 22], position: [150, 250, 40] },
};
export function Assembly({
  draft,
  catalog,
}: {
  draft: Draft;
  catalog: CatalogItem[];
}) {
  const [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [loading, setLoading] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]),
    [selected, setSelected] = useState(""),
    [exploded, setExploded] = useState(0),
    [margin, setMargin] = useState("0"),
    [front, setFront] = useState(false),
    [thickness, setThickness] = useState("27"),
    [fan, setFan] = useState("25"),
    [show2D, setShow2D] = useState(false),
    [fallback, setFallback] = useState(false);
  const real = draft.components.some((s) =>
    s.componentVersionId.includes("@real-pc-"),
  );
  const saved = !!draft.expectedHead && !isDirty(draft);
  const validMm = (v: string) =>
    /^\d{1,4}(\.\d{1,3})?$/.test(v) && Number(v) <= 1000;
  useEffect(() => {
    const abort = new AbortController();
    setReport(null);
    setError("");
    setLoading(false);
    if (!real || !draft.components.length) return;
    if (!validMm(margin) || (front && (!validMm(thickness) || !validMm(fan)))) {
      setError("치수는 0~1000 mm, 소수점 셋째 자리까지 입력하세요.");
      return;
    }
    setLoading(true);
    const parameters = {
      safetyMarginUm: Math.round(Number(margin) * 1000),
      frontRadiator: front
        ? {
            thicknessUm: Math.round(Number(thickness) * 1000),
            fanThicknessUm: Math.round(Number(fan) * 1000),
            offsetUm: 0,
          }
        : null,
    };
    const timer = setTimeout(() => {
      const path = saved
        ? `/builds/${draft.buildId}/revisions/${draft.expectedHead}/geometry`
        : "/geometry-evaluations";
      void api<Report>(
        path,
        { ...(saved ? {} : { components: draft.components }), parameters },
        undefined,
        abort.signal,
      )
        .then((r) => {
          if (!abort.signal.aborted) setReport(r);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setError(e.message);
        })
        .finally(() => {
          if (!abort.signal.aborted) setLoading(false);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [
    draft.buildId,
    draft.expectedHead,
    draft.components,
    real,
    saved,
    margin,
    front,
    thickness,
    fan,
    retry,
  ]);
  const models = useMemo(() => {
    const components =
      report?.evaluatedComponents ??
      draft.components.flatMap((s) => {
        const c = catalog.find((c) => c.id === s.componentVersionId);
        return c ? [c] : [];
      });
    return components.map((c) => {
      const fields = report?.geometryRecords.find(
        (r) => r.componentVersionId === c.id,
      )?.fields;
      const size = fact(fields?.dimensionsUm),
        fullDimensions = Array.isArray(size) && size.length === 3;
      const view = views[c.sku.category],
        dimensions = (
          fullDimensions ? (size as number[]).map((n) => n / 1000) : view.size
        ) as [number, number, number];
      return {
        id: c.id,
        category: c.sku.category,
        name: c.sku.displayName,
        size: dimensions,
        position:
          c.sku.category === "Case"
            ? (dimensions.map((n) => n / 2) as [number, number, number])
            : view.position,
        fullDimensions,
        color: colors[c.sku.category],
      } satisfies DisplayModel;
    });
  }, [report, draft.components, catalog]);
  const active = models.find((m) => m.id === selected);
  const activeRecord = report?.geometryRecords.find(
    (r) => r.componentVersionId === selected,
  );
  return (
    <section className="assembly-panel" aria-label="가상 조립 및 공간 분석">
      <div className="assembly-heading">
        <div>
          <div className="eyebrow">VIRTUAL ASSEMBLY / SPATIAL ENGINEERING</div>
          <h2>구성을 공간으로 살펴보세요</h2>
          <p>
            {saved ? "저장된 Revision 분석" : "저장 전 초안 분석"} · 장착 위치는
            개략 배치입니다.
          </p>
        </div>
        <span className="assembly-badge">규격 기반 · 정밀 CAD 아님</span>
      </div>
      {!real && (
        <div className="assembly-note">
          실제 공간 분석은 Builder에서 실제 카탈로그를 선택한 구성에 제공됩니다.
          현재 Fixture는 시각화용 개략도입니다.
        </div>
      )}
      <div className="assembly-toolbar">
        <label>
          분해도{" "}
          <input
            aria-label="분해도"
            type="range"
            min="0"
            max="160"
            value={exploded}
            onChange={(e) => setExploded(Number(e.target.value))}
          />
        </label>
        <label>
          사용자 여유 (mm)
          <input
            aria-label="사용자 공간 여유"
            inputMode="decimal"
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
          />
        </label>
        <button aria-pressed={show2D} onClick={() => setShow2D((x) => !x)}>
          {show2D ? "3D 보기" : "2D 보기"}
        </button>
        <button
          disabled={!report}
          onClick={() => download(report, "simbly-spatial-analysis.json")}
        >
          분석 JSON 저장
        </button>
      </div>
      <div className="assembly-layout">
        <div className="assembly-stage">
          {show2D ? (
            <div className="assembly-projection">
              <svg viewBox="0 0 520 560" role="img" aria-label="2D 조립 개략도">
                <text x="24" y="28" fill="currentColor">
                  측면 투영 · 위치는 개략도
                </text>
                {models
                  .filter((m) => !hidden.includes(m.id))
                  .map((m) => (
                    <g key={m.id} onClick={() => setSelected(m.id)}>
                      <rect
                        x={m.position[0] - m.size[0] / 2 + 25}
                        y={510 - m.position[1] - m.size[1] / 2}
                        width={m.size[0]}
                        height={m.size[1]}
                        fill={m.color}
                        fillOpacity={m.category === "Case" ? 0.06 : 0.3}
                        stroke={selected === m.id ? "white" : m.color}
                      />
                      <text
                        x={m.position[0] - m.size[0] / 2 + 28}
                        y={510 - m.position[1]}
                        fill={m.color}
                        fontSize="12"
                      >
                        {m.category}
                      </text>
                    </g>
                  ))}
              </svg>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="assembly-fallback">3D 모듈 준비 중…</div>
              }
            >
              <Canvas
                models={models}
                hidden={hidden}
                selected={selected}
                exploded={exploded}
                onSelect={setSelected}
                onFallback={setFallback}
              />
            </Suspense>
          )}
          <div className="assembly-caption">
            +X 전면 · +Y 위 · +Z 측면 패널 / 원점: 후면·하단·좌측
            <br />
            실선 박스: 확보한 외형 치수 · 반투명 기호: 치수 미확보 · 모든 배치
            위치는 표시 전용
          </div>
        </div>
        <aside className="assembly-parts" aria-label="조립 부품 목록">
          <h3>부품 · 표시</h3>
          {models.length === 0 ? (
            <p>Builder에서 부품을 선택하세요.</p>
          ) : (
            models.map((m) => (
              <div
                key={m.id}
                className={
                  selected === m.id ? "assembly-part selected" : "assembly-part"
                }
              >
                <button
                  aria-pressed={selected === m.id}
                  onClick={() => setSelected(m.id)}
                >
                  <span>
                    <span aria-hidden="true" style={{ color: m.color }}>
                      ●
                    </span>{" "}
                    {m.category}
                  </span>
                  <strong>{m.name}</strong>
                  <small>
                    {m.fullDimensions
                      ? m.size.join(" × ") + " mm"
                      : "외형 치수 미확보 · 기호"}
                  </small>
                </button>
                <label>
                  <input
                    type="checkbox"
                    aria-label={`${m.category} 표시`}
                    checked={!hidden.includes(m.id)}
                    onChange={(e) =>
                      setHidden((h) =>
                        e.target.checked
                          ? h.filter((id) => id !== m.id)
                          : [...h, m.id],
                      )
                    }
                  />{" "}
                  표시
                </label>
              </div>
            ))
          )}
        </aside>
      </div>
      <p className="assembly-note">
        분해도·숨김·시점 변경은 분석 입력을 바꾸지 않습니다. 3D 외형은 제조사
        메시가 아닌 규격 박스입니다. 내부 장착점·케이블 굽힘·정밀 간섭·열 해석은
        확인하지 않습니다.
      </p>
      <details>
        <summary>전면 라디에이터 가정</summary>
        <label>
          <input
            aria-label="전면 라디에이터 사용"
            type="checkbox"
            checked={front}
            onChange={(e) => setFront(e.target.checked)}
          />{" "}
          전면 라디에이터 사용
        </label>
        {front && (
          <div className="assembly-toolbar">
            <label>
              라디에이터 두께 (mm)
              <input
                aria-label="라디에이터 두께"
                value={thickness}
                onChange={(e) => setThickness(e.target.value)}
              />
            </label>
            <label>
              팬 두께 (mm)
              <input
                aria-label="라디에이터 팬 두께"
                value={fan}
                onChange={(e) => setFan(e.target.value)}
              />
            </label>
            <p>
              사용자 가정입니다. 케이스의 기준 팬·장착 오프셋 자료가 없으면
              결과는 미확인입니다.
            </p>
          </div>
        )}
      </details>
      {loading && <p role="status">공간 규칙 평가 중…</p>}
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => setRetry((n) => n + 1)}>
            공간 분석 재시도
          </button>
        </div>
      )}
      {report && (
        <>
          <div className="assembly-results" data-testid="spatial-results">
            <h3>
              공간 규칙 <small>확정 수치 / 잠정 경고 / 미확인</small>
            </h3>
            {report.results.map((r, i) => (
              <article
                key={r.ruleId + i}
                className={`spatial-result spatial-${r.status}`}
              >
                <div>
                  <strong>{names[r.ruleId] ?? r.ruleId}</strong>
                  <span>
                    {r.status} · {r.evidence}
                  </span>
                </div>
                <p>
                  {r.gapUm === null
                    ? "—"
                    : r.ruleId.endsWith("FORM")
                      ? r.numericOutcome
                      : `${r.gapUm / 1000} mm 여유 · ${r.numericOutcome}`}
                </p>
                <small>{r.message}</small>
                <button onClick={() => setSelected(r.affected[0] ?? "")}>
                  관련 부품 강조
                </button>
                {r.evidenceRefs.length > 0 && (
                  <details>
                    <summary>근거 {r.evidenceRefs.length}개</summary>
                    {r.evidenceRefs.map((ref) =>
                      ref.startsWith("https://") ? (
                        <a
                          key={ref}
                          href={ref}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {ref}
                        </a>
                      ) : (
                        <small key={ref}>{ref}</small>
                      ),
                    )}
                  </details>
                )}
              </article>
            ))}
          </div>
          <details className="assembly-reproduction">
            <summary>분석 버전 및 재현 정보</summary>
            <dl>
              <dt>Build Revision</dt>
              <dd data-testid="spatial-revision">
                {report.buildRevisionId ?? "저장 전 초안"}
              </dd>
              <dt>Catalog</dt>
              <dd>{report.catalogVersion}</dd>
              <dt>Geometry</dt>
              <dd>{report.geometryVersion}</dd>
              <dt>Engine / Rules</dt>
              <dd>
                {report.engineVersion} / {report.ruleset}
              </dd>
              <dt>Evidence</dt>
              <dd>{report.evidenceLevel}</dd>
              <dt>입력 SHA-256</dt>
              <dd data-testid="spatial-hash">{report.inputHash}</dd>
              <dt>적용 규칙</dt>
              <dd>{report.appliedConstraintRules.join(", ")}</dd>
            </dl>
          </details>
        </>
      )}
      <details open={show2D || fallback} className="assembly-spec-table">
        <summary>2D 규격표 · 근거 및 누락 사양</summary>
        <div className="assembly-table-scroll">
          <table>
            <thead>
              <tr>
                <th>부품</th>
                <th>사양</th>
                <th>값</th>
                <th>근거 수준</th>
              </tr>
            </thead>
            <tbody>
              {models.flatMap((m) => {
                const fields = report?.geometryRecords.find(
                  (r) => r.componentVersionId === m.id,
                )?.fields;
                return Object.entries(
                  fields ?? {
                    geometry: {
                      state: "Unknown",
                      reason: "치수 미확보",
                    } as Fact,
                  },
                )
                  .filter(([key]) => key !== "bounds")
                  .map(([key, f]) => (
                    <tr key={m.id + key}>
                      <td>{m.category}</td>
                      <td>{geometryFieldNames[key] ?? key}</td>
                      <td>{displayFact(key, f)}</td>
                      <td>{f.state === "Known" ? f.evidence : "Unknown"}</td>
                    </tr>
                  ));
              })}
            </tbody>
          </table>
        </div>
      </details>
      {active && (
        <section className="assembly-selected" aria-label="선택 부품 공간 정보">
          <h3>{active.name}</h3>
          <p>
            {active.fullDimensions
              ? `${active.size.join(" × ")} mm 외형 · 배치 좌표는 개략도`
              : "외형 및 장착점 미확보"}
          </p>
          {Object.entries(activeRecord?.fields ?? {})
            .filter(([, f]) => f.state === "Known")
            .map(
              ([key, f]) =>
                f.state === "Known" && (
                  <small key={key}>
                    {geometryFieldNames[key] ?? key} · {f.evidence} ·{" "}
                    {f.observedAt ?? "관측일 미제공"}{" "}
                    {f.refs.map((ref) =>
                      ref.startsWith("https://") ? (
                        <a
                          key={ref}
                          href={ref}
                          target="_blank"
                          rel="noreferrer"
                        >
                          공식 근거
                        </a>
                      ) : null,
                    )}
                  </small>
                ),
            )}
        </section>
      )}
    </section>
  );
}
