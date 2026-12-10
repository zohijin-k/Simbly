// Blender CLI adapter for the BLD-1 job (Cycles, CPU) — detection, command building, run recording, log parsing.
//
// Nothing here installs or downloads anything. detectBlender() only looks at an explicit path, PATH and the usual
// install locations; when no binary is found it returns { found: false } and every caller must refuse to measure.
//
// Command lines are built ONLY from enumerated presets (BLENDER_PRESETS) and code-supplied absolute paths.
// No user-provided string is ever placed into argv, and the process is spawned without a shell.
//
// Progress honesty rule: Blender's own progress lines are kept as measured events only when there are enough of
// them, their fractions never decrease, and their arrival times agree with Blender's own "Time:" field (i.e. the
// output was not buffered). Otherwise the run is marked progressMode "completion-only": only start and completion
// are measured, and no intermediate progress may be shown or interpolated.
//
// Self-contained (Node stdlib + ./png.mjs) so it can be copied byte-identically into the Windows workload kit.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, statSync, readdirSync, readFileSync, openSync, readSync, closeSync, mkdtempSync, rmSync, copyFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { decodePng, pixelSha256 } from "./png.mjs";

export const BLENDER_ADAPTER_VERSION = "simbly-blender-adapter-0.1.0";
export const BLENDER_WORKLOAD_ID = "blender-scene";
export const SCENE_FILES = ["scene.py"];

/** Fixed job presets: 2 resolutions × 2 sample counts. Must equal PRESETS in research/workloads/blender-scene/scene.py. */
export const BLENDER_PRESETS = Object.freeze({
  "res360-s32": Object.freeze({ id: "res360-s32", width: 640, height: 360, samples: 32, label: "640×360 · 32 샘플" }),
  "res360-s128": Object.freeze({ id: "res360-s128", width: 640, height: 360, samples: 128, label: "640×360 · 128 샘플" }),
  "res720-s32": Object.freeze({ id: "res720-s32", width: 1280, height: 720, samples: 32, label: "1280×720 · 32 샘플" }),
  "res720-s128": Object.freeze({ id: "res720-s128", width: 1280, height: 720, samples: 128, label: "1280×720 · 128 샘플" }),
});

/**
 * Render devices. CPU and GPU are strictly separate jobs. GPU is defined only so that it can be refused explicitly:
 * it is not implemented in the scene script, not measured, not supported, and never inferred from CPU results.
 */
export const BLENDER_DEVICES = Object.freeze({
  CPU: Object.freeze({ id: "CPU", supported: true, measured: false, label: "Cycles CPU" }),
  GPU: Object.freeze({ id: "GPU", supported: false, measured: false, label: "Cycles GPU (정의만 · 미지원 · 미측정)", reason: "GPU 렌더는 별도 장면 설정·프로토콜·측정이 필요하다. CPU 결과에서 추정하지 않는다." }),
});

/** Settings fixed by scene.py + the command line (recorded with every run). */
export const BLENDER_FIXED_SETTINGS = Object.freeze({
  engine: "CYCLES",
  device: "CPU",
  seed: 0,
  animatedSeed: false,
  adaptiveSampling: false,
  denoising: false,
  autoTile: false,
  tileSize: 2048,
  threadsArg: 0,
  threadsMode: "AUTO",
  ditherIntensity: 0,
  viewTransform: "Standard",
  output: "PNG 8-bit RGB",
  frame: 1,
  factoryStartup: true,
  autoexec: false,
});

