// Environment check and dependency report for the v3 workload kit. Read-only: installs nothing, runs no workload.
//
//   node node/env-check.mjs [--json]
//
// Reports: Node runtime vs the registered one, kit integrity, bundled TypeScript / @types/node, optional Blender
// (user-provided portable copy only), free disk space, power source, background CPU, memory — and what (if anything)
// needs installing. Only the portable Node runtime is ever needed; Blender is optional and needs owner approval.
import { existsSync, readFileSync, statfsSync, readdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { KIT_VERSION, sha256File, availableMemory, systemCpuPercent } from "./common.mjs";

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function powerNow() {
  return import("./telemetry.mjs").then(async ({ createTelemetry }) => {
    const t = createTelemetry(HERE);
    try {
      const st = await t.start(20000);
      const s = st.available ? await t.sample(10000) : null;
      return { source: s?.powerSource ?? "Unknown", batteryPercent: s?.batteryPercent ?? null };
    } finally {
      t.close();
    }
  });
}

export async function environmentReport({ kitRoot = HERE, protocol = null, sampleMs = 2000, power = true } = {}) {
  const proto = protocol ?? JSON.parse(readFileSync(join(kitRoot, "protocol", "WK-1.protocol.json"), "utf8"));
  const items = [];
  const add = (id, status, detail, action = null) => items.push({ id, status, detail, ...(action ? { action } : {}) });
  const want = proto.runtime?.node;
  add("node", process.version === want ? "ok" : "mismatch", `Node ${process.version} (registered ${want})`, process.version === want ? null : "setup-runtime.ps1 -Download 로 포터블 Node v26.13.1을 키트 폴더 안에 준비 (설치 아님)");
  const km = join(kitRoot, "KIT_MANIFEST.json");
  if (existsSync(km)) {
    const m = JSON.parse(readFileSync(km, "utf8"));
    const bad = m.files.filter((f) => !existsSync(join(kitRoot, f.path)) || sha256File(join(kitRoot, f.path)) !== f.sha256).length;
    add("kit", bad ? "error" : "ok", bad ? `${bad} kit files differ from KIT_MANIFEST.json` : `${m.kitVersion}, ${m.files.length} files verified`, bad ? "키트 zip을 새로 압축 해제" : null);
  } else add("kit", "info", "development tree (no KIT_MANIFEST.json)");
  const ver = (p) => {
    try {
      return JSON.parse(readFileSync(join(kitRoot, "tools/node_modules", p, "package.json"), "utf8")).version;
    } catch {
      return null;
    }
  };
  const tsw = proto.workloads.find((w) => w.id === "tsc");
  const ts = ver("typescript"),
    tn = ver("@types/node"),
    ut = ver("undici-types");
  add("typescript", ts === tsw?.typescript && tn === tsw?.typesNode && ut ? "ok" : "error", `bundled TypeScript ${ts ?? "missing"}, @types/node ${tn ?? "missing"}, undici-types ${ut ?? "missing"}`, ts ? null : "키트 zip을 새로 압축 해제");
  const { detectBlender } = await import("../blender/adapter.mjs");
  const base = join(kitRoot, "blender-portable");
  const exe = process.platform === "win32" ? "blender.exe" : "blender";
  const extra = [{ path: join(base, exe), source: "kit:blender-portable" }];
  try {
    for (const d of readdirSync(base)) extra.push({ path: join(base, d, exe), source: "kit:blender-portable" });
  } catch {}
  const b = detectBlender({ extra, hash: false });
  add("blender", b.found && b.usable ? "ok" : "optional-missing", b.found ? `Blender ${b.version ?? "?"} found (${b.source})${b.usable ? "" : " but not usable"}` : "Blender not found (optional step will be skipped)", b.found ? null : "선택 사항. 소유자 승인 후에만 공식 포터블 Blender를 blender-portable 폴더에 넣고 -Blender 옵션으로 실행");
  let disk = null;
  try {
    const s = statfsSync(kitRoot);
    disk = s.bavail * s.bsize;
  } catch {}
  add("disk", disk === null ? "unknown" : disk >= 2 * 1024 ** 3 ? "ok" : "low", disk === null ? "free space Unknown" : `${(disk / 1024 ** 3).toFixed(1)} GiB free on the kit drive`, disk !== null && disk < 2 * 1024 ** 3 ? "2 GiB 이상 확보" : null);
  const mem = availableMemory();
  add("memory", mem >= (proto.safety?.minFreeMemoryBytes ?? 0) ? "ok" : "low", `${(os.totalmem() / 1024 ** 3).toFixed(1)} GiB total, ${(mem / 1024 ** 3).toFixed(1)} GiB available`, mem >= (proto.safety?.minFreeMemoryBytes ?? 0) ? null : "다른 프로그램 종료");
  if (power) {
    const p = await powerNow().catch(() => ({ source: "Unknown" }));
    add("power", p.source === "AC" ? "ok" : p.source === "Battery" ? "battery" : "unknown", `power source ${p.source}${p.batteryPercent != null ? `, battery ${p.batteryPercent}%` : ""}`, p.source === "AC" ? null : "AC 어댑터 연결");
  }
  const cpu = await systemCpuPercent(sampleMs);
  const lim = proto.quietRule?.maxSystemCpuPercent ?? 100;
  add("backgroundCpu", cpu === null ? "unknown" : cpu <= lim ? "ok" : "busy", cpu === null ? "Unknown" : `system CPU ${cpu.toFixed(0)}% (limit ${lim}%, 100% = one logical CPU)`, cpu !== null && cpu > lim ? "다른 프로그램 종료" : null);
  const needsInstall = [];
  if (process.version !== want) needsInstall.push({ what: `portable Node ${want}`, required: true, how: "setup-runtime.ps1 -Download (키트 폴더 안, 관리자 권한·시스템 설치 없음)" });
  if (!(b.found && b.usable)) needsInstall.push({ what: "Blender (portable, official build)", required: false, how: "선택 사항 · 소유자 승인 필요 · 키트가 내려받지 않음" });
  return {
    schema: "simbly-v3-wk-environment-1",
    kitVersion: KIT_VERSION,
    checkedAt: new Date().toISOString(),
    platform: `${process.platform} ${os.release()} ${process.arch}`,
    logicalCpus: os.cpus().length,
    items,
    needsInstall,
    readyForMeasurement: items.every((i) => ["ok", "info", "optional-missing"].includes(i.status)),
  };
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const r = await environmentReport();
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(`Simbly v3 workload kit - environment check (${r.kitVersion})`);
    for (const i of r.items) console.log(`  [${i.status.padEnd(16)}] ${i.id.padEnd(14)} ${i.detail}${i.action ? `\n      -> ${i.action}` : ""}`);
    console.log("");
    console.log("Needs installing:");
    if (!r.needsInstall.length) console.log("  nothing");
    for (const n of r.needsInstall) console.log(`  ${n.required ? "REQUIRED" : "optional"}: ${n.what} - ${n.how}`);
    console.log(`\nready for measurement: ${r.readyForMeasurement ? "yes" : "no (see above)"}`);
  }
  setTimeout(() => process.exit(0), 50);
}
