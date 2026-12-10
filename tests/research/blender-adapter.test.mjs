// Blender adapter + PNG verification. No Blender is installed or run: parser inputs are hand-written, clearly labeled
// fixture lines, and runJob is exercised against a TEST-ONLY stub executable in a temp dir (tests/blender-stub.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { deflateSync } from "node:zlib";
import { ROOT } from "../helpers.mjs";
import { makeBlenderStub } from "./blender-stub.mjs";
import {
  parseProgressLine,
  parseClock,
  parseBlenderVersion,
  assessProgress,
  buildCommand,
  validateJob,
  detectBlender,
  runJob,
  verifyScene,
  BLENDER_PRESETS,
  BLENDER_DEVICES,
  PROGRESS_RULE,
} from "../../research/measure/blender/adapter.mjs";
import { decodePng, encodePng, chunk, PNG_SIGNATURE, compareImages, withinTolerance, pixelSha256 } from "../../research/measure/blender/png.mjs";

const SCENE_DIR = join(ROOT, "research/workloads/blender-scene");
const SCENE = join(SCENE_DIR, "scene.py");

// ---------------------------------------------------------------- parser (FIXTURE lines, hand-written in Blender CLI format)
const FIXTURE_LINES = {
  sample3x: "Fra:1 Mem:69.27M (Peak 69.27M) | Time:00:00.54 | Remaining:00:07.87 | Mem:19.52M, Peak:19.52M | Scene, ViewLayer | Sample 16/128",
  finished: "Fra:1 Mem:69.27M (Peak 70.10M) | Time:00:09.33 | Mem:19.52M, Peak:19.52M | Scene, ViewLayer | Finished",
  tilesSample: "Fra:1 Mem:120.0M (Peak 130.0M) | Time:01:02.50 | Remaining:00:30.00 | Mem:40.0M, Peak:41.0M | Scene, ViewLayer | Rendered 1/4 Tiles, Sample 64/128",
  rendered29: "Fra:1 Mem:84.53M (Peak 85.11M) | Time:00:00.66 | Remaining:00:03.68 | Mem:10.22M, Peak:10.22M | Scene, View Layer | Rendered 27/135 Tiles",
  ptTile28: "Fra:1 Mem:84.53M (Peak 85.11M) | Time:00:02.94 | Remaining:00:24.89 | Mem:10.22M, Peak:10.22M | Scene, View Layer | Path Tracing Tile 3/135",
  sync: "Fra:1 Mem:10.00M (Peak 10.00M) | Time:00:00.10 | Mem:0.00M, Peak:0.00M | Scene, ViewLayer | Synchronizing object | Cube",
  hours: "Fra:1 Mem:1.0G (Peak 1.2G) | Time:01:02:03.45 | Remaining:00:10:00.00 | Mem:1.0G, Peak:1.0G | Scene, ViewLayer | Sample 100/4096",
  saved: "Saved: '/tmp/x/frame_0001.png'",
  total: " Time: 00:09.53 (Saving: 00:00.02)",
  quit: "Blender quit",
  banner: "Blender 4.2.3 LTS (hash 3e4ca61cb5cd built 2024-10-15 01:30:44)",
};

test("parser (fixture lines): Cycles sample / tiles / finished / time / remaining variants", () => {
  const s = parseProgressLine(FIXTURE_LINES.sample3x);
  assert.equal(s.type, "render-status");
  assert.deepEqual(s.sample, { n: 16, m: 128 });
  assert.equal(s.fraction, 16 / 128);
  assert.equal(s.blenderTime, 0.54);
  assert.equal(s.remaining, 7.87);
  const f = parseProgressLine(FIXTURE_LINES.finished);
  assert.equal(f.finished, true);
  assert.equal(f.fraction, 1);
  assert.equal(f.blenderTime, 9.33);
  const ts = parseProgressLine(FIXTURE_LINES.tilesSample);
  assert.equal(ts.composite, true);
  assert.ok(Math.abs(ts.fraction - (1 + 0.5) / 4) < 1e-12);
  assert.equal(ts.blenderTime, 62.5);
  assert.equal(parseProgressLine(FIXTURE_LINES.rendered29).fraction, 27 / 135);
  assert.equal(parseProgressLine(FIXTURE_LINES.ptTile28).fraction, 2 / 135);
  const sy = parseProgressLine(FIXTURE_LINES.sync);
  assert.equal(sy.fraction, null, "a status line without progress carries no fraction");
  assert.equal(parseProgressLine(FIXTURE_LINES.hours).blenderTime, 3723.45);
  assert.deepEqual(parseProgressLine(FIXTURE_LINES.saved), { type: "saved", file: "/tmp/x/frame_0001.png" });
  assert.deepEqual(parseProgressLine(FIXTURE_LINES.total), { type: "total-time", blenderTime: 9.53, saving: 0.02 });
  assert.deepEqual(parseProgressLine(FIXTURE_LINES.quit), { type: "quit" });
  assert.equal(parseProgressLine(FIXTURE_LINES.banner).version, "4.2.3");
  assert.equal(parseProgressLine('SIMBLY_SCENE {"preset":"res360-s32"}').settings.preset, "res360-s32");
});

