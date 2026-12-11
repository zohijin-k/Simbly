import { copyComparison, capacityLabel } from "../../engine/experience.mjs";
import { h, evTag } from "../ui.js";
import { save } from "../store/index.js";
import { createCopyLanes } from "../components/copy-lanes.js";
import { sv, enoughPicker, gb, mbps } from "./common.js";
import { storageCapacities } from "./storage-model.js";
import { table } from "./compare-table.js";
export function storageTab(el, ctx, refresh) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const size = s.copySizes.find((x) => x.id === st.copy) ?? s.copySizes[0];
  const caps = storageCapacities(ctx);
  // Same copy on every capacity: shows that capacity does not change transfer time (only whether it fits).
  const perCap = caps.map((c) => ({
    cap: c,
    cmp: copyComparison(ctx.svc, {
      sizeGb: size.gb,
      capacityGb: c,
      lib: st.lib,
    }),
  }));
  const cur = perCap.find((x) => x.cap === st.capacityGb) ?? perCap[0];
  const stage = h("div", { class: "c-svc-stage" });
  const lanes = createCopyLanes(stage, {
    jobs: cur.cmp.jobs,
    playbackSpeed: s.playbackSpeed,
    compact: true,
  });
  el.append(
    h(
      "p",
      { class: "c-lede" },
      `같은 파일 ${size.label}(${size.gb}GB)을 ${capacityLabel(cur.cap)} 저장 장치에서 복사 · 내 파일 ${st.lib.length}개`,
    ),
    h(
      "div",
      { class: "l-actions" },
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--primary",
          "data-action": "cmp-copy",
          onclick: () => lanes.run(),
        },
        "같은 복사 다시 실행",
      ),
      h(
        "button",
        { type: "button", class: "c-button", onclick: () => lanes.reset() },
        "초기화",
      ),
    ),
    stage,
    table(
      "storage",
      ["저장 용량 \\ 속도", ...s.speedsMBps.map(mbps)],
      perCap.map(({ cap, cmp }) =>
        h(
          "tr",
          { "data-cap": String(cap) },
          h("th", { scope: "row" }, capacityLabel(cap)),
          cmp.rows.map((r) =>
            h(
              "td",
              {
                class: "c-text--mono",
                "data-speed": String(r.speedMBps),
                "data-seconds": r.refused ? "" : r.seconds.toFixed(1),
              },
              r.refused ? "용량 부족" : `${r.seconds.toFixed(1)}초`,
            ),
          ),
        ),
      ),
    ),
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      "같은 열(속도)에서는 용량이 달라도 시간이 같습니다. 용량은 ‘들어가는지’만 바꿉니다. ",
      evTag("Illustrative"),
    ),
    enoughPicker({
      name: "cmp-storage",
      legend: `${size.label}을 옮길 때 어느 속도면 충분한가요?`,
      options: cur.cmp.rows.map((r) => ({
        value: r.speedMBps,
        label: mbps(r.speedMBps),
      })),
      value:
        sv(ctx).choices.storage?.copy?.sizeGb === size.gb
          ? sv(ctx).choices.storage.copy.speedMBps
          : null,
      onPick: (speed) => {
        const prev = sv(ctx).choices.storage ?? {
          capacityGb: st.capacityGb,
          lib: [...st.lib],
        };
        sv(ctx).choices.storage = {
          ...prev,
          copy: {
            sizeGb: size.gb,
            speedMBps: speed,
            compared: [...s.speedsMBps],
          },
        };
        save();
        refresh();
      },
    }),
  );
  return () => lanes.destroy();
}
