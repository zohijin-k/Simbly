// Measurement-queue regression tests (Phase 5 §3). Background: FX-2 incident — the Phase 4 shell queue invoked a
// crashing runner 700 times (research/results/fx2-launch-failures.json). Every test uses a fake runner in a temp folder;
// nothing here measures, launches a browser, or touches research/results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runQueue, checks, acquireLock, waitQuiet, tapClassifier, pidAlive, EXIT, ROOT } from "../../research/measure/queue.mjs";

const QUEUE = join(ROOT, "research/measure/queue.mjs");
const FAKE = `
const fs = require("fs");
const [mode, dir] = process.argv.slice(2);
fs.appendFileSync(dir + "/invocations", "x");
fs.writeFileSync(dir + "/runner.pid", String(process.pid));
if (mode === "ok") { fs.writeFileSync(dir + "/result.json", JSON.stringify({ verdict: "PASS" })); process.exit(0); }
if (mode === "fail-verdict") { fs.writeFileSync(dir + "/result.json", JSON.stringify({ verdict: "FAIL" })); process.exit(0); }
if (mode === "crash") { throw new Error("browserType.launch: Executable doesn't exist"); }
if (mode === "segv") { process.kill(process.pid, "SIGKILL"); }
if (mode === "noresult") { process.exit(0); }
if (mode === "hang") { setInterval(() => {}, 1000); }
if (mode === "hang-ignore-term") { process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); }
`;

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "simbly-queue-"));
  writeFileSync(join(dir, "fake-runner.cjs"), FAKE);
  return dir;
}
const invocations = (dir) => (existsSync(join(dir, "invocations")) ? readFileSync(join(dir, "invocations"), "utf8").length : 0);
const incidents = (dir) =>
  existsSync(join(dir, "incidents.jsonl"))
    ? readFileSync(join(dir, "incidents.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
const resultClassifier = (dir) => (out) =>
  out.code === 0 && existsSync(join(dir, "result.json"))
    ? { recorded: true, detail: JSON.parse(readFileSync(join(dir, "result.json"), "utf8")).verdict }
    : { recorded: false, detail: out.signal ? `killed by ${out.signal}` : out.code !== 0 ? `exit ${out.code}` : "result file not produced" };

function step(dir, mode, extra = {}) {
  return {
    id: `fake-${mode}`,
    judged: () => false,
    preflight: [],
    cmd: [process.execPath, join(dir, "fake-runner.cjs"), mode, dir],
    cwd: dir,
    maxRuntimeMs: 10_000,
    classify: resultClassifier(dir),
    ...extra,
  };
}
function opts(dir, steps, extra = {}) {
  return {
    steps,
    lockPath: join(dir, ".queue.lock"),
    measuringPath: join(dir, ".measuring"),
    logPath: join(dir, "queue.log"),
    incidentPath: join(dir, "incidents.jsonl"),
    externalCpu: () => 0,
    quietLimit: 100,
    quietChecks: 3,
    quietGapMs: 1,
    maxSamplesPerPass: 10,
    maxQuietPasses: 2,
    deadline: Date.now() + 60_000,
    handleSignals: false,
    killGraceMs: 300,
    ...extra,
  };
}

test("1 browser executable missing → preflight stop, runner never started, incident recorded", async () => {
  const dir = sandbox();
  const s = step(dir, "ok", { preflight: [{ name: "browser", fn: checks.browserExecutable(() => join(dir, "no-such-chromium")) }] });
  const r = await runQueue(opts(dir, [s]));
  assert.equal(r.exit, EXIT.preflight);
  assert.equal(invocations(dir), 0);
  const inc = incidents(dir);
  assert.equal(inc.length, 1);
  assert.equal(inc[0].kind, "preflight-failed");
  assert.equal(inc[0].runnerStarted, false);
  assert.match(inc[0].cause, /browser executable missing/);
  assert.ok(!existsSync(join(dir, ".queue.lock")), "lock released");
  // a resolver that throws is also a preflight failure, not a crash
  assert.equal(checks.browserExecutable(() => { throw new Error("no playwright"); })().ok, false);
});

test("2 dependency missing → preflight stop, runner never started", async () => {
  const dir = sandbox();
  const s = step(dir, "ok", { preflight: [{ name: "deps", fn: checks.dependencies(["simbly-definitely-not-installed-pkg"]) }] });
  const r = await runQueue(opts(dir, [s]));
  assert.equal(r.exit, EXIT.preflight);
  assert.equal(invocations(dir), 0);
  assert.match(incidents(dir)[0].cause, /missing dependencies: simbly-definitely-not-installed-pkg/);
  assert.equal(checks.dependencies(["node:fs"])().ok, true);
});

test("3 runner abnormal exit (throw / SIGKILL) → stop after ONE invocation, no retry, later steps not run", async () => {
  for (const mode of ["crash", "segv"]) {
    const dir = sandbox();
    const later = step(dir, "ok", { id: "later" });
    const r = await runQueue(opts(dir, [step(dir, mode), later]));
    assert.equal(r.exit, EXIT.defect, mode);
    assert.equal(invocations(dir), 1, `${mode}: exactly one invocation`);
    assert.equal(r.results.length, 1, "later step never reached");
    const inc = incidents(dir);
    assert.equal(inc[0].kind, "runner-defect");
    assert.equal(inc[0].invocations, 1);
    assert.ok(mode === "segv" ? inc[0].signal === "SIGKILL" : inc[0].exitCode !== 0);
  }
});

test("4 runner exits 0 without writing its result file → runner defect, stop", async () => {
  const dir = sandbox();
  const r = await runQueue(opts(dir, [step(dir, "noresult")]));
  assert.equal(r.exit, EXIT.defect);
  assert.equal(invocations(dir), 1);
  assert.match(incidents(dir)[0].cause, /result file not produced/);
});

test("5 duplicate queue → second refuses while the first holds the lock; stale lock is recorded then replaced", async () => {
  const dir = sandbox();
  writeFileSync(join(dir, ".queue.lock"), JSON.stringify({ pid: process.pid, startedAt: "x" }));
  const r = await runQueue(opts(dir, [step(dir, "ok")]));
  assert.equal(r.exit, EXIT.refused);
  assert.equal(r.reason, "duplicate");
  assert.equal(invocations(dir), 0);
  assert.ok(existsSync(join(dir, ".queue.lock")), "the other queue's lock is left alone");

  const dead = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" });
  const deadPid = Number(dead.stdout);
  assert.equal(pidAlive(deadPid), false);
  writeFileSync(join(dir, ".queue.lock"), JSON.stringify({ pid: deadPid }));
  const r2 = await runQueue(opts(dir, [step(dir, "ok")]));
  assert.equal(r2.exit, EXIT.ok);
  assert.equal(incidents(dir)[0].kind, "stale-lock");
  assert.equal(invocations(dir), 1);
  // acquireLock itself
  const l = acquireLock(join(dir, "x.lock"));
  assert.equal(l.ok, true);
  assert.equal(acquireLock(join(dir, "x.lock")).ok, false);
});

test("6 already-judged step is skipped and never re-run; a recorded FAIL is not re-run to get a PASS", async () => {
  const dir = sandbox();
  const judgedStep = step(dir, "ok", { judged: () => true });
  const r = await runQueue(opts(dir, [judgedStep]));
  assert.equal(r.exit, EXIT.ok);
  assert.equal(r.results[0].status, "skipped-judged");
  assert.equal(invocations(dir), 0);

  const dir2 = sandbox();
  const failing = step(dir2, "fail-verdict", { judged: () => existsSync(join(dir2, "result.json")) });
  const a = await runQueue(opts(dir2, [failing]));
  assert.equal(a.results[0].status, "recorded");
  assert.equal(a.results[0].detail, "FAIL");
  const b = await runQueue(opts(dir2, [failing]));
  assert.equal(b.results[0].status, "skipped-judged");
  assert.equal(invocations(dir2), 1, "FAIL verdict was not retried");
});

test("7 max runtime → SIGTERM (then SIGKILL if ignored), timeout incident, no retry", async () => {
  for (const mode of ["hang", "hang-ignore-term"]) {
    const dir = sandbox();
    const t0 = Date.now();
    const r = await runQueue(opts(dir, [step(dir, mode, { maxRuntimeMs: 400 })]));
    assert.equal(r.exit, EXIT.defect, mode);
    assert.ok(Date.now() - t0 < 5000);
    assert.equal(invocations(dir), 1);
    assert.equal(incidents(dir)[0].kind, "timeout");
    const pid = Number(readFileSync(join(dir, "runner.pid"), "utf8"));
    assert.equal(pidAlive(pid), false, `${mode}: runner process is gone`);
  }
});

test("8 user interrupt → runner terminated, locks removed, interrupted incident, exit 130", async () => {
  const dir = sandbox();
  const driver = join(dir, "driver.mjs");
  writeFileSync(
    driver,
    `import { runQueue } from ${JSON.stringify(QUEUE)};
const dir = ${JSON.stringify(dir)};
const r = await runQueue({
  steps: [{ id: "fake-hang", judged: () => false, preflight: [], cmd: [process.execPath, dir + "/fake-runner.cjs", "hang", dir], cwd: dir,
            maxRuntimeMs: 60000, classify: () => ({ recorded: false, detail: "n/a" }) }],
  lockPath: dir + "/.queue.lock", measuringPath: dir + "/.measuring", logPath: dir + "/queue.log", incidentPath: dir + "/incidents.jsonl",
  externalCpu: () => 0, quietLimit: 100, quietChecks: 1, quietGapMs: 1, deadline: Date.now() + 60000,
});
process.exit(r.exit);`,
  );
  const p = spawn(process.execPath, [driver], { stdio: "ignore" });
  const t0 = Date.now();
  while (!existsSync(join(dir, "runner.pid")) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 50));
  assert.ok(existsSync(join(dir, ".measuring")), ".measuring exists while the runner runs");
  p.kill("SIGINT");
  const code = await new Promise((r) => p.on("exit", (c) => r(c)));
  assert.equal(code, EXIT.interrupted);
  assert.equal(invocations(dir), 1);
  assert.ok(!existsSync(join(dir, ".queue.lock")));
  assert.ok(!existsSync(join(dir, ".measuring")));
  assert.equal(incidents(dir)[0].kind, "interrupted");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(pidAlive(Number(readFileSync(join(dir, "runner.pid"), "utf8"))), false);
});

test("retry is limited to the pre-declared environment check (bounded, deadline-aware)", async () => {
  let n = 0;
  const loud = await waitQuiet({ externalCpu: () => (n++, 500), quietLimit: 100, quietChecks: 3, quietGapMs: 1, maxSamplesPerPass: 5, maxQuietPasses: 2, deadline: Date.now() + 60_000 });
  assert.equal(loud.ok, false);
  assert.equal(n, 10, "exactly passes × samples, then gives up");
  const seq = [500, 50, 50, 500, 50, 50, 50];
  const q = await waitQuiet({ externalCpu: () => seq.shift(), quietLimit: 100, quietChecks: 3, quietGapMs: 1, maxSamplesPerPass: 10, deadline: Date.now() + 60_000 });
  assert.equal(q.ok, true, "needs 3 CONSECUTIVE quiet samples");
  assert.equal(seq.length, 0);
  const late = await waitQuiet({ externalCpu: () => 0, quietLimit: 100, quietChecks: 3, quietGapMs: 1, deadline: Date.now() - 1 });
  assert.deepEqual(late, { ok: false, reason: "deadline" });

  // a loud environment never invokes the runner
  const dir = sandbox();
  const r = await runQueue(opts(dir, [step(dir, "ok", { needsQuiet: true })], { externalCpu: () => 700 }));
  assert.equal(r.results[0].status, "not-started");
  assert.equal(invocations(dir), 0);
});

test("TAP classifier: a failing test run is a recorded result; a missing summary or a signal is a defect", () => {
  const dir = sandbox();
  const p = join(dir, "t.log");
  writeFileSync(p, "# tests 3\n# pass 2\n# fail 1\n");
  assert.equal(tapClassifier(p)({ code: 1 }).recorded, true);
  writeFileSync(p, "ℹ tests 3\nℹ pass 3\nℹ fail 0\n");
  assert.equal(tapClassifier(p)({ code: 0 }).recorded, true, "spec reporter summary also accepted");
  assert.equal(tapClassifier(p)({ code: null, signal: "SIGKILL" }).recorded, false);
  writeFileSync(p, "TypeError: boom\n");
  assert.equal(tapClassifier(p)({ code: 1 }).recorded, false);
});

test("retired phase4-queue.sh refuses to start (no log written, no runner)", () => {
  const log = join(ROOT, "research/results/phase4-queue.log");
  const before = readFileSync(log, "utf8");
  const r = spawnSync("sh", [join(ROOT, "research/measure/phase4-queue.sh"), "5", "3", String(Math.floor(Date.now() / 1000) + 60)], { encoding: "utf8" });
  assert.equal(r.status, 5);
  assert.match(r.stderr, /queue\.mjs/);
  assert.equal(readFileSync(log, "utf8"), before);
});

test("registered environment re-attempt: only a NON-CONFORMING (environment) attempt is followed by the next one, bounded", async () => {
  const dir = sandbox();
  // fake recorder: attempts 1–2 non-conforming (environment), 3 conforming with a PROGRAM failure → must stop at 3
  writeFileSync(join(dir, "rec.cjs"), `const fs=require("fs");const d=process.argv[2];const n=(fs.existsSync(d+"/n")?Number(fs.readFileSync(d+"/n","utf8")):0)+1;fs.writeFileSync(d+"/n",String(n));fs.appendFileSync(d+"/invocations","x");fs.writeFileSync(d+"/a"+n+".json",JSON.stringify({conforming:n>=3,programFailures:n>=3?["exit 1"]:[]}));`);
  const last = () => JSON.parse(readFileSync(join(dir, `a${readFileSync(join(dir, "n"), "utf8")}.json`), "utf8"));
  const s = {
    id: "fake-bld",
    judged: () => false,
    preflight: [],
    needsQuiet: true,
    cmd: () => [process.execPath, join(dir, "rec.cjs"), dir],
    maxRuntimeMs: 10_000,
    classify: (out) => (out.code === 0 ? { recorded: true, detail: JSON.stringify(last()) } : { recorded: false, detail: "exit" }),
    again: () => last().conforming === false,
    maxInvocations: 5,
  };
  const r = await runQueue(opts(dir, [s]));
  assert.equal(r.exit, EXIT.ok);
  assert.equal(invocations(dir), 3, "stopped at the first conforming attempt even though it recorded a program failure");
  assert.deepEqual(r.results.map((x) => x.status), ["recorded-nonconforming", "recorded-nonconforming", "recorded"]);
  // bounded
  const dir2 = sandbox();
  writeFileSync(join(dir2, "rec.cjs"), `require("fs").appendFileSync(process.argv[2]+"/invocations","x")`);
  const r2 = await runQueue(opts(dir2, [{ ...s, cmd: () => [process.execPath, join(dir2, "rec.cjs"), dir2], classify: () => ({ recorded: true, detail: "nc" }), again: () => true, maxInvocations: 2 }]));
  assert.equal(invocations(dir2), 2, "never more than maxInvocations");
  assert.equal(r2.results.at(-1).status, "recorded");
});