test("parser returns null for unrecognised lines (never guesses)", () => {
  for (const l of ["", "Read prefs: /x/userpref.blend", "Sample 3/10 without status prefix", "Fra:x garbage", "Warning: something", "SIMBLY_SCENE {broken", "Time: soon"])
    assert.equal(parseProgressLine(l), null, l);
  assert.equal(parseClock("00:01.50"), 1.5);
  assert.equal(parseClock("1:00:00"), 3600);
  assert.equal(parseClock("abc"), null);
  const v = parseBlenderVersion("Blender 4.2.3 LTS\n\tbuild date: 2024-10-15\n\tbuild hash: 3e4ca61cb5cd\n");
  assert.equal(v.version, "4.2.3");
  assert.equal(v.buildHash, "3e4ca61cb5cd");
  assert.equal(parseBlenderVersion("not blender"), null);
});

test("progress sufficiency: too few, decreasing, incomplete or buffered progress → completion-only", () => {
  const good = Array.from({ length: 10 }, (_, i) => ({ t: 1 + i * 0.5, blenderTime: 0.9 + i * 0.5, fraction: (i + 1) / 10 }));
  assert.equal(assessProgress(good, 6).mode, "measured-progress");
  assert.equal(assessProgress(good.slice(0, PROGRESS_RULE.minEvents - 1), 6).mode, "completion-only");
  const dec = good.map((e, i) => (i === 5 ? { ...e, fraction: 0.1 } : e));
  assert.equal(assessProgress(dec, 6).monotone, false);
  assert.equal(assessProgress(dec, 6).mode, "completion-only");
  assert.equal(assessProgress(good.map((e) => ({ ...e, fraction: e.fraction * 0.5 })), 6).mode, "completion-only");
  const buffered = good.map((e) => ({ ...e, t: 5.9 })); // all lines arrived together at the end
  const b = assessProgress(buffered, 6);
  assert.equal(b.mode, "completion-only");
  assert.ok(b.reasons.some((r) => /buffered/.test(r)));
  assert.equal(assessProgress([], 6).mode, "completion-only");
  assert.equal(assessProgress(good.map((e) => ({ t: e.t, fraction: e.fraction })), 6).mode, "completion-only", "arrival timing cannot be verified without Blender's clock");
});

