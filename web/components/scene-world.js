import { createRng } from "../../engine/core.mjs";

export const PILLARS = (() => {
  const rng = createRng(20261130);
  const out = [];
  for (let i = 0; i < 48; i++) {
    const ang = rng() * Math.PI * 2,
      rad = 3 + rng() * 15;
    const x = Math.cos(ang) * rad,
      z = Math.sin(ang) * rad;
    if (Math.hypot(x, z + 22) < 7) continue; // keep the start view open
    out.push({ x, z, h: 0.6 + rng() * 2.4, w: 0.35 + rng() * 0.5, c: i % 4 });
  }
  return out;
})();

