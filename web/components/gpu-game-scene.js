// GPU experience: an original side-scrolling game scene (self-made shapes, no third-party art).
// It draws ONE frame state chosen by the frame engine: the world time (sampleT) and camera (yaw) of that frame.
// No clock, input, timing or statistics are computed here, so fps, latency and pacing stay exactly the engine's.

const RUN_UNITS_PER_S = 4.2; // auto-run speed in world units (1 unit = 1/10 of the scene height)
const DRAG_UNITS_PER_YAW = 8; // dragging left/right moves the runner through the world
const GROUND = 0.8; // ground line as a fraction of the height
const CHAR_AT = 0.22; // runner position as a fraction of the width

// Backdrops that do not change from frame to frame (gradients) are painted once per size and theme, then copied:
// a full-canvas gradient fill on every frame costs more than the whole rest of a scene on software-rendered canvases.
const layers = new Map();
export function cachedLayer(ctx, key, w, h, paint) {
  const dpr = ctx.getTransform().a || 1;
  const id = `${key}|${w}|${h}|${dpr}`;
  let canvas = layers.get(id);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    paint(g);
    if (layers.size > 24) layers.clear();
    layers.set(id, canvas);
  }
  return canvas;
}

const fract = (x) => x - Math.floor(x);
const hash = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const mod = (a, b) => ((a % b) + b) % b;

const PALETTES = {
  light: {
    skyTop: "#bcd9ea",
    skyBottom: "#f3eedf",
    sun: "#fbe3a6",
    cloud: "#ffffff",
    far: "#a7bfcc",
    hill: "#8fb39a",
    tree: "#5d8c70",
    treeLight: "#6f9c80",
    trunk: "#7a5a3c",
    grass: "#5c9e6c",
    grassEdge: "#467f55",
    dirt: "#c39a69",
    dirtDeep: "#b58c5d",
    seam: "#a57d50",
    platform: "#8a6440",
    crate: "#c88a4c",
    crateLine: "#8f5d2e",
    coin: "#f2b632",
    coinEdge: "#c58a12",
    body: "#e7834a",
    head: "#fde7cf",
    visor: "#24323d",
    scarf: "#2f6b52",
    drone: "#3d4a57",
    rotor: "rgba(61, 74, 87, 0.35)",
    beacon: "#e5484d",
    shadow: "rgba(30, 40, 30, 0.22)",
    hud: "#1d1d1f",
    hudBg: "rgba(255, 255, 255, 0.72)",
  },
  dark: {
    skyTop: "#151f2c",
    skyBottom: "#2a3546",
    sun: "#e8e3c4",
    cloud: "#3a4658",
    far: "#2f3f51",
    hill: "#2b463f",
    tree: "#233a33",
    treeLight: "#2c473e",
    trunk: "#4a3828",
    grass: "#3d7656",
    grassEdge: "#2e5e44",
    dirt: "#4a3c2e",
    dirtDeep: "#42352a",
    seam: "#33291f",
    platform: "#5e4630",
    crate: "#8a6238",
    crateLine: "#5c3f22",
    coin: "#e9b949",
    coinEdge: "#a77d1c",
    body: "#d9784a",
    head: "#efdcc6",
    visor: "#0f171e",
    scarf: "#b0c9bb",
    drone: "#c9d3dd",
    rotor: "rgba(201, 211, 221, 0.35)",
    beacon: "#ff6b6b",
    shadow: "rgba(0, 0, 0, 0.35)",
    hud: "#f5f5f7",
    hudBg: "rgba(21, 31, 44, 0.66)",
  },
};

// Crates sit on the ground; the runner hops over them, so its height depends only on its position.
const crateX = (n) => n * 9 + 5;
const hasCrate = (n) => hash(n) > 0.18;
function jumpHeight(x) {
  const n = Math.round((x - 5) / 9);
  if (!hasCrate(n)) return 0;
  const d = (x - crateX(n)) / 1.6;
  return Math.abs(d) < 1 ? (1 - d * d) * 2.4 : 0;
}

/** Runner's world position for a frame: steady run over world time plus the user's drag (camera yaw). */
function runnerX(st) {
  return (st.sampleT / 1000) * RUN_UNITS_PER_S + st.cam.yaw * DRAG_UNITS_PER_YAW;
}

