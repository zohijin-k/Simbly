// Hardware / runtime metadata collector with platform adapters.
//  win32  -> windows/collect-metadata.ps1 (CIM/WMI, registry, powercfg, GetLogicalProcessorInformationEx)
//  darwin -> sysctl / sw_vers / pmset (same sources as the original Mac harness)
//  other  -> Node standard library only
// Every field is { value, source, status }. status: Measured | Derived | UserReported | Unknown.
// Never collected: serial numbers, host name, user/account name, domain, absolute paths,
// process lists, network identifiers.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";
import { KIT_VERSION, sha256File, sanitize, cpuSnapshot, busyFraction, sleep, availableMemory } from "./common.mjs";
import { WINDOWS_POWERSHELL } from "./telemetry.mjs";

const F = (value, source, extra = {}) => ({
  value: value === undefined || value === "" || (typeof value === "number" && !Number.isFinite(value)) ? null : value,
  source,
  status: value === undefined || value === null || value === "" ? "Unknown" : (extra.status ?? "Measured"),
  ...(extra.note ? { note: extra.note } : {}),
});
const U = (source, note) => ({ value: null, source, status: "Unknown", ...(note ? { note } : {}) });

const SMBIOS_MEMORY_TYPE = { 20: "DDR", 21: "DDR2", 24: "DDR3", 26: "DDR4", 27: "LPDDR", 28: "LPDDR2", 29: "LPDDR3", 30: "LPDDR4", 34: "DDR5", 35: "LPDDR5" };
const WIN_ARCH = { 0: "x86", 5: "ARM", 9: "x64", 12: "ARM64" };
const OVERLAY = {
  "00000000-0000-0000-0000-000000000000": "Balanced (default overlay)",
  "961cc777-2547-4f9d-8174-7d86181b8a7a": "Best power efficiency / Better battery",
  "ded574b5-45a0-4f42-8737-46345c09c238": "Best performance",
  "3af9b8d9-7c97-431d-ad78-34a8bfea439f": "Better performance (Windows 10)",
};
const SCHEME = {
  "381b4222-f694-41f0-9685-ff5bb260df2e": "Balanced",
  "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c": "High performance",
  "a1841308-3541-4fab-bc81-f71556f20b4a": "Power saver",
  "e9a42b02-d5df-448d-aa00-03f14749eb61": "Ultimate performance",
};

