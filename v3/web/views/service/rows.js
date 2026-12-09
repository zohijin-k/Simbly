// Engine results → capacity-bar rows and CPU lane specs (shared by Starter, Studio, Compare).
import {
  memoryComparison,
  storageUsage,
  capacityLabel,
  runCpuLane,
} from "../../../engine/experience.mjs";
import { gb, mult } from "./common.js";

export function memoryRows(
  ctx,
  ws,
  capacities = ctx.svc.memory.capacities,
  highlight = null,
) {
  const cmp = memoryComparison(ctx.svc, ws, capacities);
  const segments = cmp.items.map((x) => ({
    id: x.id,
    label: x.label,
    value: x.gb,
    kind: x.kind,
  }));
  return {
    cmp,
    segments,
    rows: cmp.rows.map((r) => ({
      key: `m${r.capacityGb}`,
      label: `${r.capacityGb}GB`,
      capacity: r.capacityGb,
      segments,
      statusKind: r.fits ? "ok" : "over",
      status: r.fits
        ? `${gb(r.remainingGb.value)} 여유`
        : `${gb(r.overGb.value)} 부족`,
      detail: r.fits
        ? null
        : "용량을 넘으면 운영체제가 메모리 압축·스왑을 씁니다. 얼마나 느려지는지는 검증하지 않아 보여주지 않습니다.",
      highlight: highlight === r.capacityGb,
    })),
  };
}

export function storageRows(ctx, lib, capacities, highlight = null) {
  const files = ctx.svc.storage.files;
  return capacities.map((cap) => {
    const u = storageUsage(ctx.svc, lib, cap);
    const segments = [
      {
        id: "system",
        label: "시스템 예약 (예시)",
        value: u.units.systemReserveGb,
        kind: "system",
      },
      ...files.map((f) => ({
        id: f.id,
        label: f.label,
        value: u.byId[f.id] ?? 0,
        kind: "item",
      })),
    ];
    const refusedCount = u.refused.length;
    return {
      key: `s${cap}`,
      label: capacityLabel(cap),
      capacity: cap,
      segments,
      usage: u,
      statusKind: refusedCount ? "full" : "ok",
      status: refusedCount
        ? `가득 참 · 들어가지 않은 파일 ${refusedCount}개`
        : `남은 ${gb(u.freeGb.value)}`,
      detail: `표기 ${u.units.label} = ${(u.units.bytes / 1e9).toLocaleString("en-US")} × 10⁹ 바이트 · 2진 단위로 세면 ${u.units.binaryGib.toLocaleString("en-US")}GiB · 시스템 예약(예시) ${u.units.systemReserveGb}GB 제외 후 쓸 수 있는 공간 ${gb(u.units.usableGb)}`,
      highlight: highlight === cap,
    };
  });
}

export function cpuLaneSpecs(ctx, multipliers, complexity) {
  return multipliers.map((m) => {
    const r = runCpuLane(ctx.svc, { multiplier: m, complexity });
    return {
      id: `x${m}`,
      title: m === 1 ? "기준 조건" : `${m}배 처리 조건`,
      subtitle: m === 1 ? "기준 조건" : `기준보다 ${m}배 빠른 예시 조건`,
      completion: r.completion,
      timeline: r.timeline,
    };
  });
}

export const CPU_MODE_TEXT = { model: "가상 조건" };