/** Progress-sufficiency rule (registered in the BLD-1 draft). */
export const PROGRESS_RULE = Object.freeze({
  minEvents: 8,
  minFinalFraction: 0.9,
  timingToleranceSeconds: 0.5,
  timingToleranceRelative: 0.1,
});

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Streaming SHA256 of a (possibly large) file. */
export function sha256File(p) {
  const h = createHash("sha256");
  const fd = openSync(p, "r");
  try {
    const b = Buffer.alloc(1 << 20);
    let n;
    while ((n = readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return h.digest("hex");
}

// ------------------------------------------------------------------ workload manifest

/** SHA256 manifest of the scene workload directory (same scheme as the dev-tsc fixture manifest). */
export function buildSceneManifest(dir) {
  const files = SCENE_FILES.map((f) => {
    const buf = readFileSync(path.join(dir, f));
    return { path: f, sha256: sha256(buf), bytes: buf.length };
  });
  return {
    schema: "simbly-blender-scene-manifest-1",
    id: "blender-scene-simbly-procedural-1",
    origin: "Self-authored Blender Python script (procedural scene, no .blend, no external assets). Rights held by the project owner.",
    sceneSha256: sha256(files.map((f) => `${f.path}:${f.sha256}`).join("\n")),
    files,
  };
}

export function verifyScene(dir) {
  const sealed = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const now = buildSceneManifest(dir);
  if (now.sceneSha256 !== sealed.sceneSha256) throw Error(`Blender scene changed: ${now.sceneSha256} != sealed ${sealed.sceneSha256}`);
  return sealed;
}

// ------------------------------------------------------------------ detection

/** Candidate binary locations, most explicit first. Nothing is executed here. */
export function blenderCandidates({ platform = process.platform, env = process.env, extra = [], includeDefaults = true } = {}) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const out = [];
  if (env.SIMBLY_BLENDER) out.push({ path: env.SIMBLY_BLENDER, source: "env:SIMBLY_BLENDER" });
  for (const e of extra) out.push(e);
  if (!includeDefaults) return out;
  const exe = platform === "win32" ? "blender.exe" : "blender";
  const pathVar = env.PATH ?? env.Path ?? "";
  for (const dir of pathVar.split(platform === "win32" ? ";" : ":").filter(Boolean)) out.push({ path: P.join(dir, exe), source: "PATH" });
  if (platform === "darwin") {
    out.push({ path: "/Applications/Blender.app/Contents/MacOS/Blender", source: "/Applications" });
    if (env.HOME) out.push({ path: P.join(env.HOME, "Applications/Blender.app/Contents/MacOS/Blender"), source: "~/Applications" });
  } else if (platform === "win32") {
    for (const base of [env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean)) {
      const root = P.join(base, "Blender Foundation");
      let dirs = [];
      try {
        dirs = readdirSync(root).sort().reverse();
      } catch {}
      for (const d of dirs) out.push({ path: P.join(root, d, "blender.exe"), source: "Program Files" });
    }
  } else {
    out.push({ path: "/usr/bin/blender", source: "system" }, { path: "/snap/bin/blender", source: "snap" });
  }
  return out;
}

/** Parse `blender --version` output. */
export function parseBlenderVersion(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const first = lines.find((l) => /^Blender\s+\d+\.\d+/.test(l.trim()));
  if (!first) return null;
  const m = /^Blender\s+(\d+\.\d+(?:\.\d+)?)(.*)$/.exec(first.trim());
  const field = (k) => {
    const l = lines.find((x) => x.trim().toLowerCase().startsWith(k + ":"));
    return l ? l.trim().slice(k.length + 1).trim() : null;
  };
  return { version: m[1], versionLine: first.trim(), buildHash: field("build hash"), buildDate: field("build date"), buildBranch: field("build branch"), buildPlatform: field("build platform") };
}

/**
 * Find a Blender binary without installing anything.
 * Returns { found:false, searched } or { found:true, usable, path, source, version..., sha256 }.
 */
export function detectBlender({ platform = process.platform, env = process.env, extra = [], includeDefaults = true, probe = true, hash = true, timeoutMs = 30000 } = {}) {
  const candidates = blenderCandidates({ platform, env, extra, includeDefaults });
  const hit = candidates.find((c) => {
    try {
      return c.path && existsSync(c.path) && statSync(c.path).isFile();
    } catch {
      return false;
    }
  });
  if (!hit) return { found: false, usable: false, searched: [...new Set(candidates.map((c) => c.source))] };
  const res = { found: true, usable: false, path: hit.path, source: hit.source, version: null, versionLine: null, buildHash: null, sha256: null };
  if (hash) {
    try {
      res.sha256 = sha256File(hit.path);
      res.bytes = statSync(hit.path).size;
    } catch (e) {
      res.error = "could not hash binary: " + e.message;
    }
  }
  if (!probe) return res;
  try {
    const out = execFileSync(hit.path, ["--version"], { encoding: "utf8", timeout: timeoutMs, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const v = parseBlenderVersion(out);
    if (!v) res.error = "unrecognised --version output";
    else Object.assign(res, v, { usable: true });
  } catch (e) {
    res.error = "--version failed: " + String(e.message).split("\n")[0];
  }
  return res;
}

// ------------------------------------------------------------------ command

/** Validate a job object: only { preset, device } with enumerated values. */
export function validateJob(job) {
  if (!job || typeof job !== "object") throw Error("job must be an object");
  for (const k of Object.keys(job)) if (k !== "preset" && k !== "device") throw Error(`unsupported job field ${k}`);
  if (typeof job.preset !== "string" || !Object.hasOwn(BLENDER_PRESETS, job.preset)) throw Error(`unknown Blender preset ${JSON.stringify(job.preset)}`);
  const device = job.device ?? "CPU";
  if (typeof device !== "string" || !Object.hasOwn(BLENDER_DEVICES, device)) throw Error(`unknown Blender device ${JSON.stringify(device)}`);
  if (!BLENDER_DEVICES[device].supported) throw Error(`Blender device ${device} is defined but not supported or measured; it is never inferred from CPU`);
  return { preset: BLENDER_PRESETS[job.preset], device };
}

function checkPath(p, what) {
  if (typeof p !== "string" || !p || /[\0\r\n]/.test(p) || !(path.isAbsolute(p) || path.win32.isAbsolute(p))) throw Error(`${what} must be an absolute path`);
  return p;
}

/** Build the exact argv for a job. Paths come from code (detection result, scene dir, temp dir), never from users. */
export function buildCommand(job, { blenderPath, scenePath, outDir }) {
  const { preset, device } = validateJob(job);
  checkPath(blenderPath, "blenderPath");
  checkPath(scenePath, "scenePath");
  checkPath(outDir, "outDir");
  const sep = outDir.includes("\\") && !outDir.includes("/") ? "\\" : "/";
  const pattern = outDir.replace(/[\\/]+$/, "") + sep + "frame_####";
  const args = ["-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "2", "--python", scenePath, "-o", pattern, "-x", "1", "-t", String(BLENDER_FIXED_SETTINGS.threadsArg), "-f", "1", "--", "--simbly-preset", preset.id];
  const display = ["<blender>", ...args.map((a) => (a === scenePath ? "<scene.py>" : a === pattern ? "<out>/frame_####" : a))].join(" ");
  return { file: blenderPath, args, outputFile: outDir.replace(/[\\/]+$/, "") + sep + "frame_0001.png", preset, device, display };
}

// ------------------------------------------------------------------ log parsing

/** "00:01.23" | "01:02:03.45" → seconds. */
export function parseClock(s) {
  const m = /^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(String(s).trim());
  if (!m) return null;
  return (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]);
}

const RX = {
  status: /^Fra:(\d+)\s+Mem:\S+\s*(?:\(Peak\s+\S+\))?\s*\|\s*(.*)$/,
  time: /(?:^|\|)\s*Time:\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)/,
  remaining: /(?:^|\|)\s*Remaining:\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)/,
  rendered: /Rendered\s+(\d+)\s*\/\s*(\d+)\s+Tiles/i,
  ptTile: /Path Tracing Tile\s+(\d+)\s*\/\s*(\d+)/i,
  tile: /(?:^|[\s,|])Tile\s+(\d+)\s*\/\s*(\d+)/,
  sample: /(?:^|[\s,|])Sample\s+(\d+)\s*\/\s*(\d+)/,
  finished: /(?:^|\|)\s*Finished\s*$/,
  saved: /^Saved:\s*['"]?(.+?)['"]?\s*$/,
  total: /^\s*Time:\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)\s*\(Saving:\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)\)\s*$/,
  quit: /^\s*Blender quit\s*$/,
  scene: /^SIMBLY_SCENE (\{.*\})\s*$/,
  banner: /^Blender\s+(\d+\.\d+(?:\.\d+)?)\b.*\((?:hash|build)/,
};

/**
 * Parse one Blender CLI output line (Blender 3.x–5.x formats; 2.8x/2.9x tile wording also accepted).
 * Returns null for any line it does not recognise — unknown lines are kept in the log, never guessed.
 */
export function parseProgressLine(line) {
  const text = String(line ?? "").replace(/\r$/, "");
  let m;
  if ((m = RX.scene.exec(text))) {
    try {
      return { type: "scene-settings", settings: JSON.parse(m[1]) };
    } catch {
      return null;
    }
  }
  if ((m = RX.total.exec(text))) return { type: "total-time", blenderTime: parseClock(m[1]), saving: parseClock(m[2]) };
  if ((m = RX.saved.exec(text))) return { type: "saved", file: m[1] };
  if (RX.quit.test(text)) return { type: "quit" };
  if ((m = RX.banner.exec(text.trim()))) return { type: "banner", version: m[1] };
  const st = RX.status.exec(text.trim());
  if (!st) return null;
  const rest = st[2];
  const fields = rest.split("|").map((s) => s.trim());
  const statusText = fields.at(-1) ?? "";
  const tm = RX.time.exec(rest);
  const rm = RX.remaining.exec(rest);
  const out = { type: "render-status", frame: Number(st[1]), blenderTime: tm ? parseClock(tm[1]) : null, remaining: rm ? parseClock(rm[1]) : null, status: statusText, sample: null, tiles: null, fraction: null, finished: false };
  if (RX.finished.test(rest)) {
    out.finished = true;
    out.fraction = 1;
    return out;
  }
  const smp = RX.sample.exec(statusText);
  const rt = RX.rendered.exec(statusText);
  const pt = !rt && RX.ptTile.exec(statusText);
  const gt = !rt && !pt && RX.tile.exec(statusText);
  if (smp) out.sample = { n: Number(smp[1]), m: Number(smp[2]) };
  if (rt) out.tiles = { n: Number(rt[1]), m: Number(rt[2]), meaning: "rendered" };
  else if (pt || gt) {
    const t = pt || gt;
    out.tiles = { n: Number(t[1]), m: Number(t[2]), meaning: "current" };
  }
  const ok = (x) => x && x.m > 0 && x.n >= 0 && x.n <= x.m;
  if (ok(out.sample) && !out.tiles) out.fraction = out.sample.n / out.sample.m;
  else if (ok(out.tiles) && !out.sample) out.fraction = out.tiles.meaning === "rendered" ? out.tiles.n / out.tiles.m : (out.tiles.n - 1) / out.tiles.m;
  else if (ok(out.tiles) && ok(out.sample)) {
    const done = out.tiles.meaning === "rendered" ? out.tiles.n : out.tiles.n - 1;
    out.fraction = Math.min(1, (Math.min(done, out.tiles.m - 1) + out.sample.n / out.sample.m) / out.tiles.m);
    out.composite = true;
  }
  if (out.fraction !== null) out.fraction = Math.max(0, Math.min(1, out.fraction));
  return out;
}

/**
 * Progress-sufficiency rule. events: [{t, fraction, blenderTime}] in arrival order (host seconds since spawn).
 * Returns { mode: "measured-progress" | "completion-only", ... } — never interpolates.
 */
export function assessProgress(events, wallSeconds, rule = PROGRESS_RULE) {
  const pts = events.filter((e) => typeof e.fraction === "number");
  const reasons = [];
  let monotone = true;
  for (let i = 1; i < pts.length; i++) if (pts[i].fraction < pts[i - 1].fraction - 1e-12) monotone = false;
  const finalFraction = pts.length ? pts.at(-1).fraction : null;
  // Timing consistency: host arrival offsets must track Blender's own clock (detects buffered output).
  const timed = pts.filter((e) => typeof e.blenderTime === "number");
  let maxTimingDeviation = null;
  if (timed.length >= 2) {
    maxTimingDeviation = 0;
    for (const e of timed) maxTimingDeviation = Math.max(maxTimingDeviation, Math.abs(e.t - timed[0].t - (e.blenderTime - timed[0].blenderTime)));
  }
  const tol = rule.timingToleranceSeconds + rule.timingToleranceRelative * (wallSeconds ?? 0);
  const timingConsistent = maxTimingDeviation !== null && maxTimingDeviation <= tol;
  if (pts.length < rule.minEvents) reasons.push(`progress events ${pts.length} < ${rule.minEvents}`);
  if (!monotone) reasons.push("progress fraction decreased");
  if (finalFraction === null || finalFraction < rule.minFinalFraction) reasons.push(`final progress ${finalFraction ?? "none"} < ${rule.minFinalFraction}`);
  if (maxTimingDeviation === null) reasons.push("no Blender clock values to verify arrival timing");
  else if (!timingConsistent) reasons.push(`arrival times deviate from Blender's clock by ${maxTimingDeviation.toFixed(3)} s > ${tol.toFixed(3)} s (buffered output)`);
  return {
    mode: reasons.length ? "completion-only" : "measured-progress",
    events: pts.length,
    monotone,
    finalFraction,
    maxTimingDeviation,
    timingTolerance: tol,
    reasons,
    rule: { ...rule },
  };
}

// ------------------------------------------------------------------ run

/**
 * Run one job. Records spawn / every output line / exit timestamps (host clock, seconds since spawn),
 * exit code, full log, the output PNG (SHA256, decoded size, pixel SHA256) and the progress assessment.
 * Never throws for a failed render: exitCode / error carry it. Throws only for an invalid job or missing binary.
 */
export function runJob(job, { blenderPath, scenePath, workDir = os.tmpdir(), timeoutMs = 30 * 60_000, onEvent, keepOutputAs = null, env = process.env } = {}) {
  if (!blenderPath || !existsSync(blenderPath)) throw Error("Blender binary not found; refusing to run");
  const outDir = mkdtempSync(path.join(workDir, "simbly-bld-"));
  const cmd = buildCommand(job, { blenderPath, scenePath, outDir });
  return new Promise((resolve) => {
    const t0 = performance.now();
    const rel = () => (performance.now() - t0) / 1000;
    const startedAt = new Date().toISOString();
    const lines = [];
    const events = [{ type: "start", t: 0 }];
    let firstOutput = null;
    let timedOut = false;
    let spawnError = null;
    const child = spawn(cmd.file, cmd.args, { stdio: ["ignore", "pipe", "pipe"], shell: false, windowsHide: true, env: { ...env, PYTHONUNBUFFERED: "1" } });
    onEvent?.(events[0]);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {}
    }, timeoutMs);
    const pending = { o: "", e: "" };
    const onLine = (s, text) => {
      const t = rel();
      lines.push({ t, s, text });
      const p = parseProgressLine(text);
      if (p) {
        const ev = { t, ...p };
        events.push(ev);
        onEvent?.(ev);
      }
    };
    const feed = (s) => (b) => {
      if (firstOutput === null) firstOutput = rel();
      pending[s] += b.toString("utf8");
      let i;
      // A lone "\r" at the end of a chunk may be the first half of "\r\n": wait for the next chunk.
      while ((i = pending[s].search(/\r\n|\n|\r(?=[^\n])/)) >= 0) {
        const line = pending[s].slice(0, i);
        const nl = pending[s][i] === "\r" && pending[s][i + 1] === "\n" ? 2 : 1;
        pending[s] = pending[s].slice(i + nl);
        onLine(s, line);
      }
    };
    child.stdout.on("data", feed("o"));
    child.stderr.on("data", feed("e"));
    child.on("error", (e) => (spawnError = e.message));
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      for (const s of ["o", "e"]) if (pending[s].replace(/\r$/, "")) onLine(s, pending[s].replace(/\r$/, ""));
      const wall = rel();
      const exit = { type: "exit", t: wall, code, signal };
      events.push(exit);
      onEvent?.(exit);
      let output = null;
      if (existsSync(cmd.outputFile)) {
        const buf = readFileSync(cmd.outputFile);
        output = { file: "frame_0001.png", bytes: buf.length, sha256: sha256(buf), decoded: false };
        try {
          const img = decodePng(buf);
          Object.assign(output, { decoded: true, width: img.width, height: img.height, colorType: img.colorType, pixelSha256: pixelSha256(img), sizeMatchesPreset: img.width === cmd.preset.width && img.height === cmd.preset.height });
        } catch (e) {
          output.decodeError = e.message;
        }
        if (keepOutputAs) {
          mkdirSync(path.dirname(keepOutputAs), { recursive: true });
          copyFileSync(cmd.outputFile, keepOutputAs);
        }
      }
      rmSync(outDir, { recursive: true, force: true });
      const status = events.filter((e) => e.type === "render-status");
      const finished = status.find((e) => e.finished) ?? null;
      const scene = events.find((e) => e.type === "scene-settings")?.settings ?? null;
      const total = events.find((e) => e.type === "total-time") ?? null;
      const progress = assessProgress(status, wall);
      resolve({
        schema: "simbly-blender-run-1",
        adapter: BLENDER_ADAPTER_VERSION,
        preset: cmd.preset.id,
        device: cmd.device,
        command: cmd.display,
        startedAt,
        exitCode: code,
        signal: signal ?? null,
        timedOut,
        spawnError,
        wallSeconds: wall,
        firstOutputSeconds: firstOutput,
        renderFinishedSeconds: finished ? finished.t : null,
        blenderReportedRenderSeconds: finished?.blenderTime ?? null,
        blenderReportedTotalSeconds: total?.blenderTime ?? null,
        scene,
        output,
        progress,
        progressPoints: progress.mode === "measured-progress" ? status.filter((e) => typeof e.fraction === "number").map((e) => ({ t: e.t, fraction: e.fraction, blenderTime: e.blenderTime })) : [],
        events: events.map((e) => (e.type === "scene-settings" ? { t: e.t, type: e.type } : e)),
        log: lines,
      });
    });
  });
}
