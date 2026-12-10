import { createRng } from "../../engine/core.mjs";
import { cachedLayer } from "./gpu-game-scene.js";
import { PILLARS } from "./scene-world.js";

// Ground details for the landscape: grass tufts and small flowers at fixed world positions.
// Near ones sweep past quickly and far ones slowly, so every camera step (and every uneven one) is visible.
const TUFTS = (() => {
  const rng = createRng(20261209);
  const out = [];
  for (let i = 0; i < 220; i++) {
    const x = (rng() - 0.5) * 36,
      z = (rng() - 0.5) * 60;
    if (Math.abs(x - Math.sin(z * 0.11) * 1.7) < 1.3) continue; // keep the trail clear
    out.push({ x, z, s: 0.6 + rng() * 0.6, flower: rng() < 0.22, c: Math.floor(rng() * 3) });
  }
  return out;
})();

// Foreground cells (world units) by camera-space depth: one ground item per cell.
const FOREGROUND = [
  { cell: 0.75, from: 0.5, to: 5, salt: 0 },
  { cell: 1.5, from: 5, to: 12, salt: 101 },
];
const NEAR_R = 12;
const cellHash = (i, j) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const LANDSCAPE = {
  light: {
    skyTop: "#c9dde8",
    skyBottom: "#eef2ec",
    sun: "rgba(255, 246, 214, 0.9)",
    far: "#adc1c6",
    near: "#9fbaa8",
    meadowTop: "#b5cbb3",
    meadowBottom: "#8fb092",
    trail: "#d6d0bb",
    trailEdge: "#c3bca4",
    shadow: "#6f8a70",
    trunk: "#7f8170",
    crowns: ["#6d9077", "#85a28a", "#567c66", "#9ab29a"],
    highlight: "#e8f0e2",
    tuft: "#6f9a74",
    bush: ["#7aa07f", "#6a9473", "#86aa86"],
    rock: "#a7ab9f",
    rockLight: "#c9ccc0",
    flowers: ["#f4f1e6", "#f1d27a", "#e9a9a0"],
    bird: "#3c5a4c",
  },
  dark: {
    skyTop: "#17222e",
    skyBottom: "#2a3a44",
    sun: "rgba(214, 226, 214, 0.18)",
    far: "#33454f",
    near: "#2d4440",
    meadowTop: "#2c403a",
    meadowBottom: "#1f302a",
    trail: "#4a4f47",
    trailEdge: "#3d423b",
    shadow: "#121c18",
    trunk: "#5c5d4f",
    crowns: ["#38564a", "#4b6857", "#314c42", "#567260"],
    highlight: "#b8cfbf",
    tuft: "#4f7560",
    bush: ["#35523f", "#3d5c48", "#2f4a3b"],
    rock: "#4c524c",
    rockLight: "#626a62",
    flowers: ["#c9d3c6", "#c9b26a", "#b98a84"],
    bird: "#dbe9e0",
  },
};

