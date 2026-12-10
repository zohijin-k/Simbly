// Development task harness: runs the REAL TypeScript compiler (tsc from the separately provisioned research toolchain)
// on a frozen copy of this repository's own TypeScript sources and records start / progress / completion events.
//
// Used by: research/measure/record-dev.mjs (registered measurement), server.mjs (local "run on this device"),
//          tests/dev-harness.test.mjs.
//
// What is fixed (the job input):  fixture files (SHA256 manifest), tsconfig (generated here), TypeScript version,
//                                 @types/node version, scenario edit, command line.
// What is recorded per run:       wall time spawn→exit, time to first output, tsc's own phase timers
//                                 (--extendedDiagnostics), exit code, emitted-output hash, full stdout log.
// What is NOT claimed:            performance of other projects, of editors/IDEs, of other tsc versions, or of tsc as a whole.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, appendFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import os from "node:os";
import { RESEARCH_TOOL_DIR } from "../tools/external-toolchain.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FIXTURE = join(ROOT, "research/workloads/dev-tsc/fixture");
export const MANIFEST = join(ROOT, "research/workloads/dev-tsc/manifest.json");
const TSC = join(ROOT, RESEARCH_TOOL_DIR, "typescript/bin/tsc");
const TYPES = join(ROOT, RESEARCH_TOOL_DIR, "@types");
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

export const DEV_HARNESS_VERSION = "simbly-dev-harness-0.1.0";

/** Scenarios = fixed job inputs. Never parameterized by user input. */
export const DEV_SCENARIOS = {
  full: {
    id: "full",
    label: "전체 빌드",
    plain: "빌드 기록이 없는 상태에서 프로젝트 전체를 처음부터 컴파일",
    incremental: false,
    edit: null,
    cache: "tsc 증분 캐시 없음 (새 작업 폴더) · OS 파일 캐시는 사전 실행으로 데워진 상태",
  },
  incremental: {
    id: "incremental",
    label: "파일 하나 수정 후 다시 빌드",
    plain: "직전 빌드 기록(.tsbuildinfo)이 있는 상태에서 파일 하나를 고치고 다시 컴파일",
    incremental: true,
    edit: { file: "packages/engine-reference/src/geometry.ts", append: "\nfunction simblyEditMarker(): number {\n  return 1;\n}\nvoid simblyEditMarker;\n", note: "geometry.ts에 내부 함수 1개 추가 (공개 API 변화 없음)" },
    cache: "tsc 증분 캐시 있음 (같은 입력으로 직전에 빌드) · 파일 1개 변경 · OS 파일 캐시 데워진 상태",
  },
};

/** Execution profiles available on the reference device. Only `default` is used for the local live run. */
export const DEV_PROFILES = {
  default: { id: "default", label: "기본 실행", command: [] },
  "ecore-clamp": { id: "ecore-clamp", label: "효율 코어 제한 실행 (macOS QoS background clamp)", command: ["taskpolicy", "-c", "background"] },
};

export const PACKAGE_JSON = { private: true, type: "module" };

export function tsconfigFor(scenario) {
  return {
    compilerOptions: {
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      outDir: "dist",
      rootDir: ".",
      esModuleInterop: true,
      skipLibCheck: true,
      resolveJsonModule: true,
      typeRoots: [TYPES],
      types: ["node"],
      incremental: scenario.incremental,
      ...(scenario.incremental ? { tsBuildInfoFile: "dist/.tsbuildinfo" } : {}),
    },
    include: ["packages/engine-reference/src/**/*.ts", "packages/contracts/src/**/*.ts"],
  };
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, base));
    else out.push(relative(base, p).split("\\").join("/"));
  }
  return out;
}

/** Manifest of the frozen fixture: per-file SHA256 and line count, plus one fixture SHA. */
export function buildManifest() {
  const files = listFiles(FIXTURE).map((f) => {
    const buf = readFileSync(join(FIXTURE, f));
    return { path: f, sha256: sha(buf), lines: buf.toString("utf8").split("\n").length, bytes: buf.length };
  });
  return {
    schema: "simbly-dev-fixture-1",
    id: "dev-tsc-engine-reference",
    origin: "Copied from this repository (packages/engine-reference/src, packages/contracts/src) on 2026-11-30. Self-authored code; internal use permitted.",
    fixtureSha256: sha(files.map((f) => `${f.path}:${f.sha256}`).join("\n")),
    files,
    totals: { files: files.length, lines: files.reduce((a, f) => a + f.lines, 0), bytes: files.reduce((a, f) => a + f.bytes, 0) },
  };
}

