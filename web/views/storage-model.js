import { sv } from "./common.js";
import { save } from "../store/index.js";

export const storageCapacities = (ctx) =>
  [
    ...new Set([
      ...ctx.svc.storage.capacitiesGb,
      ...(sv(ctx).storage.extraCap ? [sv(ctx).storage.extraCap] : []),
    ]),
  ].sort((a, b) => a - b);

/** @param {import("../../engine/service/types.d.ts").ServiceContext} ctx @param {number} sizeGb @param {number} speedMBps */
export function saveStorageCopyChoice(ctx, sizeGb, speedMBps) {
  const { choices, storage } = sv(ctx);
  choices.storage = {
    ...(choices.storage ?? { lib: [...storage.lib] }),
    copy: { sizeGb, speedMBps, compared: [...ctx.svc.storage.speedsMBps] },
  };
  save();
}
