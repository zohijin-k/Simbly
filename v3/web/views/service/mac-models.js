import {
  validateMacCatalog,
  makeMacModel,
  normalizeMacPicks,
  selectMacOption,
} from "../../../engine/configuration/catalog.mjs";
export { validateMacCatalog, makeMacModel, normalizeMacPicks, selectMacOption };
export function activateMacModel(ctx, id, { syncExperience = true } = {}) {
  const entry =
    ctx.macCatalog.models.find((m) => m.id === id) ??
    ctx.macCatalog.models.find((m) => m.id === "air13-m5") ??
    ctx.macCatalog.models[0];
  const state = ctx.state.service.mac;
  const previous = ctx.mac;
  const next = makeMacModel(ctx.macTemplate, entry);
  state.modelPicks ??= {};
  if (state.modelId && previous?.model.id === state.modelId)
    state.modelPicks[state.modelId] = { ...state.picks };
  state.picks = normalizeMacPicks(
    next,
    state.modelPicks[entry.id] ?? state.picks,
    previous,
  );
  state.modelId = entry.id;
  if (syncExperience) {
    ctx.state.service.memory.focusCap = next.groups[1].options.find(
      (o) => o.id === state.picks.memory,
    ).gb;
    const storageGb = next.groups[2].options.find(
      (o) => o.id === state.picks.storage,
    ).gb;
    ctx.state.service.storage.capacityGb = storageGb;
    ctx.state.service.storage.extraCap = storageGb;
  }
  ctx.mac = next;
  return next;
}