export function toolVersions() {
  const v = (p) => JSON.parse(readFileSync(join(ROOT, RESEARCH_TOOL_DIR, p), "utf8")).version;
  return { node: process.version, typescript: v("typescript/package.json"), typesNode: v("@types/node/package.json") };
}

/** Verify the fixture on disk equals the sealed manifest (refuse to run on a changed input). */
export function verifyFixture() {
  const sealed = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const now = buildManifest();
  if (now.fixtureSha256 !== sealed.fixtureSha256) throw Error(`fixture changed: ${now.fixtureSha256} != sealed ${sealed.fixtureSha256}`);
  return sealed;
}

function copyFixture(to) {
  for (const f of listFiles(FIXTURE)) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    writeFileSync(join(to, f), readFileSync(join(FIXTURE, f)));
  }
}

function hashOutput(dir) {
  const d = join(dir, "dist");
  if (!existsSync(d)) return null;
  const files = listFiles(d).filter((f) => !f.endsWith(".tsbuildinfo"));
  return { files: files.length, sha256: sha(files.map((f) => `${f}:${sha(readFileSync(join(d, f)))}`).join("\n")) };
}

/** Parse tsc --extendedDiagnostics output into numbers (seconds for times). */
export function parseDiagnostics(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Za-z][A-Za-z /]+?):\s+([\d.]+)(s|K)?\s*$/.exec(line.trim());
    if (m) out[m[1].trim()] = Number(m[2]);
  }
  return out;
}

/** Ordered phases from tsc's own timers. Gaps (process start, module load, exit) are derived from wall time. */
export function phasesFrom(diag, wallSeconds, firstOutputSeconds) {
  const program = diag["Program time"] ?? (diag["I/O Read time"] ?? 0) + (diag["Parse time"] ?? 0) + (diag["ResolveModule time"] ?? 0);
  const bind = diag["Bind time"] ?? 0;
  const check = diag["Check time"] ?? 0;
  const emit = diag["Emit time"] ?? 0;
  const total = diag["Total time"] ?? program + bind + check + emit;
  // tsc prints diagnostics after its work; everything before its Total time on the wall clock is process + compiler load.
  const end = firstOutputSeconds ?? wallSeconds;
  const startup = Math.max(0, end - total);
  const seq = [
    ["startup", "tsc 시작 (Node·컴파일러 로드)", startup],
    ["program", "파일 읽기·구문 분석", program],
    ["bind", "기호 연결", bind],
    ["check", "타입 검사", check],
    ["emit", "JavaScript 출력", emit],
  ];
  const phases = [];
  let t = 0;
  for (const [id, label, dur] of seq) {
    phases.push({ id, label, start: t, end: t + dur });
    t += dur;
  }
  phases.push({ id: "exit", label: "결과 출력·종료", start: t, end: Math.max(t, wallSeconds) });
  return phases;
}

/** Prepare a fresh work dir for a scenario (incremental: untimed priming build + fixed edit). */
export async function prepare(scenarioId) {
  const sc = DEV_SCENARIOS[scenarioId];
  if (!sc) throw Error("unknown scenario " + scenarioId);
  const dir = mkdtempSync(join(os.tmpdir(), "simbly-dev-"));
  copyFixture(dir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(tsconfigFor(sc), null, 2));
  writeFileSync(join(dir, "package.json"), JSON.stringify(PACKAGE_JSON, null, 2)); // same module type as this repository
  if (sc.incremental) {
    const prime = await runTsc(dir, "default");
    if (prime.exitCode !== 0) throw Error("priming build failed: " + prime.log.slice(0, 400));
    appendFileSync(join(dir, sc.edit.file), sc.edit.append);
  }
  return dir;
}

export function cleanup(dir) {
  if (dir && dir.startsWith(os.tmpdir())) rmSync(dir, { recursive: true, force: true });
}

