import { sv } from "./common.js";

export const storageCapacities = (ctx) =>
  [
    ...new Set([
      ...ctx.svc.storage.capacitiesGb,
      ...(sv(ctx).storage.extraCap ? [sv(ctx).storage.extraCap] : []),
    ]),
  ].sort((a, b) => a - b);

