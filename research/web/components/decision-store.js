import {
  EMPTY_DECISION,
  validDecision,
  addCandidate,
  updateCandidate,
} from "../../../engine/decision/review.mjs";
import { localBox } from "./review-store.js";
const stores = new WeakMap();
export function decisionStore(ctx) {
  if (!stores.has(ctx))
    stores.set(
      ctx,
      localBox(
        "decision-review.1",
        (d) => validDecision(d, ctx.macCatalog, ctx.macTemplate),
        EMPTY_DECISION,
      ),
    );
  return stores.get(ctx);
}
export function includeCurrentCandidate(ctx, selection) {
  const store = decisionStore(ctx);
  const next = ctx.decisionEditingId
    ? updateCandidate(
        store.value,
        ctx.decisionEditingId,
        selection,
        ctx.macCatalog,
        ctx.macTemplate,
      )
    : addCandidate(store.value, selection, ctx.macCatalog, ctx.macTemplate);
  delete ctx.decisionEditingId;
  store.write(next);
  return next;
}
