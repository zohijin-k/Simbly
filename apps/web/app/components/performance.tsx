"use client";
import { useState } from "react";
import type { Evaluation, Selection, ComponentCategory } from "../model";
import type { Profile } from "../../../../packages/engine-reference/src/performance";
import { comparePerformance } from "../../../../packages/engine-reference/src/performance";
import { api } from "../api";
export function PerformancePanel({
  evaluation,
}: {
  evaluation: Evaluation | null;
}) {
  const [workload, setWorkload] = useState("Blender CPU");
  const result = evaluation?.performance?.find((p) => p.workload === workload);
  const profiles = (result?.profiles ?? []) as Profile[];
  return (
    <section className="performance-panel" aria-label="실측 성능 분석">
      <div className="eyebrow">EMPIRICAL PERFORMANCE</div>
      <h2>실측으로 확인하는 렌더링 성능</h2>
      <small>
        현재 초안의 새 평가 · 저장된 Revision 결과는 What-if 비교에서
        확인하세요.
      </small>
      <p>
        Blender 4.3.0 · monster 장면 · CPU · Windows. 장치 단독 결과이며 전체 PC
        성능이나 게임 FPS를 뜻하지 않습니다.
      </p>
      <label>
        지원 작업
        <select value={workload} onChange={(e) => setWorkload(e.target.value)}>
          <option>Blender CPU</option>
        </select>
      </label>
      <p className="tag">Gaming · Unsupported / GPU · Unsupported</p>
      {!result || !profiles.length ? (
        <p role="status">
          Unsupported · 선택한 부품과 정확히 일치하는 측정이 없습니다. 실데이터
          CPU를 선택하세요.
        </p>
      ) : (
        profiles.map((p) => (
          <article className="callout" key={p.key}>
            <h3>{String(result.device)}</h3>
            <strong>
              {p.median.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}{" "}
              samples/min
            </strong>
            <p>
              {p.evidenceType} · 제출 {p.sampleCount}건 · 높을수록 빠름
            </p>
            <p>
              {p.p10 === null
                ? "표본 부족 · 구간 미제공"
                : `관측 p10–p90: ${p.p10.toFixed(2)}–${p.p90!.toFixed(2)} · 미래 예측 구간 아님`}
            </p>
            <p>
              스레드 {p.conditions.threads} · 스크립트{" "}
              {p.conditions.scriptVersion} · 시간 제한 {p.conditions.timeLimit}s
            </p>
            <small>
              {p.datasetVersion} / {String(result.modelVersion)}
            </small>
          </article>
        ))
      )}
      <details>
        <summary>출처와 계산 방법 · 지원 범위</summary>
        <p>
          Blender Open Data 공식 CC0 스냅샷. 정확한 CPU 모델·정규 스레드 수만
          연결하고 Blender 버전·장면 체크섬·백엔드·OS·스크립트·시간 제한별로
          분리한 중앙값입니다. 양의 유효 측정은 이상치 제거 없이 유지합니다.
          메모리, 드라이버, 오버클럭과 전력 설정은 미확인입니다.
        </p>
        <p>
          예측 모델 없음 · 미측정 장치 외삽 없음 · 측정 분포는 신뢰구간이
          아닙니다.
        </p>
        <a
          href="https://opendata.blender.org/about/"
          target="_blank"
          rel="noreferrer"
        >
          Blender Open Data 방법론
        </a>
      </details>
    </section>
  );
}
export function PerformanceComparison({
  before,
  after,
}: {
  before: Evaluation;
  after: Evaluation;
}) {
  const a = (before.performance?.find((x) => x.workload === "Blender CPU")
    ?.profiles ?? []) as Profile[];
  const b = (after.performance?.find((x) => x.workload === "Blender CPU")
    ?.profiles ?? []) as Profile[];
  const rows = a
    .flatMap((x) =>
      b.map((y) => ({ a: x, b: y, result: comparePerformance(x, y) })),
    )
    .filter((x) => x.result.comparable);
  return (
    <section aria-label="Blender 성능 비교">
      <h3>Blender CPU · 저장된 실측 비교</h3>
      {rows.length ? (
        rows.map((x, i) => (
          <p key={i}>
            {x.a.median.toFixed(2)} → {x.b.median.toFixed(2)} samples/min ·{" "}
            {x.result.percent!.toFixed(1)}% · Aggregated · {x.a.sampleCount}/
            {x.b.sampleCount}건
          </p>
        ))
      ) : (
        <p>Comparable하지 않음 · 동일 조건의 충분한 측정값이 없습니다.</p>
      )}
      <p>전력 변화: 데이터 부족 · Gaming: Unsupported</p>
    </section>
  );
}
export function PriceEditor({
  selection,
  onChange,
  disabled,
}: {
  selection: Selection;
  onChange: (x: Selection) => void;
  disabled: boolean;
}) {
  return (
    <div className="user-price">
      <label>
        직접 입력 · 원
        <input
          aria-label={`${selection.slotKey} 직접 가격`}
          inputMode="numeric"
          value={selection.userPrice?.amountMinor ?? ""}
          disabled={disabled}
          placeholder="가격 미확보"
          onChange={(e) => {
            const v = e.target.value;
            if (!/^$|^(0|[1-9]\d{0,29})$/.test(v)) return;
            const { userPrice: _old, ...base } = selection;
            void _old;
            onChange(
              v
                ? {
                    ...base,
                    userPrice: {
                      amountMinor: v,
                      observedAt: new Date().toISOString(),
                    },
                  }
                : base,
            );
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          aria-label={`${selection.slotKey} 이미 보유`}
          checked={!!selection.owned}
          disabled={disabled}
          onChange={(e) => onChange({ ...selection, owned: e.target.checked })}
        />
        이미 보유 · 추가 구매 0원
      </label>
    </div>
  );
}
export function UserCooler({
  onAdd,
}: {
  onAdd: (id: string, category: ComponentCategory) => void;
}) {
  const [name, setName] = useState(""),
    [socket, setSocket] = useState("AM5"),
    [height, setHeight] = useState(""),
    [error, setError] = useState("");
  return (
    <details className="callout">
      <summary>쿨러 직접 등록 · 사용자 제공 사양</summary>
      <p>
        원본 데이터에 쿨러가 없습니다. 구매할 정확한 제품의 장착 소켓과 높이를
        확인해 입력하세요. 입력값은 미검증으로 보존됩니다.
      </p>
      <label>
        제품명
        <input
          aria-label="직접 등록 쿨러 제품명"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        소켓
        <input
          aria-label="직접 등록 쿨러 소켓"
          value={socket}
          onChange={(e) => setSocket(e.target.value)}
        />
      </label>
      <label>
        높이 mm
        <input
          aria-label="직접 등록 쿨러 높이"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
        />
      </label>
      <button
        disabled={!name || !height}
        onClick={() => {
          setError("");
          void api<{ id: string }>("/data/user-coolers", {
            name,
            socket,
            heightMm: height,
          })
            .then((c) => onAdd(c.id, "Cooler"))
            .catch((e) => setError(e.message));
        }}
      >
        쿨러 등록 후 선택
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