/**
 * Run tsc once in `dir`. onEvent receives {type:"start"|"output"|"exit", t} with t in seconds since spawn.
 * Returns the full record (never throws on a compiler error; exitCode carries it).
 */
export function runTsc(dir, profileId = "default", { onEvent, compilerPath = TSC } = {}) {
  const prof = DEV_PROFILES[profileId];
  if (!prof) throw Error("unknown profile " + profileId);
  const args = [compilerPath, "-p", "tsconfig.json", "--extendedDiagnostics", "--pretty", "false"];
  const [cmd, ...pre] = prof.command.length ? [...prof.command, process.execPath] : [process.execPath];
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const rel = () => (performance.now() - t0) / 1000;
    let log = "",
      firstOutput = null;
    const child = spawn(cmd, [...pre, ...args], { cwd: dir, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_OPTIONS: "" } });
    onEvent?.({ type: "start", t: 0 });
    const onData = (b) => {
      if (firstOutput === null) {
        firstOutput = rel();
        onEvent?.({ type: "output", t: firstOutput });
      }
      log += b.toString("utf8");
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", reject);
    child.on("close", (code) => {
      const wall = rel();
      onEvent?.({ type: "exit", t: wall, code });
      const diag = parseDiagnostics(log);
      resolve({
        exitCode: code,
        wallSeconds: wall,
        firstOutputSeconds: firstOutput,
        diagnostics: diag,
        phases: phasesFrom(diag, wall, firstOutput),
        output: hashOutput(dir),
        command: `${prof.command.length ? prof.command.join(" ") + " " : ""}node node_modules/typescript/bin/tsc -p tsconfig.json --extendedDiagnostics --pretty false`,
        log,
      });
    });
  });
}

/** One complete job: prepare → timed tsc → cleanup. */
export async function runDevJob(scenarioId, profileId = "default", opts = {}) {
  const dir = await prepare(scenarioId);
  try {
    return { scenario: scenarioId, profile: profileId, ...(await runTsc(dir, profileId, opts)) };
  } finally {
    cleanup(dir);
  }
}

/** Device identity (macOS). Null fields when unavailable. */
export function deviceIdentity() {
  const s = (c, a) => {
    try {
      return execFileSync(c, a, { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  };
  return {
    identity: `${s("sysctl", ["-n", "hw.model"])} · ${s("sysctl", ["-n", "machdep.cpu.brand_string"])} · ${s("sw_vers", ["-productName"])} ${s("sw_vers", ["-productVersion"])} · Node ${process.version}`,
    performanceCores: Number(s("sysctl", ["-n", "hw.perflevel0.physicalcpu"])) || null,
    efficiencyCores: Number(s("sysctl", ["-n", "hw.perflevel1.physicalcpu"])) || null,
    memoryBytes: os.totalmem(),
    platform: `${os.platform()} ${os.release()} ${os.arch()}`,
  };
}

/**
 * Background compute load for live runs (same worker and kernel as the render job / DEV-1 recorder).
 * Returns { start(), stop() }. n = 0 → no-op.
 */
export async function startBackgroundLoad(n) {
  if (!n) return { stop: async () => [] };
  const { Worker } = await import("node:worker_threads");
  const ctl = new SharedArrayBuffer(16);
  const c = new Int32Array(ctl);
  const ws = Array.from({ length: n }, () => {
    const w = new Worker(new URL("../lab/measure/worker.mjs", import.meta.url), { workerData: { role: "background", control: ctl, kind: "compute", iterations: 330_000_000 } });
    return { w, ready: new Promise((r) => w.on("message", (m) => m.type === "ready" && r())), done: new Promise((r) => w.on("message", (m) => m.type === "done" && r(m))) };
  });
  await Promise.all(ws.map((x) => x.ready));
  Atomics.store(c, 0, 1);
  Atomics.notify(c, 0);
  await new Promise((r) => setTimeout(r, 150));
  return {
    async stop() {
      Atomics.store(c, 1, 1);
      const r = await Promise.all(ws.map((x) => x.done));
      await Promise.all(ws.map((x) => x.w.terminate()));
      return r.map((x) => x.rounds);
    },
  };
}