// ---------------------------------------------------------------- command
test("command builder: enumerated presets only, GPU refused, no extra fields, no shell strings", () => {
  const ctx = { blenderPath: "/opt/blender", scenePath: "/k/scene.py", outDir: "/tmp/o" };
  const c = buildCommand({ preset: "res720-s128" }, ctx);
  assert.deepEqual(c.args.slice(0, 7), ["-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "2", "--python", "/k/scene.py"]);
  assert.deepEqual(c.args.slice(-3), ["--", "--simbly-preset", "res720-s128"]);
  assert.ok(c.args.indexOf("-f") < c.args.indexOf("--"), "render flag precedes script arguments");
  assert.equal(c.outputFile, "/tmp/o/frame_0001.png");
  assert.ok(!c.display.includes("/k/") && !c.display.includes("/tmp/o"), "display hides local paths");
  for (const bad of [{ preset: "res1080-s64" }, { preset: "res360-s32; rm -rf /" }, { preset: "__proto__" }, { preset: "toString" }, {}, null, { preset: "res360-s32", samples: 9 }, { preset: "res360-s32", device: "TPU" }])
    assert.throws(() => buildCommand(bad, ctx), undefined, JSON.stringify(bad));
  assert.equal(BLENDER_DEVICES.GPU.supported, false);
  assert.throws(() => validateJob({ preset: "res360-s32", device: "GPU" }), /not supported/);
  assert.throws(() => buildCommand({ preset: "res360-s32" }, { ...ctx, scenePath: "relative/scene.py" }), /absolute/);
});

test("scene.py presets equal the adapter presets; scene matches its SHA256 manifest", () => {
  const py = readFileSync(SCENE, "utf8");
  const found = Object.fromEntries([...py.matchAll(/"(res\d+-s\d+)":\s*\((\d+),\s*(\d+),\s*(\d+)\)/g)].map((m) => [m[1], [+m[2], +m[3], +m[4]]]));
  assert.deepEqual(found, Object.fromEntries(Object.values(BLENDER_PRESETS).map((p) => [p.id, [p.width, p.height, p.samples]])));
  assert.match(py, /c\.device = "CPU"/);
  assert.match(py, /use_denoising", False/);
  assert.doesNotMatch(py, /\.blend["']/, "no .blend input");
  assert.ok(verifyScene(SCENE_DIR).sceneSha256);
});

test("detectBlender returns not-found cleanly (no install, no network)", () => {
  const empty = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-nopath-"));
  try {
    const r = detectBlender({ env: { PATH: empty, HOME: empty }, platform: "linux", includeDefaults: true });
    // linux defaults /usr/bin/blender, /snap/bin/blender do not exist on macOS
    assert.equal(r.found, false);
    assert.ok(Array.isArray(r.searched));
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
  const machineHasBlender = existsSync("/Applications/Blender.app") || existsSync(join(process.env.HOME ?? "", "Applications/Blender.app")) || (process.env.PATH ?? "").split(":").some((d) => existsSync(join(d, "blender")));
  if (!machineHasBlender) assert.equal(detectBlender({ hash: false }).found, false, "Blender is not installed on this machine");
});

// ---------------------------------------------------------------- runJob against the TEST STUB
test("runJob end-to-end against a TEST STUB: timestamps, exit, log, PNG hash, measured progress", { timeout: 30000 }, async () => {
  const stub = makeBlenderStub();
  try {
    const det = detectBlender({ env: { SIMBLY_BLENDER: stub.file }, includeDefaults: false });
    assert.equal(det.found, true);
    assert.equal(det.usable, true);
    assert.match(det.versionLine, /TEST STUB/);
    const seen = [];
    const env = { ...process.env, SIMBLY_STUB_MODE: "progress" };
    const r = await runJob({ preset: "res360-s32" }, { blenderPath: stub.file, scenePath: SCENE, workDir: stub.dir, env, onEvent: (e) => seen.push(e.type) });
    assert.equal(r.exitCode, 0);
    assert.equal(seen[0], "start");
    assert.equal(seen.at(-1), "exit");
    assert.ok(r.wallSeconds > 0.3 && r.renderFinishedSeconds <= r.wallSeconds);
    assert.equal(r.output.decoded, true);
    assert.equal(r.output.sizeMatchesPreset, true);
    assert.match(r.output.sha256, /^[0-9a-f]{64}$/);
    assert.equal(r.progress.mode, "measured-progress", JSON.stringify(r.progress.reasons));
    assert.equal(r.progressPoints.length, 17);
    for (let i = 1; i < r.progressPoints.length; i++) assert.ok(r.progressPoints[i].t >= r.progressPoints[i - 1].t);
    assert.ok(r.log.some((l) => l.text.includes("unrecognised")), "unrecognised lines stay in the full log");
    assert.ok(!r.events.some((e) => e.text), "events are parsed lines only");
    assert.equal(r.scene.scene, "TEST STUB");
    const again = await runJob({ preset: "res360-s32" }, { blenderPath: stub.file, scenePath: SCENE, workDir: stub.dir, env });
    assert.equal(again.output.sha256, r.output.sha256, "exact hash check within a device");
  } finally {
    stub.cleanup();
  }
});

test("runJob: silent and buffered output fall back to completion-only; failures and bad PNGs are reported", { timeout: 30000 }, async () => {
  const stub = makeBlenderStub();
  const run = (mode) => runJob({ preset: "res360-s32" }, { blenderPath: stub.file, scenePath: SCENE, workDir: stub.dir, env: { ...process.env, SIMBLY_STUB_MODE: mode } });
  try {
    const silent = await run("silent");
    assert.equal(silent.exitCode, 0);
    assert.equal(silent.progress.mode, "completion-only");
    assert.deepEqual(silent.progressPoints, []);
    const buffered = await run("buffered");
    assert.equal(buffered.progress.mode, "completion-only", "lines that arrive in one burst are not measured progress");
    assert.deepEqual(buffered.progressPoints, []);
    const fail = await run("fail");
    assert.equal(fail.exitCode, 2);
    assert.equal(fail.output, null);
    const bad = await run("badpng");
    assert.equal(bad.output.decoded, false);
    assert.match(bad.output.decodeError, /signature/);
    await assert.rejects(async () => runJob({ preset: "res360-s32" }, { blenderPath: join(stub.dir, "missing"), scenePath: SCENE }), /not found/);
  } finally {
    stub.cleanup();
  }
});

// ---------------------------------------------------------------- PNG (generated in-test with zlib)
const img = (w, h, ch, f) => {
  const data = Buffer.alloc(w * h * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < ch; k++) data[(y * w + x) * ch + k] = f(x, y, k);
  return { width: w, height: h, channels: ch, data };
};
const ihdr = (w, h, depth, ct, interlace = 0) => {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(w, 0);
  b.writeUInt32BE(h, 4);
  b[8] = depth;
  b[9] = ct;
  b[12] = interlace;
  return b;
};
const rawPng = (hdr, raw, extra = []) => Buffer.concat([PNG_SIGNATURE, chunk("IHDR", hdr), ...extra, chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);

test("PNG decode: RGB and RGBA, all five filters, round trip", () => {
  const a = img(7, 5, 3, (x, y, k) => (x * 37 + y * 11 + k * 90) & 0xff);
  const b = img(4, 6, 4, (x, y, k) => (k === 3 ? 255 - x * 10 : (x * y * 13 + k) & 0xff));
  for (const src of [a, b])
    for (const filter of [0, 1, 2, 3, 4]) {
      const d = decodePng(encodePng(src, { filter }));
      assert.equal(d.width, src.width);
      assert.equal(d.channels, src.channels);
      assert.ok(d.data.equals(src.data), `filter ${filter}, ${src.channels} channels`);
      assert.equal(pixelSha256(d), pixelSha256(decodePng(encodePng(src))));
    }
  // ancillary chunks are skipped
  const withText = rawPng(ihdr(1, 1, 8, 2), Buffer.from([0, 1, 2, 3]), [chunk("tEXt", Buffer.from("Comment\0test"))]);
  assert.deepEqual([...decodePng(withText).data], [1, 2, 3]);
});

test("PNG decode rejects unsupported formats explicitly", () => {
  assert.throws(() => decodePng(Buffer.from("hello")), /signature/);
  assert.throws(() => decodePng(rawPng(ihdr(1, 1, 16, 2), Buffer.alloc(7))), /bit depth 16/);
  assert.throws(() => decodePng(rawPng(ihdr(1, 1, 8, 0), Buffer.alloc(2))), /color type 0/);
  assert.throws(() => decodePng(rawPng(ihdr(1, 1, 8, 4), Buffer.alloc(3))), /color type 4/);
  assert.throws(() => decodePng(Buffer.concat([PNG_SIGNATURE, chunk("IHDR", ihdr(1, 1, 8, 3)), chunk("PLTE", Buffer.alloc(3)), chunk("IDAT", deflateSync(Buffer.alloc(2))), chunk("IEND", Buffer.alloc(0))])), /palette/);
  assert.throws(() => decodePng(rawPng(ihdr(1, 1, 8, 2, 1), Buffer.alloc(4))), /interlaced/);
  assert.throws(() => decodePng(rawPng(ihdr(1, 1, 8, 2), Buffer.from([7, 0, 0, 0]))), /filter type 7/);
  assert.throws(() => decodePng(rawPng(ihdr(2, 1, 8, 2), Buffer.alloc(4))), /decompressed size/);
  const good = encodePng(img(2, 2, 3, () => 9));
  const corrupt = Buffer.from(good);
  corrupt[40] ^= 0xff;
  assert.throws(() => decodePng(corrupt), /CRC|truncated|invalid/);
  assert.throws(() => decodePng(good.subarray(0, good.length - 12)), /IEND|truncated/);
});

test("image comparison: identity vs tolerance (PSNR) are separate checks", () => {
  const a = decodePng(encodePng(img(16, 16, 3, (x, y) => (x * 16 + y) & 0xff)));
  const same = compareImages(a, a);
  assert.equal(same.identical, true);
  assert.equal(same.psnrDb, Infinity);
  const nudged = { ...a, data: Buffer.from(a.data) };
  nudged.data[0] ^= 1;
  const c = compareImages(a, nudged);
  assert.equal(c.identical, false);
  assert.equal(c.maxAbsDiff, 1);
  assert.equal(c.differingPixels, 1);
  assert.ok(withinTolerance(c), "tiny difference is within tolerance but NOT identical");
  const noisy = { ...a, data: Buffer.from(a.data.map((v, i) => (i % 2 ? 255 - v : v))) };
  assert.equal(withinTolerance(compareImages(a, noisy)), false);
  assert.equal(compareImages(a, decodePng(encodePng(img(8, 8, 3, () => 0)))).sameSize, false);
});
