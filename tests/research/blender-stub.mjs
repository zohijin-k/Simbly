// TEST-ONLY fake "blender" executable generator. NOT Blender, and nothing it prints is a measurement.
// The stub imitates the Blender CLI line FORMAT (hand-written from the documented format, not captured from a real
// Blender run) so that the adapter's spawn / line timing / parsing / PNG verification can be tested end to end.
// It is written only into a temporary directory created by the test and deleted afterwards.
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { ROOT } from "../helpers.mjs";

const PNG_URL = pathToFileURL(join(ROOT, "research/measure/blender/png.mjs")).href;

/** Stub modes (env SIMBLY_STUB_MODE): progress | silent | buffered | fail | badpng */
export function makeBlenderStub() {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-blender-stub-"));
  const file = join(dir, "blender");
  const src = `#!${process.execPath}
// TEST STUB — NOT BLENDER. Prints Blender-format lines for adapter tests only.
import { writeFileSync } from "node:fs";
import { encodePng } from ${JSON.stringify(PNG_URL)};
const argv = process.argv.slice(2);
const mode = process.env.SIMBLY_STUB_MODE ?? "progress";
if (argv[0] === "--version") {
  console.log("Blender 4.2.0 (TEST STUB - NOT BLENDER)\\n\\tbuild date: 2000-01-01\\n\\tbuild hash: 000000000000\\n\\tbuild branch: test-stub\\n\\tbuild platform: Test");
  process.exit(0);
}
const sizes = { "res360-s32": [640, 360, 32], "res360-s128": [640, 360, 128], "res720-s32": [1280, 720, 32], "res720-s128": [1280, 720, 128] };
const preset = argv[argv.indexOf("--simbly-preset") + 1];
const pattern = argv[argv.indexOf("-o") + 1];
const [w, h, samples] = sizes[preset];
const t0 = performance.now();
const clock = () => { const s = (performance.now() - t0) / 1000; return String(Math.floor(s / 60)).padStart(2, "0") + ":" + (s % 60).toFixed(2).padStart(5, "0"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const held = [];
const out = (l) => (mode === "buffered" ? held.push(l) : process.stdout.write(l + "\\n"));
out("Blender 4.2.0 (hash 000000000000 built 2000-01-01 00:00:00)");
out("SIMBLY_SCENE " + JSON.stringify({ scene: "TEST STUB", preset, width: w, height: h, samples, device: "CPU" }));
out("Some unrecognised line that the parser must ignore");
if (mode === "fail") { process.stderr.write("Error: TEST STUB failure\\n"); process.exit(2); }
if (mode !== "silent") {
  out("Fra:1 Mem:10.00M (Peak 10.00M) | Time:" + clock() + " | Mem:1.00M, Peak:1.00M | Scene, ViewLayer | Synchronizing object | Ground");
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    await sleep(mode === "buffered" ? 80 : 25);
    const n = Math.round((i / steps) * samples);
    out("Fra:1 Mem:10.00M (Peak 10.00M) | Time:" + clock() + " | Remaining:00:01.00 | Mem:1.00M, Peak:1.00M | Scene, ViewLayer | Sample " + n + "/" + samples);
  }
  out("Fra:1 Mem:10.00M (Peak 10.00M) | Time:" + clock() + " | Mem:1.00M, Peak:1.00M | Scene, ViewLayer | Finished");
} else await sleep(200);
const file = pattern.replace("####", "0001") + ".png";
const data = Buffer.alloc(w * h * 3);
for (let i = 0; i < data.length; i++) data[i] = (i * 7) & 0xff;
const png = mode === "badpng" ? Buffer.from("not a png") : encodePng({ width: w, height: h, channels: 3, data });
writeFileSync(file, png);
out("Saved: '" + file + "'");
out(" Time: " + clock() + " (Saving: 00:00.01)");
out("");
out("Blender quit");
if (mode === "buffered") { await sleep(300); process.stdout.write(held.join("\\n") + "\\n"); }
`;
  writeFileSync(file, src);
  chmodSync(file, 0o755);
  return { dir, file, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
