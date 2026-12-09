import {
  labels,
  money,
  signedMoney,
  statuses,
  shortId,
  type BuildDiff,
  type BuildRevision,
} from "../model";
import { Status } from "./ui";
import { PerformanceComparison } from "./performance";
export function Comparison({
  diff,
  before,
  after,
}: {
  diff: BuildDiff;
  before: BuildRevision;
  after: BuildRevision;
}) {
  return (
    <section className="comparison" data-testid="comparison">
      <div className="comparison-head">
        <div>
          <div className="eyebrow">ORIGINAL · {shortId(before.id)}</div>
          <h3>원본 구성</h3>
          <strong>{money(before.evaluation.price.knownSubtotal)}</strong>
          <Status status={before.evaluation.compatibility.aggregateStatus} />
        </div>
        <div>
          <div className="eyebrow">ALTERNATIVE · {shortId(after.id)}</div>
          <h3>대안 구성</h3>
          <strong>{money(after.evaluation.price.knownSubtotal)}</strong>
          <Status status={after.evaluation.compatibility.aggregateStatus} />
        </div>
      </div>
      <div className="cost-delta">
        <span>
          {before.snapshot.dataClass === "fixture"
            ? "가상 비용 차이"
            : "평가 가격 차이"}
        </span>
        <strong>
          {diff.costDelta === null
            ? "가격 누락 · 비교 불가"
            : signedMoney(diff.costDelta)}
        </strong>
      </div>
      <div className="table-wrap">
        <table>
          <caption>구성 변경 사항 · 불변 스냅샷 비교</caption>
          <thead>
            <tr>
              <th scope="col">부품 / 변경</th>
              <th scope="col">원본</th>
              <th scope="col">대안</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["replaced", "변경"],
                ["added", "추가"],
                ["removed", "제거"],
                ["unchanged", "유지"],
              ] as const
            ).flatMap(([key, label]) =>
              diff[key].map((row) => (
                <tr
                  key={row.slotKey}
                  className={key !== "unchanged" ? "changed" : ""}
                >
                  <th scope="row">
                    {labels[row.slotKey]}
                    <small>{label}</small>
                  </th>
                  <td>
                    {row.before
                      ? `${row.before.componentSnapshot.sku.displayName} × ${row.before.quantity}`
                      : "미선택"}
                  </td>
                  <td>
                    {row.after
                      ? `${row.after.componentSnapshot.sku.displayName} × ${row.after.quantity}`
                      : "미선택"}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      {before.snapshot.dataClass === "real" && (
        <>
          <PerformanceComparison
            before={before.evaluation}
            after={after.evaluation}
          />
          <p>
            추가 구매 비용:{" "}
            {before.evaluation.additionalPurchase?.isComplete
              ? money(
                  String(before.evaluation.additionalPurchase.knownSubtotal),
                )
              : "미확인"}{" "}
            →{" "}
            {after.evaluation.additionalPurchase?.isComplete
              ? money(String(after.evaluation.additionalPurchase.knownSubtotal))
              : "미확인"}
          </p>
        </>
      )}
      <h3>호환성 변화</h3>
      {diff.compatibilityDelta.length ? (
        <ul className="diff-rules">
          {diff.compatibilityDelta.map((r) => (
            <li key={r.ruleId}>
              <b>{r.ruleId}</b>
              <span>{statuses[r.before] || r.before}</span>
              <span>→</span>
              <span>{statuses[r.after] || r.after}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">검사 상태의 변화가 없습니다.</p>
      )}
      <p className="source-note">
        게임 FPS·실측 시스템 소비전력은 미지원입니다.{" "}
        {diff.contextChanged
          ? "평가 문맥 버전이 서로 다릅니다."
          : "저장된 사양과 가격을 기준으로 비교합니다."}
      </p>
    </section>
  );
}
