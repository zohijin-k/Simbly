import {
  makeMacModel,
  normalizeMacPicks,
  selectMacOption,
} from "../../../engine/configuration/catalog.mjs";
import { save } from "../../store.js";

// Carry a visible comparison capacity as a selection, never as a product requirement.
// Demo app demands, file libraries, FPS and CPU multipliers are deliberately not copied.
export function carryExperienceSelection(ctx, experience, capacityGb) {
  const group =
    experience === "memory"
      ? "memory"
      : experience === "storage"
        ? "storage"
        : null;
  if (!group) return;
  const service = ctx.state.service;
  const gb =
    capacityGb ??
    (group === "memory" ? service.memory.focusCap : service.storage.capacityGb);
  const entry = ctx.macCatalog.models.find((m) => m.id === service.mac.modelId);
  if (!entry || !Number.isFinite(gb)) return;
  const mac = makeMacModel(ctx.macTemplate, entry);
  const option = mac.groups
    .find((g) => g.id === group)
    .options.find((o) => o.gb === gb);
  ctx.purchaseHandoff = { group, gb, applied: !!option };
  if (!option) return;
  service.mac.picks = selectMacOption(
    mac,
    normalizeMacPicks(mac, service.mac.picks),
    group,
    option.id,
  );
  service.mac.modelPicks ??= {};
  service.mac.modelPicks[entry.id] = { ...service.mac.picks };
  save();
}
