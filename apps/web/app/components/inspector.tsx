"use client";
import {
  money,
  ruleNames,
  fieldNames,
  describe,
  type Evaluation,
  type ComponentCategory,
  type Preferences,
  type CompatibilityResult,
} from "../model";
import { Icon, Status, ErrorBox, Skeleton } from "./ui";
import type { ConstraintReport } from "../../../../packages/engine-reference/src/domain";
const requirements: Record<string, string> = {
  "COMP-01": "CPU와 메인보드의 소켓이 같아야 합니다.",
  "COMP-04": "CPU·보드·메모리의 DDR 규격을 일치시키세요.",
  "COMP-05":
    "키트 수량을 포함한 모듈 수와 총 용량이 슬롯·최대 용량 이하여야 합니다.",
  "COMP-07": "케이스가 메인보드 폼팩터를 지원해야 합니다.",
  "COMP-08": "GPU 길이는 케이스 최대 허용 길이 이하여야 합니다.",
  "COMP-09": "쿨러 높이는 케이스 최대 허용 높이 이하여야 합니다.",
  "COMP-10": "쿨러가 CPU 소켓을 지원해야 합니다.",
  "COMP-PSU": "PSU 정격을 GPU의 가상 권고 용량과 비교합니다.",
  "COMP-REQUIRED": "현재 규칙 세트는 8개 필수 카테고리를 검사합니다.",
};
function argument(path: string, value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value))
    return JSON.stringify(value);
  return describe(path.split(".").at(-1)!, {
    state: "Known",
    value: value as string,
    evidenceRefs: [],
  });
}
function Rule({
  r,
  onResolve,
}: {
  r: CompatibilityResult;
  onResolve: (c: ComponentCategory) => void;
}) {
  return (
    <details
      className={`rule ${r.status}`}
      data-testid={r.ruleId}
      open={r.status === "Incompatible"}
    >
      <summary>
        <span>
          <span className="rule-title">{ruleNames[r.ruleId] || r.ruleId}</span>
          <small>
            {r.ruleId} · {r.severity}
          </small>
        </span>
        <Status status={r.status} compact />
      </summary>
      <div className="rule-content">
        <p>{requirements[r.ruleId]}</p>
        <dl>
          {Object.entries(r.explanationArgs).map(([key, value]) => (
            <div key={key}>
              <dt>
                {key.includes(".")
                  ? `${key.split(".")[0]} · ${fieldNames[key.split(".")[1]] || key}`
                  : key === "missingCategories"
                    ? "미선택 카테고리"
                    : key}
              </dt>
              <dd>{argument(key, value)}</dd>
            </div>
          ))}
        </dl>
        {r.missingFields.length > 0 && (
          <p>미확인 자료: {r.missingFields.join(", ")}</p>
        )}
        {r.status !== "Compatible" && (
          <p className="resolution">
            해결 방법:{" "}
            {r.missingFields.length
              ? "누락 부품을 선택하거나 확인 가능한 사양의 부품으로 교체하세요."
              : "관련 부품을 교체하거나 키트 수량을 조정하세요."}
          </p>
        )}
        <div className="rule-actions">
          {Array.from(
            new Set([
              ...r.relatedInstallationIds.map((x) => x.replace("slot-", "")),
              ...r.missingFields.map((x) => x.split(".")[0]),
            ]),
          )
            .filter((x) =>
              [
                "CPU",
                "GPU",
                "Motherboard",
                "Memory",
                "Storage",
                "PSU",
                "Case",
                "Cooler",
              ].includes(x),
            )
            .map((c) => (
              <button key={c} onClick={() => onResolve(c as ComponentCategory)}>
                {c} 확인
              </button>
            ))}
        </div>
        <small>근거: {r.evidenceRefs.join(", ") || "선택 부품 없음"}</small>
      </div>
    </details>
  );
}
export function Inspector({
  evaluation,
  extended,
  extendedError,
  error,
  count,
  preferences,
  onResolve,
  onRetry,
}: {
  evaluation: Evaluation | null;
  extended: ConstraintReport | null;
  extendedError: string;
  error: string;
  count: number;
  preferences: Preferences;
  onResolve: (c: ComponentCategory) => void;
  onRetry: () => void;
}) {
  const price = evaluation?.price;
  const report = evaluation?.compatibility;
  const cost = BigInt(price?.knownSubtotal || "0");
  const budget = preferences.budget ? BigInt(preferences.budget) : null;
  const percent = budget ? Number((cost * 100n) / budget) : 0;
  return (
    <aside className="inspector" aria-label="구성 Inspector">
      <div className="inspector-title">
        <Icon name="sliders" />
        <h2>Inspector</h2>
        <span className="tag">LIVE</span>
      </div>
      <section>
        <div className="eyebrow">
          {price?.isComplete ? "TOTAL ESTIMATE" : "KNOWN SUBTOTAL"} ·{" "}
          {price?.isFixture === false ? "USER PRICE" : "FIXTURE"}
        </div>
        <div className="total" data-testid="total">
          {price ? money(price.knownSubtotal) : "—"}
        </div>
        <small>
          {price?.isFixture === false
            ? "사용자 입력 KRW · 세금 미확인 · 배송 제외"
            : "가상 KRW · 배송 제외 · 실제 구매 가격 아님"}
        </small>
        {evaluation?.additionalPurchase && (
          <p data-testid="additional-cost">
            추가 구매 비용:{" "}
            {evaluation.additionalPurchase.isComplete
              ? money(String(evaluation.additionalPurchase.knownSubtotal))
              : "가격 미확보"}{" "}
            · 보유 부품 제외
          </p>
        )}
        {price && !price.isComplete && (
          <p className="inline-warning">
            가격 미확인 {price.missing.length}개 · 확인된 부분합
          </p>
        )}
        <div className="budget-line">
          <span>예산 사용</span>
          <strong>{budget ? `${percent}%` : "미설정"}</strong>
        </div>
        <div
          className={`meter ${percent > 100 ? "over" : ""}`}
          role="meter"
          aria-label="예산 사용률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, percent))}
        >
          <i style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
        </div>
        {budget && (
          <small>
            {money(preferences.budget)} 중{" "}
            {price?.isComplete && cost > budget ? (
              <span className="danger-text">
                {money((cost - budget).toString())} 초과
              </span>
            ) : price?.isComplete ? (
              `${money((budget - cost).toString())} 남음`
            ) : (
              "가격 누락 · 예산 충족 미확인"
            )}
          </small>
        )}
      </section>
      <section>
        <div className="section-heading">
          <h3>Build completeness</h3>
          <span className="mono">{count} / 8</span>
        </div>
        <div
          className="completion-blocks"
          role="img"
          aria-label={`필수 부품 ${count}개 선택`}
        >
          {Array.from({ length: 8 }, (_, i) => (
            <i key={i} className={i < count ? "filled" : ""} />
          ))}
        </div>
        <p className="hint">
          {count === 8
            ? "필수 부품 선택 완료. 규칙 결과를 확인하세요."
            : `${8 - count}개 필수 부품이 남았습니다.`}
        </p>
      </section>
      <section>
        <h3>Compatibility · 초기 검사</h3>
        {error ? (
          <ErrorBox retry={onRetry}>{error}</ErrorBox>
        ) : !evaluation ? (
          <Skeleton />
        ) : (
          <>
            <div data-testid="compatibility-status">
              <Status status={report!.aggregateStatus} />
              {!report!.complete && (
                <p className="hint">불완전한 구성 · 필수 부품을 선택하세요</p>
              )}
            </div>
            <div className="status-counts">
              {[
                ["Incompatible", "오류"],
                ["Warning", "주의"],
                ["Unknown", "미확인"],
              ].map(([s, label]) => (
                <div key={s}>
                  <strong className={s}>
                    {report!.results.filter((r) => r.status === s).length}
                  </strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div className="rules">
              {report!.results.map((r) => (
                <Rule key={r.ruleId} r={r} onResolve={onResolve} />
              ))}
            </div>
          </>
        )}
      </section>
      <section data-testid="extended-compatibility">
        <h3>Engine v1 · 확장 제약</h3>
        {extendedError ? (
          <ErrorBox retry={onRetry}>{extendedError}</ErrorBox>
        ) : !extended ? (
          <Skeleton />
        ) : (
          <>
            <Status status={extended.aggregateStatus} />
            <p className="hint">
              {extended.verified
                ? "선언한 확장 검사 범위에서 검증됨"
                : "확장 규칙 전체 검증이 완료되지 않았습니다."}
            </p>
            <details>
              <summary>확장 규칙과 미확인 자료</summary>
              {extended.results
                .filter((r) => r.ruleId.startsWith("V1-"))
                .map((r) => (
                  <details key={r.ruleId}>
                    <summary>
                      {r.ruleId} · {r.status}
                    </summary>
                    <p>{r.missingFields.join(" · ") || r.explanationCode}</p>
                    <pre>{JSON.stringify(r.explanationArgs, null, 2)}</pre>
                  </details>
                ))}
            </details>
          </>
        )}
      </section>
      <section className="limitations">
        <h3>Data availability</h3>
        <p>
          예상 소비전력 · FPS · 성능 예측 <b>미지원</b>
        </p>
        <p>
          Blender CPU 실측은 지원 부품을 선택한 뒤 Simulation에서 확인하세요.
          PSU 권고 비교는 전력 추정치가 아닙니다. 확장 엔진은 BIOS · 커넥터 ·
          슬롯 공유의 명시적 사양을 검사하며, 자료가 없으면 미확인으로 남깁니다.
        </p>
        <p>
          표시된 {report?.coverage.applicable || 9}개 초기 호환성 규칙 범위이며,
          실제 장착 가능성을 보장하지 않습니다.
        </p>
        <details>
          <summary>평가 버전과 시각</summary>
          <small>
            {evaluation?.context.engineVersion} /{" "}
            {evaluation?.context.rulesetVersion}
            <br />
            {evaluation?.context.evaluatedAt}
            <br />
            {evaluation?.context.inputHash}
          </small>
        </details>
      </section>
    </aside>
  );
}
