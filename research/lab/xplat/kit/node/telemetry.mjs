// Between-run telemetry (power source, battery, ACPI temperature, CPU frequency counters).
// Samples are taken only during the cooldown between runs, never inside a timed run.
//  win32  -> persistent `powershell -File windows/telemetry.ps1` (line protocol over stdin/stdout);
//            that process also holds SetThreadExecutionState so the device does not sleep.
//  darwin -> pmset -g batt (no temperature / frequency without elevation -> Unknown)
//  other  -> Unknown
import { spawn, execFileSync } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { sanitize } from "./common.mjs";

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Normalise a raw Windows sample (strings for 64-bit counters) to a compact record. */
export function normaliseWindowsSample(raw) {
  if (!raw || raw.type !== "sample") return null;
  const zones = (raw.thermal ?? []).map((z) => {
    const hp = num(z.HighPrecisionTemperature),
      t = num(z.Temperature);
    const c = hp && hp > 0 ? hp / 10 - 273.15 : t && t > 0 ? t - 273.15 : null;
    return {
      zone: String(z.Name ?? "").slice(0, 40),
      c: c == null ? null : Math.round(c * 10) / 10,
      percentPassiveLimit: num(z.PercentPassiveLimit),
      throttleReasons: num(z.ThrottleReasons),
    };
  });
  const temps = zones.map((z) => z.c).filter((c) => c != null && c > -50 && c < 150);
  const cpu = raw.cpu ?? {};
  return {
    t: raw.t ?? null,
    powerSource: raw.powerLineStatus === "Online" ? "AC" : raw.powerLineStatus === "Offline" ? "Battery" : "Unknown",
    batteryPercent: num(raw.batteryLifePercent) != null && num(raw.batteryLifePercent) <= 1 ? Math.round(num(raw.batteryLifePercent) * 100) : null,
    temperatureC: temps.length ? Math.max(...temps) : null,
    zones,
    passiveLimited: zones.some((z) => z.percentPassiveLimit != null && z.percentPassiveLimit < 100),
    cpu: {
      processorFrequencyMHz: num(cpu.ProcessorFrequency),
      percentOfMaximumFrequency: num(cpu.PercentofMaximumFrequency),
      // Raw cumulative counters; effective frequency over an interval is derived from two samples.
      perf: cpu.PercentProcessorPerformance ?? null,
      perfBase: cpu.PercentProcessorPerformance_Base ?? null,
      sys100ns: cpu.Timestamp_Sys100NS ?? null,
    },
    sampleMs: num(raw.sampleMs),
    errors: raw.errors?.length ? raw.errors.map((e) => sanitize(e)).slice(0, 5) : undefined,
  };
}

/** Average effective frequency (% of nominal) between two normalised Windows samples. */
export function effectivePerformancePct(a, b) {
  try {
    if (!a?.cpu?.perf || !b?.cpu?.perf || !a.cpu.perfBase || !b.cpu.perfBase) return null;
    const dn = Number(BigInt(b.cpu.perf) - BigInt(a.cpu.perf));
    const dd = Number(BigInt(b.cpu.perfBase) - BigInt(a.cpu.perfBase));
    return dd > 0 ? dn / dd : null;
  } catch {
    return null;
  }
}

/** Full path, so a pwsh shim or another powershell.exe on PATH cannot interfere. */
export const WINDOWS_POWERSHELL = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");

class WindowsTelemetry {
  constructor(kitRoot) {
    this.kind = "windows-powershell";
    this.pending = new Map(); // request id -> resolver; replies are matched by id, late replies are dropped
    this.nextId = 1;
    this.ready = null;
    this.dead = false;
    const die = () => {
      this.dead = true;
      for (const res of this.pending.values()) res(null);
      this.pending.clear();
    };
    this.proc = spawn(
      WINDOWS_POWERSHELL,
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", join(kitRoot, "windows", "telemetry.ps1")],
      { stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
    );
    this.proc.on("exit", die);
    this.proc.on("error", die);
    // EPIPE / ERR_STREAM_DESTROYED arrive asynchronously; without a listener they would crash the runner.
    this.proc.stdin.on("error", die);
    const rl = createInterface({ input: this.proc.stdout });
    this.readyPromise = new Promise((res) => (this._ready = res));
    rl.on("line", (line) => {
      let msg = null;
      try {
        msg = JSON.parse(line.replace(/^\uFEFF/, ""));
      } catch {
        return;
      }
      if (msg.type === "ready") {
        this.ready = msg;
        this._ready(msg);
      } else if (msg.type === "sample") {
        const res = this.pending.get(msg.id);
        if (res) {
          this.pending.delete(msg.id);
          res(msg);
        }
      }
    });
  }
  async start(timeoutMs = 45000) {
    const r = await Promise.race([this.readyPromise, new Promise((res) => setTimeout(() => res(null), timeoutMs))]);
    return r ? { available: true, keepAwake: !!r.keepAwake, languageMode: r.languageMode ?? null, errors: r.errors ?? [] } : { available: false };
  }
  sample(timeoutMs = 5000) {
    if (this.dead || !this.ready || !this.proc.stdin.writable) return Promise.resolve(null);
    const id = this.nextId++;
    const p = new Promise((res) => {
      this.pending.set(id, res);
      setTimeout(() => {
        if (this.pending.delete(id)) res(null);
      }, timeoutMs);
    });
    try {
      this.proc.stdin.write(`sample ${id}\n`);
    } catch {
      this.pending.delete(id);
      return Promise.resolve(null);
    }
    return p.then(normaliseWindowsSample);
  }
  close() {
    try {
      if (!this.dead && this.proc.stdin.writable) {
        this.proc.stdin.write("quit\n");
        this.proc.stdin.end();
      }
    } catch {}
    setTimeout(() => {
      try {
        this.proc.kill();
      } catch {}
    }, 2000).unref();
  }
}

class DarwinTelemetry {
  kind = "darwin-pmset";
  async start() {
    return { available: true, keepAwake: false };
  }
  async sample() {
    const t0 = performance.now();
    let out = null;
    try {
      out = execFileSync("pmset", ["-g", "batt"], { encoding: "utf8", timeout: 5000 });
    } catch {}
    const pct = out?.match(/(\d+)%/);
    return {
      t: new Date().toISOString(),
      powerSource: out?.includes("AC Power") ? "AC" : out?.includes("Battery Power") ? "Battery" : "Unknown",
      batteryPercent: pct ? Number(pct[1]) : null,
      temperatureC: null,
      zones: [],
      passiveLimited: false,
      cpu: {},
      sampleMs: performance.now() - t0,
    };
  }
  close() {}
}

class NullTelemetry {
  kind = "none";
  async start() {
    return { available: false };
  }
  async sample() {
    return null;
  }
  close() {}
}

export function createTelemetry(kitRoot) {
  if (process.platform === "win32") return new WindowsTelemetry(kitRoot);
  if (process.platform === "darwin") return new DarwinTelemetry();
  return new NullTelemetry();
}