function sh(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", timeout: opts.timeout ?? 15000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** Smallest positive step of performance.now() (ms) - timer resolution self-test. */
export function timerResolutionMs() {
  let min = Infinity;
  for (let i = 0; i < 2000; i++) {
    const a = performance.now();
    let b = performance.now();
    while (b === a) b = performance.now();
    min = Math.min(min, b - a);
  }
  return min;
}

/** Map EfficiencyClass groups (Windows) or perflevels (macOS) to P/E counts. */
export function topologyFromClasses(cores) {
  const classes = [...new Set(cores.map((c) => c.efficiencyClass))].sort((a, b) => b - a);
  const by = classes.map((k) => {
    const cs = cores.filter((c) => c.efficiencyClass === k);
    return { efficiencyClass: k, cores: cs.length, logicalProcessors: cs.reduce((a, c) => a + c.logical, 0), smtCores: cs.filter((c) => c.smt).length };
  });
  const P = by[0];
  const rest = by.slice(1);
  return {
    performanceCores: P.cores,
    efficiencyCores: rest.reduce((a, c) => a + c.cores, 0),
    performanceLogical: P.logicalProcessors,
    efficiencyLogical: rest.reduce((a, c) => a + c.logicalProcessors, 0),
    physicalCores: cores.length,
    logicalProcessors: cores.reduce((a, c) => a + c.logical, 0),
    smtPerformanceCores: P.smtCores,
    smtEfficiencyCores: rest.reduce((a, c) => a + c.smtCores, 0),
    classes: by,
    hybrid: by.length > 1,
    multiClass: by.length > 2,
  };
}

function windowsRaw(kitRoot, outDir) {
  const script = join(kitRoot, "windows", "collect-metadata.ps1");
  const tmp = join(outDir, "_windows-raw.json");
  const r = sh(WINDOWS_POWERSHELL, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-OutFile", tmp], { timeout: 120000 });
  if (!existsSync(tmp)) return { raw: null, error: "collect-metadata.ps1 produced no output" + (r === null ? " (PowerShell unavailable or failed)" : "") };
  try {
    const raw = JSON.parse(readFileSync(tmp, "utf8").replace(/^\uFEFF/, ""));
    return { raw };
  } catch (e) {
    return { raw: null, error: "collect-metadata.ps1 output is not JSON: " + sanitize(e.message) };
  } finally {
    rmSync(tmp, { force: true });
  }
}

function windowsFields(raw) {
  const S = "collect-metadata.ps1";
  const p = raw?.processor ?? {};
  const cs = raw?.computerSystem ?? {};
  const o = raw?.os ?? {};
  const pw = raw?.power ?? {};
  const mods = Array.isArray(raw?.memoryModules) ? raw.memoryModules : [];
  const f = {};
  f.cpuModel = F(p.Name?.trim(), `${S}: Win32_Processor.Name`);
  f.cpuArchitecture = F(WIN_ARCH[p.Architecture] ?? (p.Architecture != null ? `code ${p.Architecture}` : null), `${S}: Win32_Processor.Architecture`);
  f.cpuIdentifier = F(p.Caption, `${S}: Win32_Processor.Caption (family/model/stepping)`);
  f.physicalCores = F(p.NumberOfCores, `${S}: Win32_Processor.NumberOfCores`);
  f.logicalProcessors = F(p.NumberOfLogicalProcessors, `${S}: Win32_Processor.NumberOfLogicalProcessors`);
  f.l2CacheKB = F(p.L2CacheSize, `${S}: Win32_Processor.L2CacheSize`);
  f.l3CacheKB = F(p.L3CacheSize, `${S}: Win32_Processor.L3CacheSize`);
  f.reportedMaxClockMHz = F(p.MaxClockSpeed, `${S}: Win32_Processor.MaxClockSpeed`, { note: "Firmware-reported value; on Intel mobile CPUs this is usually the base clock, not the turbo clock." });
  if (raw?.topology?.cores?.length) {
    const t = topologyFromClasses(raw.topology.cores);
    f.topology = F(t, `${S}: GetLogicalProcessorInformationEx(RelationProcessorCore).EfficiencyClass / LTP_PC_SMT`);
    f.smt = F(t.smtPerformanceCores + t.smtEfficiencyCores > 0, `${S}: LTP_PC_SMT flag per core`, { status: "Derived" });
  } else {
    f.topology = U(`${S}: GetLogicalProcessorInformationEx`, raw?.topology?.error ? sanitize(raw.topology.error) : "Not accessible on this system");
    f.smt = U(`${S}: GetLogicalProcessorInformationEx`);
  }
  const cap = mods.reduce((a, m) => a + (Number(m.Capacity) || 0), 0);
  f.memoryCapacityBytes = F(cap || Number(cs.TotalPhysicalMemory) || null, cap ? `${S}: sum Win32_PhysicalMemory.Capacity` : `${S}: Win32_ComputerSystem.TotalPhysicalMemory`);
  f.visibleMemoryBytes = F(o.TotalVisibleMemorySizeKB ? o.TotalVisibleMemorySizeKB * 1024 : null, `${S}: Win32_OperatingSystem.TotalVisibleMemorySize`);
  f.availableMemoryBytes = F(o.FreePhysicalMemoryKB ? o.FreePhysicalMemoryKB * 1024 : null, `${S}: Win32_OperatingSystem.FreePhysicalMemory`);
  f.memoryModules = F(
    mods.length
      ? mods.map((m) => ({
          capacityBytes: Number(m.Capacity) || null,
          speedMTs: m.Speed ?? null,
          configuredSpeedMTs: m.ConfiguredClockSpeed ?? null,
          type: SMBIOS_MEMORY_TYPE[m.SMBIOSMemoryType] ?? (m.SMBIOSMemoryType ? `SMBIOS ${m.SMBIOSMemoryType}` : null),
          manufacturer: m.Manufacturer ?? null,
          partNumber: m.PartNumber?.trim() || null,
          dataWidth: m.DataWidth ?? null,
          locator: m.DeviceLocator ?? null,
        }))
      : null,
    `${S}: Win32_PhysicalMemory (serial numbers excluded)`,
  );
  f.osName = F(o.Caption, `${S}: Win32_OperatingSystem.Caption`);
  f.osVersion = F([o.Version, o.DisplayVersion].filter(Boolean).join(" ") || null, `${S}: Win32_OperatingSystem.Version + registry DisplayVersion`);
  f.osBuild = F(o.BuildNumber ? `${o.BuildNumber}${o.UBR != null ? "." + o.UBR : ""}` : null, `${S}: BuildNumber + registry UBR`);
  f.osEdition = F(o.EditionID, `${S}: registry EditionID`);
  f.deviceManufacturer = F(cs.Manufacturer, `${S}: Win32_ComputerSystem.Manufacturer`);
  f.deviceModel = F([cs.Model, cs.SystemFamily].filter(Boolean).join(" / ") || null, `${S}: Win32_ComputerSystem.Model / SystemFamily`);
  f.powershellLanguageMode = F(raw?.languageMode ?? null, `${S}: $ExecutionContext.SessionState.LanguageMode`, { note: "ConstrainedLanguage (WDAC / Smart App Control) disables Add-Type: topology and keep-awake become unavailable." });
  f.hypervisorPresent = F(cs.HypervisorPresent, `${S}: Win32_ComputerSystem.HypervisorPresent`);
  f.virtualizationBasedSecurity = F(raw?.deviceGuard ?? null, `${S}: Win32_DeviceGuard`);
  f.gpu = F(Array.isArray(raw?.gpu) && raw.gpu.length ? raw.gpu : null, `${S}: Win32_VideoController (not used by the workloads)`);
  f.powerSource = F(pw.powerLineStatus === "Online" ? "AC" : pw.powerLineStatus === "Offline" ? "Battery" : null, `${S}: SystemInformation.PowerStatus.PowerLineStatus`);
  f.batteryPercent = F(pw.batteryLifePercent != null && pw.batteryLifePercent <= 1 ? Math.round(pw.batteryLifePercent * 100) : null, `${S}: SystemInformation.PowerStatus.BatteryLifePercent`);
  const g = pw.activeSchemeGuid?.toLowerCase();
  // Only built-in plan names are recorded; a custom plan name is user-typed free text and is never stored.
  f.powerPlan = F(g ? { guid: g, name: SCHEME[g] ?? "Custom or OEM plan" } : null, `${S}: powercfg /getactivescheme`);
  const ov = (k) => (k ? { guid: k.toLowerCase(), name: OVERLAY[k.toLowerCase()] ?? "Unrecognised overlay (OEM or custom)" } : null);
  f.powerMode = F(pw.overlayAc || pw.overlayDc ? { ac: ov(pw.overlayAc), dc: ov(pw.overlayDc) } : null, `${S}: registry PowerSchemes ActiveOverlayAc/DcPowerScheme`, {
    note: "Windows power mode slider. OEM utilities (e.g. Samsung Settings performance mode) are not readable and must be reported by the user.",
  });
  return f;
}

function darwinFields() {
  const S = "sysctl/sw_vers/pmset";
  const n = (k) => {
    const v = sh("sysctl", ["-n", k]);
    return v == null || v === "" ? null : Number(v);
  };
  const f = {};
  f.cpuModel = F(sh("sysctl", ["-n", "machdep.cpu.brand_string"]), `${S}: machdep.cpu.brand_string`);
  f.cpuArchitecture = F(os.arch() === "arm64" ? "ARM64" : os.arch(), "node: os.arch()");
  f.cpuIdentifier = F(sh("sysctl", ["-n", "hw.model"]), `${S}: hw.model`);
  f.physicalCores = F(n("hw.physicalcpu"), `${S}: hw.physicalcpu`);
  f.logicalProcessors = F(n("hw.logicalcpu"), `${S}: hw.logicalcpu`);
  const P = n("hw.perflevel0.physicalcpu"),
    E = n("hw.perflevel1.physicalcpu");
  if (P) {
    const cores = [
      ...Array.from({ length: P }, () => ({ efficiencyClass: 1, smt: false, logical: (n("hw.perflevel0.logicalcpu") ?? P) / P })),
      ...Array.from({ length: E ?? 0 }, () => ({ efficiencyClass: 0, smt: false, logical: (n("hw.perflevel1.logicalcpu") ?? E) / E })),
    ];
    f.topology = F(topologyFromClasses(cores), `${S}: hw.perflevel0/1.physicalcpu, logicalcpu`);
    f.smt = F(false, `${S}: perflevel logical == physical`, { status: "Derived" });
  } else {
    f.topology = U(`${S}: hw.perflevel*`);
    f.smt = U(`${S}`);
  }
  f.l2CacheKB = F(n("hw.perflevel0.l2cachesize") ? n("hw.perflevel0.l2cachesize") / 1024 : null, `${S}: hw.perflevel0.l2cachesize`);
  f.l3CacheKB = U(`${S}`, "Apple silicon exposes no L3; SLC size is not reported by sysctl");
  f.memoryCapacityBytes = F(os.totalmem(), "node: os.totalmem()");
  f.availableMemoryBytes = F(availableMemory(), "vm_stat: free+inactive+speculative+purgeable pages");
  f.memoryModules = U(`${S}`, "Unified memory; module data not exposed");
  f.osName = F(sh("sw_vers", ["-productName"]), `${S}: sw_vers`);
  f.osVersion = F(sh("sw_vers", ["-productVersion"]), `${S}: sw_vers`);
  f.osBuild = F(sh("sw_vers", ["-buildVersion"]), `${S}: sw_vers`);
  f.deviceManufacturer = F("Apple", `${S}: implied by hw.model`, { status: "Derived" });
  f.deviceModel = F(sh("sysctl", ["-n", "hw.model"]), `${S}: hw.model`);
  const batt = sh("pmset", ["-g", "batt"]);
  f.powerSource = F(batt?.includes("AC Power") ? "AC" : batt?.includes("Battery Power") ? "Battery" : null, `${S}: pmset -g batt`);
  const pct = batt?.match(/(\d+)%/);
  f.batteryPercent = F(pct ? Number(pct[1]) : null, `${S}: pmset -g batt`);
  const lowPower = sh("pmset", ["-g"])?.match(/lowpowermode\s+(\d)/);
  f.powerPlan = F(lowPower ? { lowPowerMode: lowPower[1] === "1" } : null, `${S}: pmset -g lowpowermode`);
  f.powerMode = U(`${S}`);
  return f;
}

function genericFields() {
  const f = {};
  const c = os.cpus();
  f.cpuModel = F(c[0]?.model?.trim(), "node: os.cpus()[0].model");
  f.cpuArchitecture = F(os.arch(), "node: os.arch()");
  f.logicalProcessors = F(c.length, "node: os.cpus().length");
  f.topology = U("none", "No topology adapter for this platform");
  f.memoryCapacityBytes = F(os.totalmem(), "node: os.totalmem()");
  f.availableMemoryBytes = F(os.freemem(), "node: os.freemem()");
  f.osName = F(os.type(), "node: os.type()");
  f.osVersion = F(os.release(), "node: os.release()");
  return f;
}

/**
 * @param {{kitRoot: string, outDir: string, telemetrySample?: object|null}} o
 */
export async function collectMetadata({ kitRoot, outDir, telemetrySample = null }) {
  const errors = [];
  let raw = null,
    fields;
  if (process.platform === "win32") {
    const r = windowsRaw(kitRoot, outDir);
    raw = r.raw;
    if (raw?.errors) raw.errors = raw.errors.map((e) => ({ section: e.section, message: sanitize(e.message) }));
    if (raw?.topology?.error) raw.topology.error = sanitize(raw.topology.error);
    if (raw?.power) delete raw.power.activeSchemeName;
    if (r.error) errors.push(r.error);
    if (raw?.errors?.length) errors.push(...raw.errors.map((e) => `${e.section}: ${e.message}`));
    fields = { ...genericFields(), ...windowsFields(raw) };
  } else if (process.platform === "darwin") fields = { ...genericFields(), ...darwinFields() };
  else fields = genericFields();

  // Cross-platform fields from the Node runtime itself.
  fields.runtime = F(process.version, "node: process.version");
  fields.runtimeArch = F(process.arch, "node: process.arch");
  fields.jitCompiler = F(`V8 ${process.versions.v8}`, "node: process.versions.v8", {
    note: "Workloads are JavaScript compiled by the V8 JIT bundled with Node. No ahead-of-time compiler is used.",
  });
  fields.compiler = F(null, "n/a", { note: "No native compiler is used by the kit; see jitCompiler." });
  fields.nodeLogicalProcessors = F(os.availableParallelism?.() ?? os.cpus().length, "node: os.availableParallelism()");
  fields.timerResolutionMs = F(timerResolutionMs(), "node: min positive performance.now() step");
  const a = cpuSnapshot();
  await sleep(3000);
  fields.backgroundCpuBusy = F(busyFraction(a, cpuSnapshot()), "node: os.cpus() idle/total delta over 3 s before measurement", {
    note: "Aggregate only; no process names are recorded.",
  });
  const ts = telemetrySample;
  fields.cpuFrequency = ts?.cpu?.percentOfMaximumFrequency != null || ts?.cpu?.processorFrequencyMHz != null
    ? F({ percentOfMaximumFrequency: ts.cpu.percentOfMaximumFrequency ?? null, processorFrequencyMHz: ts.cpu.processorFrequencyMHz ?? null }, "telemetry: Win32_PerfRawData_Counters_ProcessorInformation(_Total)", { note: "Instantaneous idle sample. Load-time values are in the per-session telemetry." })
    : U("telemetry", "No frequency counter accessible on this platform");
  fields.temperature = ts?.temperatureC != null
    ? F({ maxZoneC: ts.temperatureC, zones: ts.zones ?? null }, "telemetry: ACPI thermal zones", { note: "ACPI thermal zone, not CPU junction temperature." })
    : U("telemetry", "No temperature sensor accessible without elevation");
  const files = ["kernels.mjs", "worker.mjs", "harness-lib.mjs"];
  fields.workloadVersion = F(
    Object.fromEntries(files.map((x) => [x, sha256File(join(kitRoot, "node", x))])),
    "sha256 of the workload sources in this kit",
    { status: "Derived" },
  );
  if (!fields.physicalCores && fields.topology?.value) fields.physicalCores = F(fields.topology.value.physicalCores, "derived from topology", { status: "Derived" });

  return {
    schema: "simbly-xplat-hardware-metadata-1",
    kitVersion: KIT_VERSION,
    collectedAt: new Date().toISOString(),
    platform: process.platform,
    fields,
    collectionErrors: errors,
    privacy: {
      excluded: ["serial numbers", "host/computer name", "user and account names", "domain", "absolute file paths", "process names", "network identifiers", "Windows product id / registered owner"],
    },
    raw: raw ? { windows: raw } : null,
  };
}
