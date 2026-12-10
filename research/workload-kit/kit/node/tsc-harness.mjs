// TypeScript build harness for the v3 workload kit — a portable copy of the job defined by research/measure/dev-harness.mjs.
//
// Same job as DEV-1 on R1: the frozen fixture (SHA256 manifest), the same scenario definitions (DEV_SCENARIOS),
// the same tsconfig (tsconfigFor; only the absolute typeRoots path differs and is stored as a placeholder),
// the same TypeScript 5.9.3 and @types/node 26.0.0 (bundled byte-identical copies under tools/node_modules),
// and the same command line. Only the "default" execution profile exists: macOS taskpolicy (ecore-clamp) has no
// Windows equivalent. tests/workload-kit.test.mjs checks DEV_SCENARIOS and tsconfigFor against dev-harness.mjs.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, appendFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import os from "node:os";

export const KIT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FIXTURE = join(KIT_ROOT, "workloads/dev-tsc/fixture");
export const MANIFEST = join(KIT_ROOT, "workloads/dev-tsc/manifest.json");
const TOOLS = join(KIT_ROOT, "tools/node_modules");
const TSC = join(TOOLS, "typescript/bin/tsc");
const TYPES = join(TOOLS, "@types");
export const TYPE_ROOTS_PLACEHOLDER = "<kit>/tools/node_modules/@types";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

export const KIT_TSC_HARNESS_VERSION = "simbly-wk-tsc-harness-0.1.0";

/** Identical to DEV_SCENARIOS in research/measure/dev-harness.mjs (verified by tests). */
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

export const PACKAGE_JSON = { private: true, type: "module" };
export const COMMAND = "node node_modules/typescript/bin/tsc -p tsconfig.json --extendedDiagnostics --pretty false";

export function tsconfigFor(scenario, typeRoots = TYPES) {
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
      typeRoots: [typeRoots],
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

/** Same manifest scheme as dev-harness buildManifest(); line counts use LF like the Mac (files are LF in the kit). */
export function fixtureSha256() {
  const files = listFiles(FIXTURE).map((f) => ({ path: f, sha256: sha(readFileSync(join(FIXTURE, f))) }));
  return sha(files.map((f) => `${f.path}:${f.sha256}`).join("\n"));
}

export function verifyFixture() {
  const sealed = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const now = fixtureSha256();
  if (now !== sealed.fixtureSha256) throw Error(`fixture changed: ${now} != sealed ${sealed.fixtureSha256}`);
  return sealed;
}

export function toolVersions() {
  const v = (p) => JSON.parse(readFileSync(join(TOOLS, p), "utf8")).version;
  return { node: process.version, typescript: v("typescript/package.json"), typesNode: v("@types/node/package.json") };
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

/** Same parser as dev-harness parseDiagnostics. */
export function parseDiagnostics(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Za-z][A-Za-z /]+?):\s+([\d.]+)(s|K)?\s*$/.exec(line.trim());
    if (m) out[m[1].trim()] = Number(m[2]);
  }
  return out;
}

/** Same phase reconstruction as dev-harness phasesFrom. */
export function phasesFrom(diag, wallSeconds, firstOutputSeconds) {
  const program = diag["Program time"] ?? (diag["I/O Read time"] ?? 0) + (diag["Parse time"] ?? 0) + (diag["ResolveModule time"] ?? 0);
  const bind = diag["Bind time"] ?? 0;
  const check = diag["Check time"] ?? 0;
  const emit = diag["Emit time"] ?? 0;
  const total = diag["Total time"] ?? program + bind + check + emit;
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

export async function prepare(scenarioId, { timeoutMs = 120_000 } = {}) {
  const sc = DEV_SCENARIOS[scenarioId];
  if (!sc) throw Error("unknown scenario " + scenarioId);
  const dir = mkdtempSync(join(os.tmpdir(), "simbly-wk-tsc-"));
  copyFixture(dir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(tsconfigFor(sc), null, 2));
  writeFileSync(join(dir, "package.json"), JSON.stringify(PACKAGE_JSON, null, 2));
  if (sc.incremental) {
    const prime = await runTsc(dir, { timeoutMs });
    if (prime.exitCode !== 0) {
      cleanup(dir);
      throw Error("priming build failed (exit " + prime.exitCode + ")");
    }
    appendFileSync(join(dir, sc.edit.file), sc.edit.append);
  }
  return dir;
}

export function cleanup(dir) {
  if (dir && dir.startsWith(os.tmpdir())) rmSync(dir, { recursive: true, force: true });
}

/** Run tsc once (default profile only). Killed after timeoutMs (exitCode null, timedOut true). */
export function runTsc(dir, { onEvent, timeoutMs = 120_000 } = {}) {
  const args = [TSC, "-p", "tsconfig.json", "--extendedDiagnostics", "--pretty", "false"];
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const rel = () => (performance.now() - t0) / 1000;
    let log = "",
      firstOutput = null,
      timedOut = false;
    const child = spawn(process.execPath, args, { cwd: dir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill();
      } catch {}
    }, timeoutMs);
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
      clearTimeout(timer);
      const wall = rel();
      onEvent?.({ type: "exit", t: wall, code });
      const diag = parseDiagnostics(log.replace(/\r/g, ""));
      resolve({ exitCode: code, timedOut, wallSeconds: wall, firstOutputSeconds: firstOutput, diagnostics: diag, phases: phasesFrom(diag, wall, firstOutput), output: hashOutput(dir), command: COMMAND, log });
    });
  });
}

export async function runDevJob(scenarioId, opts = {}) {
  const dir = await prepare(scenarioId, opts);
  try {
    return { scenario: scenarioId, profile: "default", ...(await runTsc(dir, opts)) };
  } finally {
    cleanup(dir);
  }
}

/** Stored tsconfig per scenario, with the machine-specific typeRoots replaced (as record-dev.mjs does on the Mac). */
export function storedTsconfig(scenarioId) {
  return tsconfigFor(DEV_SCENARIOS[scenarioId], TYPE_ROOTS_PLACEHOLDER);
}
