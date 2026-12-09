import { capacityLabel } from "../../../engine/service/storage.mjs";
import { h, toast, download } from "../../ui.js";
import { save } from "../../store.js";
import {
  makeConfigurationRecord,
  restoreConfigurationRecord,
  recordDifferences,
  archiveRecord,
  recoverRecord,
} from "../../../engine/configuration/records.mjs";
import {
  evaluateConfiguration,
  personalSpecification,
  CONFIGURATION_VERSION,
} from "../../../engine/configuration/experience.mjs";
import { configurationState } from "./configuration-editor.js";
export function saveCurrentConfiguration(ctx) {
  const state = configurationState(ctx);
  const record = makeConfigurationRecord(ctx.state.service, {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    parentId: state.parentId,
  });
  state.records.push(record);
  state.parentId = record.id;
  const persisted = save();
  toast(
    persisted
      ? "구성 기록을 저장했습니다."
      : "현재 화면에 기록했습니다. 브라우저 저장은 사용할 수 없습니다.",
  );
  return record;
}
export function confirmArchive({ title, onConfirm }) {
  const dialog = h(
    "dialog",
    {
      class: "configuration-confirm",
      "aria-labelledby": "archive-dialog-title",
    },
    h("h2", { id: "archive-dialog-title" }, title),
    h("p", {}, "기록은 보관함으로 이동하며 다시 복원할 수 있습니다."),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { type: "button", class: "btn", onclick: () => dialog.close() },
        "취소",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          onclick: () => {
            onConfirm();
            dialog.close();
          },
        },
        "보관함으로 이동",
      ),
    ),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
  dialog.querySelector("button").focus();
}
export function configurationHistory(ctx) {
  const state = configurationState(ctx),
    root = h("section", {
      class: "configuration-history",
      "aria-label": "저장한 구성 기록",
    });
  let compareIds = [];
  const resultArgs = () => ({
    config: ctx.svc,
    service: ctx.state.service,
    catalog: ctx.macCatalog,
    template: ctx.macTemplate,
  });
  function draw() {
    compareIds = compareIds.filter((id) =>
      state.records.some((r) => r.id === id && r.status !== "archived"),
    );
    const active = state.records.filter((r) => r.status !== "archived"),
      archived = state.records.filter((r) => r.status === "archived");
    const list = h("div", { class: "configuration-records" }),
      diff = h("section", {
        class: "configuration-record-diff",
        "aria-live": "polite",
      });
    for (const record of active) {
      const entry = ctx.macCatalog.models.find(
        (m) => m.id === record.selection.modelId,
      );
      const recordService = {
        ...ctx.state.service,
        ...record.workload,
        configuration: { preferences: record.workload.preferences },
      };
      const evaluation = evaluateConfiguration({
        ...resultArgs(),
        service: recordService,
        selection: record.selection,
      });
      const canRestore = Boolean(entry) && evaluation.status !== "invalid";
      const capacitySummary = evaluation.memory
        ? `작업 메모리 ${evaluation.memory.usedGb}GB · 보관할 파일 ${evaluation.storage.filesGb}GB · ${evaluation.storage.reserveGb === null ? "시스템 공간 미설정" : `시스템 ${evaluation.storage.reserveGb}GB (직접 설정)`}`
        : "모델과 용량 조건을 확인할 수 없습니다.";
      const capacities = Object.values(record.selection.picks)
        .filter((x) => /^(mem|ssd)-/.test(x))
        .map((x) =>
          Number.isFinite(Number(x.replace("mem-", "").replace("ssd-", "")))
            ? capacityLabel(Number(x.replace("mem-", "").replace("ssd-", "")))
            : "용량 미확인",
        )
        .join(" · ");
      const chip = entry?.chipOptions.find(
        (o) => o.id === record.selection.picks.chip,
      );
      const condition = [chip?.label ?? "칩 구성 미확인", capacities].join(
        " · ",
      );
      const check = h("input", {
        type: "checkbox",
        "aria-label": `${entry ? `MacBook ${entry.family} ${entry.size}` : "확인되지 않은 모델"} ${condition} 기록 차이 선택`,
        checked: compareIds.includes(record.id),
        onchange: () => {
          if (check.checked && compareIds.length === 2) {
            check.checked = false;
            toast("두 기록을 골라 차이를 확인합니다.");
            return;
          }
          compareIds = check.checked
            ? [...compareIds, record.id]
            : compareIds.filter((id) => id !== record.id);
          draw();
        },
      });
      const restore = () => {
        ctx.state.service = restoreConfigurationRecord(
          ctx.state.service,
          record,
        );
        save();
        location.hash = `#/mac/${record.selection.modelId}`;
      };
      list.append(
        h(
          "article",
          { class: "configuration-record" },
          h(
            "div",
            { class: "configuration-record-heading" },
            h(
              "div",
              {},
              h(
                "h3",
                {},
                entry
                  ? `MacBook ${entry.family} ${entry.size} · ${entry.chip}`
                  : "모델 정보 확인 필요",
              ),
              h("p", {}, condition),
            ),
            h(
              "label",
              { class: "configuration-diff-select" },
              check,
              h("span", {}, "차이 비교"),
            ),
          ),
          h(
            "p",
            { class: "configuration-record-purpose" },
            record.workload.preferences.purpose || "저장한 작업 환경",
          ),
          h("p", { class: "small muted" }, capacitySummary),
          record.workload.preferences.reason
            ? h("p", {}, record.workload.preferences.reason)
            : null,
          h(
            "p",
            { class: "small muted" },
            new Date(record.createdAt).toLocaleString("ko-KR", {
              timeZone: "Asia/Seoul",
            }),
          ),
          h(
            "div",
            { class: "actions" },
            h(
              "button",
              {
                type: "button",
                class: "btn primary",
                disabled: !canRestore,
                onclick: restore,
              },
              "이 구성 다시 열기",
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn text",
                onclick: () => {
                  const service = {
                    ...ctx.state.service,
                    memory: record.workload.memory,
                    storage: record.workload.storage,
                    choices: record.workload.choices,
                    configuration: { preferences: record.workload.preferences },
                  };
                  download(
                    "simbly-personal-configuration.json",
                    JSON.stringify(
                      {
                        record,
                        specification: personalSpecification(
                          ctx.svc,
                          service,
                          record.selection,
                        ),
                      },
                      null,
                      2,
                    ),
                  );
                },
              },
              "기록 내려받기",
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn text",
                onclick: () =>
                  confirmArchive({
                    title: "이 구성 기록을 보관할까요?",
                    onConfirm: () => {
                      state.records = archiveRecord(state.records, record.id);
                      save();
                      draw();
                    },
                  }),
              },
              "보관",
            ),
          ),
        ),
      );
    }
    if (compareIds.length === 2) {
      const [a, b] = compareIds.map((id) =>
        state.records.find((r) => r.id === id),
      );
      const changes = recordDifferences(a, b);
      diff.append(
        h("h3", {}, "두 기록의 차이"),
        h(
          "p",
          {},
          changes.length
            ? changes.map((x) => x.label).join(" · ") + "이 달라졌습니다."
            : "같은 옵션과 작업 조건입니다.",
        ),
        h(
          "dl",
          {},
          changes
            .filter((x) =>
              ["모델", "칩", "메모리", "저장 공간"].includes(x.label),
            )
            .map((x) =>
              h(
                "div",
                {},
                h("dt", {}, x.label),
                h(
                  "dd",
                  {},
                  x.label === "메모리" || x.label === "저장 공간"
                    ? `${capacityLabel(Number(x.before.split("-")[1]))} / ${capacityLabel(Number(x.after.split("-")[1]))}`
                    : x.label === "모델"
                      ? "선택한 MacBook 모델이 다릅니다."
                      : `${ctx.macCatalog.models.find((m) => m.id === a.selection.modelId)?.chipOptions.find((o) => o.id === x.before)?.label ?? "칩 미확인"} / ${ctx.macCatalog.models.find((m) => m.id === b.selection.modelId)?.chipOptions.find((o) => o.id === x.after)?.label ?? "칩 미확인"}`,
                ),
              ),
            ),
        ),
        h(
          "p",
          { class: "small muted" },
          "작업 환경이 다른 기록의 수치를 제품 성능 차이로 비교하지 않습니다. 다시 열어 같은 작업으로 구성 비교를 할 수 있습니다.",
        ),
      );
    }
    const archive = h(
      "details",
      { class: "configuration-archive" },
      h(
        "summary",
        {},
        `보관함 ${archived.length + (state.archive?.length ?? 0)}개`,
      ),
    );
    for (const r of archived)
      archive.append(
        h(
          "div",
          { class: "configuration-archived-row" },
          h("span", {}, r.workload.preferences.purpose || r.selection.modelId),
          h(
            "button",
            {
              type: "button",
              class: "btn text",
              onclick: () => {
                state.records = recoverRecord(state.records, r.id);
                save();
                draw();
              },
            },
            "기록 복원",
          ),
        ),
      );
    for (const item of state.archive ?? [])
      archive.append(
        h(
          "div",
          { class: "configuration-archived-row" },
          h(
            "span",
            {},
            item.kind === "research-spec"
              ? "이전 연구 체험 기록"
              : "이전 체험 기준",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn text",
              disabled: Boolean(item.restoredAt),
              onclick: () => {
                if (item.kind === "research-spec") {
                  if (!ctx.state.specs.some((s) => s.id === item.snapshot.id))
                    ctx.state.specs.push(structuredClone(item.snapshot));
                } else {
                  if (Object.keys(ctx.state.service.choices).length)
                    state.archive.push({
                      id: crypto.randomUUID(),
                      kind: "service-choices",
                      archivedAt: new Date().toISOString(),
                      snapshot: structuredClone(ctx.state.service.choices),
                    });
                  ctx.state.service.choices = structuredClone(item.snapshot);
                }
                item.restoredAt = new Date().toISOString();
                save();
                dispatchEvent(new Event("hashchange"));
              },
            },
            item.restoredAt ? "복원됨" : "기준 복원",
          ),
        ),
      );
    root.replaceChildren(
      h("h2", {}, "나의 구성 기록"),
      h("p", {}, "작업과 파일, 선택한 옵션과 이유를 함께 보관합니다."),
      active.length
        ? list
        : h(
            "div",
            { class: "configuration-empty" },
            h("p", {}, "아직 남겨 둔 구성 기록이 없습니다."),
            h(
              "a",
              { class: "btn primary", href: "#/mac" },
              "MacBook 구성하기",
            ),
          ),
      diff,
      archive,
    );
  }
  draw();
  return root;
}