// Service presentation only: uses the exact camera/world state supplied by the frame engine.
// No animation clock, input, timing, scheduling or statistics are calculated here.
export function drawLandscape(ctx, w, h, st, palette) {
  const P = palette.dark ? LANDSCAPE.dark : LANDSCAPE.light;
  const horizon = h * 0.46;
  const dark = palette.dark;
  // One cached backdrop: sky above, meadow gradient below the lowest point the near ridge can reach (RIDGE_LOW).
  // Per frame only the ridge strip between the moving hill line and RIDGE_LOW is filled.
  const ridgeLow = h * 0.6;
  const meadowGradient = (g) => {
    const m = g.createLinearGradient(0, horizon - h * 0.06, 0, h);
    m.addColorStop(0, P.near);
    m.addColorStop(0.3, P.meadowTop);
    m.addColorStop(1, P.meadowBottom);
    return m;
  };
  ctx.drawImage(
    cachedLayer(ctx, `land-back-${dark}`, w, h, (g) => {
      const sky = g.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, P.skyTop);
      sky.addColorStop(1, P.skyBottom);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = meadowGradient(g);
      g.fillRect(0, ridgeLow, w, h - ridgeLow);
    }),
    0,
    0,
    w,
    h,
  );
  if (!st) {
    ctx.fillStyle = meadowGradient(ctx);
    ctx.fillRect(0, horizon, w, ridgeLow - horizon);
    return;
  }
  const meadow = meadowGradient(ctx);
  const yaw = st.cam.yaw,
    shift = yaw * w * 0.28;
  // A soft sun behind the far ridge, moving with the far hills (a cached glow sprite).
  const sunX = mod(w * 0.72 - shift * 0.6, w * 1.4) - w * 0.2,
    sunY = h * 0.2,
    sunR = h * 0.16;
  ctx.drawImage(
    cachedLayer(ctx, `land-sun-${dark}`, sunR * 2, sunR * 2, (g) => {
      const glow = g.createRadialGradient(sunR, sunR, 0, sunR, sunR, sunR);
      glow.addColorStop(0, P.sun);
      glow.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = glow;
      g.fillRect(0, 0, sunR * 2, sunR * 2);
    }),
    sunX - sunR,
    sunY - sunR,
    sunR * 2,
    sunR * 2,
  );
  for (const [base, amp, fill, depth] of [
    [0.42, 0.13, P.far, 0.6],
    [0.5, 0.09, meadow, 1],
  ]) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, ridgeLow);
    for (let x = 0; x <= w + 12; x += 12) {
      const u = (x + shift * depth) / w;
      ctx.lineTo(
        x,
        h *
          (base -
            Math.sin(u * 8 + base * 9) * amp * 0.55 -
            Math.sin(u * 15 + 2) * amp * 0.25),
      );
    }
    ctx.lineTo(w, ridgeLow);
    ctx.closePath();
    ctx.fill();
  }
  const f = w * 0.7,
    cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const projected = (x, z) => {
    const dx = x - st.cam.x,
      dz = z - st.cam.z;
    return [dx * cos - dz * sin, dx * sin + dz * cos];
  };
  const ground = (x, z) => [w / 2 + (f * x) / z, horizon + (f * 1.25) / z];
  // A world-space trail gives camera movement a stable depth reference.
  const pathPoints = [];
  for (let z = -28; z <= 30; z += 1) {
    const center = Math.sin(z * 0.11) * 1.7;
    const left = projected(center - 0.9, z),
      right = projected(center + 0.9, z);
    if (left[1] > 0.4 && right[1] > 0.4)
      pathPoints.push({ left: ground(...left), right: ground(...right) });
  }
  if (pathPoints.length > 1) {
    ctx.fillStyle = P.trail;
    ctx.beginPath();
    pathPoints.forEach((p, i) =>
      i ? ctx.lineTo(...p.left) : ctx.moveTo(...p.left),
    );
    [...pathPoints].reverse().forEach((p) => ctx.lineTo(...p.right));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = P.trailEdge;
    ctx.lineWidth = 1.5;
    for (const side of ["left", "right"]) {
      ctx.beginPath();
      pathPoints.forEach((p, i) =>
        i ? ctx.lineTo(...p[side]) : ctx.moveTo(...p[side]),
      );
      ctx.stroke();
    }
  }
  // Ground cover, trees included, drawn far to near in one pass so a near tuft is never hidden behind a far tree.
  // Far: the fixed TUFTS scatter. Near (within NEAR_R): one item per world cell around the camera, so the
  // foreground is never bare whichever way the camera turns, and each item stays put in the world.
  const items = [];
  for (const t of TUFTS) {
    const [x, z] = projected(t.x, t.z);
    if (z > NEAR_R) items.push({ kind: "tuft", t, x, z });
  }
  // Two layers: finer cells right in front of the camera (the bottom of the view), coarser ones further out.
  for (const { cell, from, to, salt } of FOREGROUND) {
    const c0x = Math.floor(st.cam.x / cell),
      c0z = Math.floor(st.cam.z / cell),
      reach = Math.ceil(to / cell);
    for (let i = c0x - reach; i <= c0x + reach; i++) {
      for (let j = c0z - reach; j <= c0z + reach; j++) {
        const a = i + salt,
          b = j - salt;
        const r = cellHash(a, b);
        const wx = (i + 0.15 + cellHash(a + 71, b) * 0.7) * cell,
          wz = (j + 0.15 + cellHash(a, b + 37) * 0.7) * cell;
        if (Math.abs(wx - Math.sin(wz * 0.11) * 1.7) < 1.1) continue; // keep the trail clear
        const [x, z] = projected(wx, wz);
        if (z < from || z >= to) continue;
        const s = 0.6 + cellHash(a + 13, b + 29) * 0.7;
        const c = Math.floor(cellHash(a + 5, b + 3) * 3);
        if (r < 0.06) items.push({ kind: "bush", x, z, s, c });
        else if (r < 0.1) items.push({ kind: "rock", x, z, s });
        else items.push({ kind: "tuft", t: { s, flower: r > 0.8, c }, x, z });
      }
    }
  }
  for (const p of PILLARS) {
    const [x, z] = projected(p.x, p.z);
    if (z > 0.4) items.push({ kind: "tree", p, x, z });
  }
  items.sort((u, v) => v.z - u.z);
  ctx.lineCap = "round";
  // Tufts are stroked in batches of similar width (one path per run, flushed before any bush, rock or tree),
  // so hundreds of blades cost a few draw calls while near-to-far overlap stays correct.
  let blades = null,
    bladeWidth = 0;
  const petals = [[], [], []];
  const flush = () => {
    if (blades) {
      ctx.strokeStyle = P.tuft;
      ctx.lineWidth = bladeWidth;
      ctx.stroke(blades);
      blades = null;
    }
    petals.forEach((list, c) => {
      if (!list.length) return;
      ctx.fillStyle = P.flowers[c];
      ctx.beginPath();
      for (const [x, y, r] of list) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      list.length = 0;
    });
  };
  for (const it of items) {
    const { x, z } = it;
    if (it.kind === "tuft") {
      const { t } = it;
      const [sx, sy] = ground(x, z);
      const size = Math.min(h * 0.07, (f * 0.2 * t.s) / z);
      if (size < 2 || sx < -size || sx > w + size || sy > h + size) continue;
      const lw = Math.max(1, Math.round(size * 0.13 * 2) / 2);
      if (blades && lw !== bladeWidth) flush();
      if (!blades) {
        blades = new Path2D();
        bladeWidth = lw;
      }
      for (const lean of size < 6 ? [-0.45, 0.45] : [-0.45, 0, 0.45]) {
        blades.moveTo(sx + lean * size * 0.3, sy);
        blades.lineTo(sx + lean * size, sy - size * (1 - Math.abs(lean) * 0.35));
      }
      if (t.flower) petals[t.c].push([sx + size * 0.1, sy - size * 1.02, Math.max(1, size * 0.18)]);
      continue;
    }
    flush();
    if (it.kind === "bush") {
      const [sx, sy] = ground(x, z);
      const r = Math.min(h * 0.12, (f * 0.42 * it.s) / z);
      if (r < 2 || sx < -r * 2 || sx > w + r * 2 || sy - r > h) continue;
      ctx.fillStyle = P.shadow;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.3, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = P.bush[it.c];
      for (const [dx, dy, k] of [
        [-0.6, -0.45, 0.65],
        [0.6, -0.42, 0.62],
        [0, -0.7, 0.8],
      ]) {
        ctx.beginPath();
        ctx.arc(sx + r * dx, sy + r * dy, r * k, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = P.flowers[it.c];
      ctx.beginPath();
      ctx.arc(sx - r * 0.25, sy - r * 1.05, Math.max(1, r * 0.1), 0, Math.PI * 2);
      ctx.arc(sx + r * 0.45, sy - r * 0.7, Math.max(1, r * 0.1), 0, Math.PI * 2);
      ctx.fill();
    } else if (it.kind === "rock") {
      const [sx, sy] = ground(x, z);
      const r = Math.min(h * 0.08, (f * 0.26 * it.s) / z);
      if (r < 1.5 || sx < -r * 2 || sx > w + r * 2 || sy - r > h) continue;
      ctx.fillStyle = P.rock;
      ctx.beginPath();
      ctx.ellipse(sx, sy - r * 0.35, r, r * 0.6, 0, Math.PI, 0);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.rockLight;
      ctx.beginPath();
      ctx.ellipse(sx - r * 0.3, sy - r * 0.6, r * 0.35, r * 0.16, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const { p } = it;
      const [sx, by] = ground(x, z),
        hh = Math.min(h * 1.4, (f * (p.h + 1.8)) / z),
        ww = Math.min(w * 0.35, (f * (p.w + 1)) / z);
      if (sx + ww < 0 || sx - ww > w) continue;
      ctx.fillStyle = P.shadow;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.ellipse(sx + ww * 0.12, by, ww * 0.62, ww * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = P.trunk;
      ctx.fillRect(sx - ww * 0.035, by - hh * 0.62, ww * 0.07, hh * 0.62);
      // Far trees fade into the haze; near ones keep their full colour.
      ctx.globalAlpha = Math.max(0.55, Math.min(1, 1.25 - z / 40));
      ctx.fillStyle = P.crowns[p.c];
      // Layered crowns and a side highlight keep the scene light while adding volume.
      for (const [dx, dy, rx, ry] of [
        [0, 0.68, 0.28, 0.32],
        [-0.17, 0.52, 0.29, 0.25],
        [0.17, 0.48, 0.29, 0.28],
        [0, 0.38, 0.38, 0.24],
      ]) {
        ctx.beginPath();
        ctx.ellipse(sx + ww * dx, by - hh * dy, ww * rx, hh * ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha *= 0.16;
      ctx.fillStyle = P.highlight;
      ctx.beginPath();
      ctx.ellipse(sx - ww * 0.18, by - hh * 0.65, ww * 0.14, hh * 0.22, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  flush();
  // Independent world-time reference for frame pacing: three birds crossing the sky together.
  const span = w + h * 0.3;
  const lead = -h * 0.15 + st.world.sweep * span;
  const wing = Math.max(5, h * 0.028);
  const flap = Math.sin((st.sampleT ?? 0) * 0.012);
  ctx.strokeStyle = P.bird;
  ctx.lineWidth = Math.max(1.5, wing * 0.22);
  for (const [dx, dy, k] of [
    [0, 0, 1],
    [-wing * 2.6, wing * 1.1, 0.85],
    [-wing * 4.4, -wing * 0.4, 0.75],
  ]) {
    const bx = lead + dx,
      by = h * 0.15 + dy,
      s = wing * k,
      lift = flap * s * 0.45;
    ctx.beginPath();
    ctx.moveTo(bx - s, by + lift);
    ctx.quadraticCurveTo(bx - s * 0.45, by - s * 0.55, bx, by);
    ctx.quadraticCurveTo(bx + s * 0.45, by - s * 0.55, bx + s, by + lift);
    ctx.stroke();
  }
}

const mod = (a, b) => ((a % b) + b) % b;