export function drawGameScene(ctx, w, h, st, dark = false) {
  const P = dark ? PALETTES.dark : PALETTES.light;
  const U = h / 10;
  const groundY = h * GROUND;
  // Sky, sun and its halo never move: one cached backdrop.
  ctx.drawImage(
    cachedLayer(ctx, `game-sky-${dark}`, w, h, (g) => {
      const sky = g.createLinearGradient(0, 0, 0, groundY);
      sky.addColorStop(0, P.skyTop);
      sky.addColorStop(1, P.skyBottom);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      const halo = g.createRadialGradient(w * 0.82, h * 0.2, U * 0.8, w * 0.82, h * 0.2, U * 2.2);
      halo.addColorStop(0, P.sun);
      halo.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.globalAlpha = dark ? 0.25 : 0.55;
      g.fillStyle = halo;
      g.fillRect(w * 0.82 - U * 2.2, h * 0.2 - U * 2.2, U * 4.4, U * 4.4);
      g.globalAlpha = 1;
      g.fillStyle = P.sun;
      g.beginPath();
      g.arc(w * 0.82, h * 0.2, U * 0.9, 0, Math.PI * 2);
      g.fill();
    }),
    0,
    0,
    w,
    h,
  );
  if (!st) {
    ctx.fillStyle = P.grass;
    ctx.fillRect(0, groundY, w, h - groundY);
    return;
  }
  const camX = runnerX(st);
  const sx = (x, depth = 1) => (x - camX) * U * depth + w * CHAR_AT;

  // Clouds and far mountains move slower than the ground (parallax).
  ctx.fillStyle = P.cloud;
  const cloudSpan = w + 6 * U;
  for (let i = 0; i < 5; i++) {
    const x = mod(i * 7.3 * U - camX * U * 0.12, cloudSpan) - 3 * U;
    const y = h * (0.1 + hash(i + 40) * 0.18);
    ctx.globalAlpha = dark ? 0.7 : 1;
    // Each puff is its own path: joining ellipses in one path draws a wedge between them.
    for (const [ox, oy, rx, ry] of [
      [0, 0, 1.3, 0.38],
      [0.7, -0.2, 0.8, 0.36],
      [-0.6, 0.05, 0.7, 0.28],
    ]) {
      ctx.beginPath();
      ctx.ellipse(x + U * ox, y + U * oy, U * rx, U * ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const [depth, base, amp, color] of /** @type {[number,number,number,string][]} */ ([
    [0.25, 0.5, 0.13, P.far],
    [0.5, 0.64, 0.08, P.hill],
  ])) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = 0; x <= w + 8; x += 8) {
      const wx = (x - w * CHAR_AT) / U / depth + camX;
      ctx.lineTo(
        x,
        h * (base - Math.sin(wx * 0.21 * depth + base * 7) * amp - Math.sin(wx * 0.53 * depth) * amp * 0.35),
      );
    }
    ctx.lineTo(w, groundY);
    ctx.closePath();
    ctx.fill();
  }
  // Mid-ground trees at half speed.
  for (let n = Math.floor(camX * 0.6 / 2.5) - 6; n < Math.floor(camX * 0.6 / 2.5) + 10; n++) {
    if (hash(n + 90) < 0.35) continue;
    const x = sx(n * 2.5 / 0.6, 0.6);
    if (x < -U * 2 || x > w + U * 2) continue;
    const th = U * (1.4 + hash(n + 7) * 1.2);
    const top = groundY - th - U * 0.6;
    ctx.fillStyle = P.trunk;
    ctx.fillRect(x - U * 0.08, groundY - U * 0.7, U * 0.16, U * 0.7);
    // Two tiers, the lower one wider: reads as a fir rather than a flat triangle.
    for (const [tierTop, tierBottom, half, color] of /** @type {[number,number,number,string][]} */ ([
      [top + th * 0.38, groundY - U * 0.45, 0.62, P.tree],
      [top, groundY - U * 0.45 - th * 0.42, 0.46, P.treeLight],
    ])) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - U * half, tierBottom);
      ctx.lineTo(x, tierTop);
      ctx.lineTo(x + U * half, tierBottom);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Ground with a seam every unit: crisp vertical edges make uneven frame steps easy to see.
  ctx.fillStyle = P.dirt;
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = P.grass;
  ctx.fillRect(0, groundY, w, U * 0.42);
  ctx.fillStyle = P.grassEdge;
  ctx.fillRect(0, groundY + U * 0.42, w, U * 0.08);
  // Soil laid as offset blocks: every block edge is a crisp vertical line that moves with the world.
  const first = Math.floor(camX - (w * CHAR_AT) / U) - 2;
  const seam = Math.max(1, U * 0.06);
  const rowH = U * 0.7;
  for (let r = 0, y = groundY + U * 0.5; y < h; r++, y += rowH) {
    const offset = r % 2 ? 0.5 : 0;
    for (let n = first; n < first + w / U + 4; n++) {
      const x = sx(n + offset);
      if (hash(n * 3 + r) > 0.62) {
        ctx.fillStyle = P.dirtDeep;
        ctx.fillRect(x, y, U, rowH);
      }
      ctx.fillStyle = P.seam;
      ctx.fillRect(x, y, seam, rowH);
    }
    ctx.fillStyle = P.seam;
    ctx.fillRect(0, y + rowH - seam, w, seam);
  }

  // Floating platforms with coins, and crates with a coin over each jump.
  const coin = (wx, y, k) => {
    if (wx < camX - 0.2) return; // passed coins count as collected
    const x = sx(wx);
    if (x < -U || x > w + U) return;
    const spin = Math.abs(Math.cos(st.sampleT * 0.006 + k));
    ctx.fillStyle = P.coinEdge;
    ctx.beginPath();
    ctx.ellipse(x, y, U * 0.3 * Math.max(0.15, spin), U * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.coin;
    ctx.beginPath();
    ctx.ellipse(x, y, U * 0.22 * Math.max(0.1, spin), U * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const pFirst = Math.floor((camX - 12) / 7);
  for (let n = pFirst; n < pFirst + 6; n++) {
    const px = n * 7 + 1.5;
    const py = h * (hash(n + 3) > 0.5 ? 0.44 : 0.54);
    const x = sx(px);
    if (x > w + 4 * U || x + 3 * U < -U) continue;
    ctx.fillStyle = P.platform;
    ctx.beginPath();
    ctx.roundRect(x, py, 2.8 * U, U * 0.5, [0, 0, U * 0.16, U * 0.16]);
    ctx.fill();
    ctx.fillStyle = P.seam;
    ctx.fillRect(x + U * 0.2, py + U * 0.32, 2.4 * U, U * 0.06);
    ctx.fillStyle = P.grass;
    ctx.beginPath();
    ctx.roundRect(x - U * 0.06, py - U * 0.16, 2.92 * U, U * 0.24, U * 0.1);
    ctx.fill();
    for (let k = 0; k < 3; k++) coin(px + 0.5 + k * 0.9, py - U * 0.6, n * 3 + k);
  }
  const cFirst = Math.floor((camX - 10 - 5) / 9);
  for (let n = cFirst; n < cFirst + 5; n++) {
    if (!hasCrate(n)) continue;
    const x = sx(crateX(n));
    if (x < -2 * U || x > w + 2 * U) continue;
    const s = U * 0.95;
    ctx.fillStyle = P.crate;
    ctx.fillRect(x - s / 2, groundY - s, s, s);
    ctx.strokeStyle = P.crateLine;
    ctx.lineWidth = Math.max(1, U * 0.08);
    ctx.strokeRect(x - s / 2, groundY - s, s, s);
    ctx.beginPath();
    ctx.moveTo(x - s / 2, groundY - s);
    ctx.lineTo(x + s / 2, groundY);
    ctx.moveTo(x + s / 2, groundY - s);
    ctx.lineTo(x - s / 2, groundY);
    ctx.stroke();
    coin(crateX(n), groundY - U * 3.1, 500 + n);
  }

  // A drone crossing the sky on world time alone: shows pacing even when nobody touches the scene.
  // It enters and leaves fully off-screen, so it never shows as a clipped shape at the edge.
  const dx = -1.4 * U + st.world.sweep * (w + 2.8 * U);
  const dy = h * 0.24 + Math.sin(st.sampleT * 0.004) * U * 0.5;
  ctx.fillStyle = P.rotor;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(dx + side * U * 0.62, dy - U * 0.3, U * 0.34, U * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = P.drone;
  ctx.fillRect(dx - U * 0.66, dy - U * 0.25, U * 0.08, U * 0.16);
  ctx.fillRect(dx + U * 0.58, dy - U * 0.25, U * 0.08, U * 0.16);
  ctx.fillRect(dx - U * 0.66, dy - U * 0.12, U * 1.32, U * 0.07);
  const blade = Math.abs(Math.sin(st.sampleT * 0.05)) * U * 0.5 + U * 0.1;
  ctx.fillRect(dx - U * 0.62 - blade / 2, dy - U * 0.32, blade, U * 0.05);
  ctx.fillRect(dx + U * 0.62 - blade / 2, dy - U * 0.32, blade, U * 0.05);
  ctx.beginPath();
  ctx.roundRect(dx - U * 0.34, dy - U * 0.16, U * 0.68, U * 0.34, U * 0.12);
  ctx.fill();
  ctx.fillStyle = Math.floor(st.sampleT / 400) % 2 ? P.beacon : P.drone;
  ctx.beginPath();
  ctx.arc(dx, dy + U * 0.22, U * 0.06, 0, Math.PI * 2);
  ctx.fill();

  // The runner: legs swing with distance travelled, so a dropped frame shows as a jump in the stride.
  const jump = jumpHeight(camX) * U;
  const cx = w * CHAR_AT,
    footY = groundY - jump;
  ctx.fillStyle = P.shadow;
  ctx.beginPath();
  ctx.ellipse(cx, groundY + U * 0.05, U * (0.55 - jump / U / 8), U * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  const phase = camX * 2.4;
  const stride = jump > 0 ? 0.35 : Math.sin(phase);
  ctx.strokeStyle = P.visor;
  ctx.lineWidth = Math.max(2, U * 0.16);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - U * 0.1, footY - U * 0.75);
  ctx.lineTo(cx - U * 0.1 + stride * U * 0.38, footY - U * 0.05);
  ctx.moveTo(cx + U * 0.1, footY - U * 0.75);
  ctx.lineTo(cx + U * 0.1 - stride * U * 0.38, footY - U * 0.05);
  ctx.stroke();
  const bob = jump > 0 ? 0 : Math.abs(Math.cos(phase)) * U * 0.08;
  // The far arm swings behind the body, opposite to the legs.
  const swing = jump > 0 ? -0.6 : -stride;
  ctx.strokeStyle = P.body;
  ctx.lineWidth = Math.max(2, U * 0.15);
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(cx, footY - U * 1.35 - bob);
  ctx.lineTo(cx - swing * U * 0.42, footY - U * 0.85 - bob);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = P.body;
  ctx.beginPath();
  ctx.roundRect(cx - U * 0.42, footY - U * 1.6 - bob, U * 0.84, U * 0.95, U * 0.22);
  ctx.fill();
  // Scarf: a band at the neck and a short tail that ripples with the stride.
  const neck = footY - U * 1.56 - bob;
  ctx.fillStyle = P.scarf;
  ctx.beginPath();
  ctx.roundRect(cx - U * 0.44, neck - U * 0.06, U * 0.88, U * 0.2, U * 0.08);
  ctx.fill();
  const wave = Math.sin(phase * 1.3) * U * 0.1;
  ctx.beginPath();
  ctx.moveTo(cx - U * 0.32, neck - U * 0.02);
  ctx.quadraticCurveTo(cx - U * 0.6, neck - U * 0.02 + wave, cx - U * 0.86, neck + U * 0.04 - wave);
  ctx.lineTo(cx - U * 0.8, neck + U * 0.2 - wave);
  ctx.quadraticCurveTo(cx - U * 0.56, neck + U * 0.16 + wave, cx - U * 0.32, neck + U * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = P.head;
  ctx.beginPath();
  ctx.arc(cx + U * 0.05, footY - U * 2.0 - bob, U * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.visor;
  ctx.beginPath();
  ctx.roundRect(cx + U * 0.02, footY - U * 2.16 - bob, U * 0.42, U * 0.24, U * 0.1);
  ctx.fill();

  ctx.strokeStyle = P.body;
  ctx.lineWidth = Math.max(2, U * 0.16);
  ctx.beginPath();
  ctx.moveTo(cx + U * 0.02, footY - U * 1.35 - bob);
  ctx.lineTo(cx + swing * U * 0.42, footY - U * 0.85 - bob);
  ctx.stroke();
  ctx.lineCap = "butt";

  // Coin counter (decoration, not a measurement) on a small pill so it reads over clouds.
  const collected = Math.max(0, Math.floor(camX / 3));
  ctx.fillStyle = P.hudBg;
  ctx.beginPath();
  ctx.roundRect(w - U * 2.1, U * 0.36, U * 1.76, U * 0.72, U * 0.36);
  ctx.fill();
  ctx.fillStyle = P.coin;
  ctx.beginPath();
  ctx.arc(w - U * 1.7, U * 0.72, U * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.hud;
  ctx.font = `600 ${Math.round(U * 0.42)}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(String(collected).padStart(3, "0"), w - U * 1.35, U * 0.72);
}
