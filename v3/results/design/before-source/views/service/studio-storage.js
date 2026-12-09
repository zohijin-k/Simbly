// Storage Experience Studio: capacity ("how much fits") and transfer speed ("how fast it moves") are separate.
// Part 1 fills the same files into 512GB · 1TB · 2TB. Part 2 copies one file at 500 · 1,500 · 3,000 MB/s on the chosen
// drive. Nothing is written to disk.
import { addFile, removeFile, copyComparison, storageUsage, capacityLabel } from "../../../engine/index.mjs";
import { h, segmented, toast, evTag } from "../../ui.js";
import { save } from "../../store.js";
import { createCapacityBars, segLegend } from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import { sv, virtualBanner, enoughPicker, nextLinks, evidenceList, gb, mbps } from "./common.js";
import { storageRows } from "./rows.js";

export const storageCapacities = (ctx) => [...ctx.svc.storage.capacitiesGb, ...(sv(ctx).storage.extraCap ? [sv(ctx).storage.extraCap] : [])];

export function storageStudio(page, ctx) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const fillStage = h("div", { class: "svc-stage", "data-stage": "storage-fill" });
  const legend = h("div");
  const fileBar = h("div", { class: "actions", role: "group", "aria-label": "파일 추가" });
  const copyStage = h("div", { class: "svc-stage", "data-stage": "storage-copy" });
  const copyCtl = h("div", { class: "controls" });
  const copyResult = h("div", { class: "svc-result", "data-result": "storage", hidden: true });
  const copyNote = h("p", { class: "small muted", "aria-live": "polite", "data-copy-note": "" });
  const enoughSlot = h("div");
  const bars = createCapacityBars(fillStage, { ariaLabel: "저장 용량별 사용량" });
  fillStage.append(legend);
  let copy = null;
  if (!storageCapacities(ctx).includes(st.capacityGb)) st.capacityGb = s.capacitiesGb[0];

  const size = () => s.copySizes.find((x) => x.id === st.copy) ?? s.copySizes[0];

  function drawFill() {
    const rows = storageRows(ctx, st.lib, storageCapacities(ctx), st.capacityGb);
    bars.update(rows);
    const shown = rows.find((r) => r.highlight) ?? rows[0];
    legend.replaceChildren(h("p", { class: "small muted" }, `${shown.label} 기준 내용:`), segLegend(shown.segments));
    const counts = {};
    for (const id of st.lib) counts[id] = (counts[id] ?? 0) + 1;
    fileBar.replaceChildren(
      h("span", { class: "ctl-label" }, "파일 넣기"),
      ...s.files.map((f) =>
        h(
          "span",
          { class: "stor-file", "data-file": f.id },
          h("button", { type: "button", class: "btn", "data-action": "add-file", onclick: () => setLib(addFile(ctx.svc, st.lib, f.id)) }, `+ ${f.label} ${f.gb}GB`),
          h("button", { type: "button", class: "btn", "data-action": "remove-file", "aria-label": `${f.label} 하나 빼기`, disabled: !counts[f.id], onclick: () => setLib(removeFile(st.lib, f.id)) }, "−"),
          counts[f.id] ? h("span", { class: "small muted" }, `×${counts[f.id]}`) : null,
        ),
      ),
      h("button", { type: "button", class: "btn text", "data-action": "clear-files", onclick: () => setLib([]) }, "모두 비우기"),
    );
  }

  function setLib(lib) {
    st.lib = lib;
    save();
    drawFill();
    mountCopy();
  }

  function mountCopy() {
    copy?.destroy();
    copyStage.replaceChildren();
    copyResult.hidden = true;
    const cmp = copyComparison(ctx.svc, { sizeGb: size().gb, capacityGb: st.capacityGb, lib: st.lib });
    copy = createCopyLanes(copyStage, { jobs: cmp.jobs, playbackSpeed: s.playbackSpeed, onFinish: () => showResult(cmp) });
    const u = storageUsage(ctx.svc, st.lib, st.capacityGb);
    copyNote.textContent = cmp.jobs[0].refused
      ? `${capacityLabel(st.capacityGb)} 저장 장치의 남은 공간(${gb(u.freeGb.value)})이 ${size().label}(${size().gb}GB)보다 작아 복사할 수 없습니다. 파일을 비우거나 더 큰 용량을 골라 보세요.`
      : `${capacityLabel(st.capacityGb)} 저장 장치 안에서 ${size().label}(${size().gb}GB)을 복사합니다. 남은 공간 ${gb(u.freeGb.value)}. 용량을 바꿔도 복사 시간은 달라지지 않습니다.`;
    drawEnough(cmp);
    window.__simbly = { ...(window.__simbly ?? {}), storage: () => ({ lib: [...st.lib], capacityGb: st.capacityGb, sizeGb: size().gb, rows: cmp.rows }) };
  }

  function showResult(cmp) {
    copyResult.hidden = false;
    copyResult.replaceChildren(
      h("h2", {}, "결과 — 같은 파일, 다른 전송 속도"),
      h(
        "table",
        { class: "svc-table", "data-table": "storage" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "전송 속도"), h("th", { scope: "col" }, "복사 시간 (가상)"), h("th", { scope: "col" }, "가장 느린 속도 대비"), h("th", { scope: "col" }, "근거"))),
        h(
          "tbody",
          {},
          cmp.rows.map((r) =>
            h(
              "tr",
              { "data-speed": String(r.speedMBps) },
              h("th", { scope: "row" }, mbps(r.speedMBps)),
              h("td", { class: "mono", "data-seconds": r.refused ? "" : r.seconds.toFixed(1) }, r.refused ? "용량 부족" : `${r.seconds.toFixed(1)} s`),
              h("td", {}, r.refused ? "—" : r.savedVsSlowest > 0 ? `${r.savedVsSlowest.toFixed(1)} s 단축` : "기준"),
              h("td", {}, evTag("Illustrative")),
            ),
          ),
        ),
      ),
      h("p", { class: "small muted" }, `복사 시간 = 크기 ÷ 속도 (${size().gb}GB = ${(size().gb * 1000).toLocaleString("en-US")}MB). 실제 전송은 파일 개수·크기, 발열, 연결 방식에 따라 일정하지 않을 수 있습니다.`),
    );
  }

  function drawCopyCtl() {
    copyCtl.replaceChildren(
      h(
        "div",
        { class: "ctl" },
        h("span", { class: "ctl-label" }, "복사할 파일"),
        segmented({ label: "복사할 파일", name: "copy-size", value: st.copy, options: s.copySizes.map((c) => ({ value: c.id, label: `${c.label} ${c.gb}GB` })), onChange: (v) => ((st.copy = v), save(), mountCopy()) }),
      ),
      h(
        "div",
        { class: "ctl" },
        h("span", { class: "ctl-label" }, "복사할 저장 장치 용량"),
        segmented({ label: "복사할 저장 장치 용량", name: "copy-cap", value: st.capacityGb, options: storageCapacities(ctx).map((c) => ({ value: c, label: capacityLabel(c) })), onChange: (v) => ((st.capacityGb = v), save(), drawFill(), mountCopy()) }),
      ),
      h("div", { class: "transport", role: "toolbar", "aria-label": "복사 제어" }, h("button", { type: "button", class: "btn primary", "data-action": "copy-run", onclick: () => ((copyResult.hidden = true), copy.run()) }, "복사 시작"), h("button", { type: "button", class: "btn", "data-action": "copy-reset", onclick: () => ((copyResult.hidden = true), copy.reset()) }, "초기화")),
    );
  }

  function drawEnough(cmp) {
    const choice = sv(ctx).choices.storage;
    enoughSlot.replaceChildren(
      enoughPicker({
        name: "storage-cap",
        legend: "내 파일이라면 어느 용량이면 충분한가요?",
        options: storageCapacities(ctx).map((c) => {
          const u = storageUsage(ctx.svc, st.lib, c);
          return { value: c, label: `${capacityLabel(c)} · ${u.full ? "가득 참" : `남은 ${gb(u.freeGb.value)}`}` };
        }),
        value: choice?.capacityGb ?? null,
        onPick: (c) => {
          sv(ctx).choices.storage = { ...(sv(ctx).choices.storage ?? {}), capacityGb: c, lib: [...st.lib] };
          save();
          toast(`Storage: ${capacityLabel(c)}를 내 기준으로 남겼습니다.`);
        },
      }),
      enoughPicker({
        name: "storage-speed",
        legend: `${size().label}(${size().gb}GB)을 옮길 때 어느 속도면 충분한가요?`,
        options: cmp.rows.map((r) => ({ value: r.speedMBps, label: `${mbps(r.speedMBps)} · ${r.refused ? "용량 부족" : `${r.seconds.toFixed(1)} s`}` })),
        value: choice?.copy?.sizeGb === size().gb ? choice.copy.speedMBps : null,
        onPick: (speed) => {
          const prev = sv(ctx).choices.storage ?? { capacityGb: st.capacityGb, lib: [...st.lib] };
          sv(ctx).choices.storage = { ...prev, copy: { sizeGb: size().gb, speedMBps: speed, compared: [...s.speedsMBps] } };
          save();
          toast(`Storage: ${mbps(speed)}를 내 기준으로 남겼습니다.`);
        },
      }),
    );
  }

  page.append(
    h("div", { class: "studio-head" }, h("h1", {}, "Storage · 저장 공간과 전송 속도"), h("p", { class: "lede" }, "저장 용량은 ‘얼마나 담나’, 전송 속도는 ‘얼마나 빨리 옮기나’입니다. 같은 파일을 넣고, 같은 파일을 옮겨 보세요.")),
    virtualBanner("파일 크기, 시스템 예약 공간, 500·1,500·3,000 MB/s는 예시 값입니다. 실제 파일을 만들거나 디스크를 사용하지 않습니다."),
    h("h2", { class: "svc-step" }, "1 · 담기: 같은 파일을 서로 다른 용량에"),
    fileBar,
    fillStage,
    h("h2", { class: "svc-step" }, "2 · 옮기기: 같은 파일을 서로 다른 속도로"),
    copyCtl,
    copyNote,
    copyStage,
    copyResult,
    enoughSlot,
    h(
      "details",
      { class: "explain", "data-section": "units" },
      h("summary", {}, "용량 표기와 실제로 보이는 숫자가 다른 이유"),
      h(
        "ul",
        {},
        h("li", {}, "제품에 적힌 용량은 10진 단위입니다: 1GB = 10억 바이트, 1TB = 1조 바이트."),
        h("li", {}, "같은 바이트를 2진 단위(1GiB = 2³⁰ 바이트)로 세는 시스템은 더 작은 숫자를 보여줍니다. 512GB는 약 476.8GiB입니다. 공간이 사라진 것이 아닙니다."),
        h("li", {}, "운영체제와 시스템 데이터가 공간 일부를 씁니다. 이 체험은 예시로 30GB를 미리 빼 두었습니다. 실제 크기는 OS 버전·설정에 따라 다릅니다."),
      ),
    ),
    evidenceList(ctx, s.evidence, ["저장 용량은 전송 시간 계산에 쓰이지 않습니다. 용량을 늘려도 복사가 빨라지지 않습니다 (단위 테스트로 확인)."]),
    nextLinks("storage"),
  );
  drawFill();
  drawCopyCtl();
  mountCopy();
  return () => {
    copy?.destroy();
    delete window.__simbly;
  };
}
