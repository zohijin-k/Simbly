// Map engine runs to lane descriptions shared by Starter previews and Studio.
import { sessionLabel, qualityText } from "../../../web/ui.js";

function packSubtitle(ctx, pack, measured) {
  if (!pack.anchor) return "가상 구성 (예시)";
  const dev = ctx.registry.doc.devices[pack.anchor.device].label;
  const q = measured?.quality ? qualityText(measured.quality) : "";
  const sess = measured ? ` · ${sessionLabel(measured.session)}${q ? " · " + q : ""}` : "";
  return `${dev} 기반 가상 프로파일${sess}`;
}

export function renderLaneSpecs(ctx, run) {
  return run.lanes.map(({ pack, result }) => ({
    id: pack.id,
    title: `${pack.tier} · ${pack.headline}`,
    subtitle: packSubtitle(ctx, pack, result.measured),
    completion: result.completion,
    timeline: result.timeline,
  }));
}

export function devLaneSpecs(ctx, run) {
  return run.lanes.map(({ pack, result }) => ({
    id: pack.id,
    title: `${pack.tier} · ${pack.headline}`,
    subtitle: packSubtitle(ctx, pack, result.measured),
    completion: result.completion,
    timeline: { ...result.timeline, exitCode: 0 },
  }));
}
