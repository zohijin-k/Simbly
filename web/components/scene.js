import { drawLandscape } from "./scene-landscape.js";
// Original lightweight 3D-ish scene (Canvas 2D, perspective projection).
// Draws ONE frame state; timing is decided by the frame engine, never here.
import { cssVar } from "../ui.js";
import { drawGameScene } from "./gpu-game-scene.js";

import { PILLARS } from "./scene-world.js";

let palette = null;
export function refreshPalette() {
  palette = {
    dark:
      document.documentElement.dataset.theme === "dark" ||
      (!document.documentElement.dataset.theme &&
        matchMedia("(prefers-color-scheme: dark)").matches),
    sky: cssVar("--scene-sky"),
    ground: cssVar("--scene-ground"),
    grid: cssVar("--scene-grid"),
    hud: cssVar("--text"),
    muted: cssVar("--muted"),
    blocks: [
      cssVar("--job-1"),
      cssVar("--job-2"),
      cssVar("--job-3"),
      cssVar("--job-4"),
    ],
  };
}

export function drawScene(ctx, w, h, st, style = "research") {
  if (style === "landscape") {
    if (!palette) refreshPalette();
    return drawLandscape(ctx, w, h, st, palette);
  }
  if (style === "game") {
    if (!palette) refreshPalette();
    return drawGameScene(ctx, w, h, st, palette.dark);
  }
  if (!palette) refreshPalette();
  const P = palette;
  const horizon = h * 0.46;
  ctx.fillStyle = P.sky;
  ctx.fillRect(0, 0, w, horizon);
  ctx.fillStyle = P.ground;
  ctx.fillRect(0, horizon, w, h - horizon);
  if (!st) return;
  const { x: cx, z: cz, yaw } = st.cam;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const f = w * 0.7,
    camY = 1.25;
  const toCam = (X, Z) => {
    const dx = X - cx,
      dz = Z - cz;
    return [dx * cos - dz * sin, dx * sin + dz * cos];
  };
  const proj = (xr, Y, zr) => [
    w / 2 + (f * xr) / zr,
    horizon - (f * (Y - camY)) / zr,
  ];
  const NEAR = 0.15;

  // Ground grid with near-plane clipping.
  ctx.strokeStyle = P.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const line = (x1, z1, x2, z2) => {
    let [ax, az] = toCam(x1, z1),
      [bx, bz] = toCam(x2, z2);
    if (az < NEAR && bz < NEAR) return;
    if (az < NEAR) {
      const k = (NEAR - az) / (bz - az);
      ax += (bx - ax) * k;
      az = NEAR;
    } else if (bz < NEAR) {
      const k = (NEAR - bz) / (az - bz);
      bx += (ax - bx) * k;
      bz = NEAR;
    }
    const [sx, sy] = proj(ax, 0, az),
      [ex, ey] = proj(bx, 0, bz);
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
  };
  for (let i = -32; i <= 32; i += 2) {
    line(i, -32, i, 32);
    line(-32, i, 32, i);
  }
  ctx.stroke();

  // Blocks, far to near.
  const items = [];
  for (const p of PILLARS) {
    const [xr, zr] = toCam(p.x, p.z);
    if (zr > NEAR + 0.2) items.push({ xr, zr, p });
  }
  items.sort((a, b) => b.zr - a.zr);
  for (const { xr, zr, p } of items) {
    const [sx, by] = proj(xr, 0, zr);
    const [, ty] = proj(xr, p.h, zr);
    const half = (f * p.w) / zr / 2;
    if (sx + half < 0 || sx - half > w) continue;
    ctx.globalAlpha = Math.max(0.35, Math.min(1, 1.4 - zr / 22));
    ctx.fillStyle = P.blocks[p.c];
    ctx.fillRect(sx - half, ty, half * 2, by - ty);
  }
  ctx.globalAlpha = 1;

  // Rotating beacon at the origin (moves with world time, independent of input).
  const a = st.world.beacon;
  const [bxr, bzr] = toCam(0, 0);
  if (bzr > NEAR + 0.2) {
    ctx.strokeStyle = P.hud;
    ctx.lineWidth = Math.max(1.5, 10 / bzr);
    ctx.beginPath();
    const [px, py0] = proj(bxr, 0, bzr),
      [, py1] = proj(bxr, 2.2, bzr);
    ctx.moveTo(px, py0);
    ctx.lineTo(px, py1);
    for (const off of [0, Math.PI / 2]) {
      const ex = Math.cos(a + off) * 0.9,
        ey = Math.sin(a + off) * 0.9;
      const [x1, y1] = proj(bxr + ex, 2.8 + ey, bzr),
        [x2, y2] = proj(bxr - ex, 2.8 - ey, bzr);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }

  // Motion reference strip: constant-speed marker makes uneven frame timing visible.
  const y = h - 14;
  ctx.fillStyle = P.muted;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(12, y, w - 24, 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = P.hud;
  const mx = 12 + st.world.sweep * (w - 24);
  ctx.fillRect(mx - 3, y - 5, 6, 12);
}

/** Match canvas backing store to its CSS size (capped DPR). Returns logical size. */
export function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth)),
    h = Math.max(1, Math.round(canvas.clientHeight));
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
