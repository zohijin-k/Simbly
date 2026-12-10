import { h } from "../../ui.js";
import { createTaskWorkspace } from "./chip-workspace.js";
import {
  chipWorkChoices,
  chipRoleFocus,
  chipRoleChange,
} from "../../../engine/configuration/chip-work.mjs";

export function createChipWork({ mac, getProfile, onChange }) {
  let data,
    contexts,
    task,
    focus = "cpu",
    lastCounts = null,
    signature = "",
    workspace = null,
    workspaceId = null,
    opener;
  const select = h("select", {
    "aria-label": "칩 역할을 볼 작업",
    onchange: () => {
      task = contexts.choices.find((x) => x.id === select.value);
      sceneStatus.textContent = "";
      render();
      onChange();
    },
  });
  const context = h(
    "div",
    { class: "chip-work-context" },
    h("span", {}, "작업"),
    select,
  );
  const graph = h("div", {
    class: "chip-work",
    role: "group",
    "aria-label": "내 작업에서 CPU와 GPU의 역할",
  });
  const stage = h("div", { class: "chip-work-stage" });
  const detail = h("p", { class: "chip-work-detail sr" });
  const sceneStatus = h("span", {
    class: "chip-scene-caption",
    role: "status",
    "aria-live": "polite",
  });
  const action = h("button", {
    class: "btn primary chip-example-action",
    type: "button",
    onclick: () => {
      workspace?.run();
      if (workspace) action.textContent = workspace.action;
    },
  });
  const sourceActions = h("span", { class: "chip-source-actions" }, action);
  graph.append(stage);
  const sourcesBody = h("div", { class: "purchase-dialog-body" });
  const dialog = h(
    "dialog",
    {
      class: "purchase-dialog chip-role-dialog",
      "aria-labelledby": "chip-role-source-title",
    },
    h(
      "header",
      { class: "purchase-dialog-head" },
      h(
        "div",
        {},
        h("h2", { id: "chip-role-source-title" }, "CPU·GPU 역할의 근거"),
        h("p", {}, "공식 문서의 역할을 단순화한 장면입니다."),
      ),
      h(
        "button",
        { class: "btn", type: "button", onclick: () => dialog.close() },
        "닫기",
      ),
    ),
    sourcesBody,
  );
  dialog.addEventListener(
    "close",
    () => opener?.isConnected && opener.focus({ preventScroll: true }),
  );
  const sourceButton = h(
    "button",
    {
      class: "chip-source-button",
      type: "button",
      onclick: () => {
        sourcesBody.replaceChildren(
          h("h3", {}, task.app),
          h(
            "p",
            {},
            task.unsupported
              ? task.note
              : `${task.cpu.detail} ${task.gpu.detail}`,
          ),
          h("p", {}, task.note),
          h(
            "p",
            {},
            "실제 작업은 CPU·GPU가 함께 처리합니다. 장면은 역할을 분리해 설명한 예시이며, 표시된 코어 수로 속도·작업 시간·필요 코어 수를 판단하지 않습니다.",
          ),
          h(
            "p",
            {},
            "이 장면은 웹으로 재구성한 작업 예시입니다. 사진 보정값 계산과 파일 선택은 이 예제의 코드로 실행하며, 실제 편집기·Photoshop의 내부 처리 전체를 재현하지 않습니다. WebGL 표시는 브라우저 설정에 따라 소프트웨어로 처리될 수도 있습니다.",
          ),
          task.scene === "photo"
            ? h(
                "p",
                {},
                h(
                  "a",
                  {
                    href: "https://www.pexels.com/photo/scenic-view-of-mountains-1095817/",
                    target: "_blank",
                    rel: "noopener noreferrer",
                  },
                  "예시 사진 · Mark Burnett / Pexels",
                ),
              )
            : "",
          ...task.sources.map((s) =>
            h(
              "p",
              {},
              h(
                "a",
                { href: s.url, target: "_blank", rel: "noopener noreferrer" },
                `${s.publisher} · ${s.section}`,
              ),
              h("small", {}, ` · ${s.checkedAt} 확인`),
            ),
          ),
          h(
            "p",
            {},
            h(
              "a",
              {
                href: mac.source.url,
                target: "_blank",
                rel: "noopener noreferrer",
              },
              "선택한 MacBook의 공식 코어 구성",
            ),
          ),
        );
        opener = sourceButton;
        dialog.showModal();
      },
    },
    "CPU·GPU 역할·출처",
  );
  sourceActions.append(sourceButton, sceneStatus);
  function render() {
    graph.dataset.focus = focus;
    graph.dataset.scene = task.scene;
    action.hidden = !!task.unsupported;
    if (task.unsupported) {
      workspace?.destroy();
      workspace = null;
      workspaceId = null;
      stage.replaceChildren(h("strong", {}, "MacBook 공식 지원 안 됨"));
      stage.setAttribute("data-unsupported", "true");
      detail.textContent = task.note;
      sceneStatus.textContent = task.note;
    } else {
      if (workspaceId !== task.id) {
        workspace?.destroy();
        workspace = createTaskWorkspace(task, {
          onActionChange: () => {
            if (workspace) action.textContent = workspace.action;
          },
          announce: (text) => {
            sceneStatus.textContent = text;
          },
        });
        workspaceId = task.id;
        stage.replaceChildren(workspace.element);
      }
      action.textContent = workspace.action;
      stage.removeAttribute("data-unsupported");
      detail.textContent = task[focus].detail;
      if (!sceneStatus.textContent)
        sceneStatus.textContent =
          task.scene === "photo"
            ? "밝기·대비·색온도를 바꾸면 미리보기에 보정이 반영됩니다."
            : "파일 형식 조건에 맞는 사진만 결과 화면에 표시됩니다.";
    }
    graph.setAttribute(
      "aria-label",
      task.unsupported
        ? task.note
        : `${task.app} 역할 예시. CPU: ${task.cpu.detail} GPU: ${task.gpu.detail} 기본 CPU ${data.base.cpu}, GPU ${data.base.gpu}코어. 선택 CPU ${data.selected.cpu}, GPU ${data.selected.gpu}코어.`,
    );
  }
  function update(chip) {
    data = chip;
    contexts = chipWorkChoices(getProfile());
    const nextSignature = JSON.stringify([
      contexts.mode,
      contexts.unknown,
      contexts.choices.map((x) => [x.id, x.example]),
    ]);
    if (signature !== nextSignature) {
      sceneStatus.textContent = "";
      signature = nextSignature;
      task =
        contexts.choices.find((x) => x.id === task?.id) ?? contexts.choices[0];
      select.replaceChildren(
        ...contexts.choices.map((x) =>
          h(
            "option",
            { value: x.id },
            `${x.example ? (contexts.unknown && contexts.mode === "example" ? "미연결 · 예시 " : "예시 · ") : ""}${x.label}`,
          ),
        ),
      );
      select.value = task.id;
    }
    focus = chipRoleFocus(
      lastCounts
        ? {
            cpu: chip.selected.cpu - lastCounts.cpu,
            gpu: chip.selected.gpu - lastCounts.gpu,
          }
        : chip.delta,
      focus,
    );
    lastCounts = { ...chip.selected };
    context.title = contexts.unknown
      ? "목록 밖 app의 역할은 미연결입니다. 예시는 입력한 app의 요구 사양이 아닙니다."
      : "선택한 작업의 CPU·GPU 역할";
    render();
  }
  return {
    context,
    graph,
    detail,
    sourceActions,
    sourceButton,
    dialog,
    update,
    destroy: () => workspace?.destroy(),
    get result() {
      if (!task.unsupported && data.delta.cpu === 0 && data.delta.gpu === 0)
        return `CPU ${data.selected.cpu}코어 · GPU ${data.selected.gpu}코어`;
      return chipRoleChange(data, task);
    },
    get summary() {
      return `${task.example ? "예시 " : ""}${task.label} · ${task.unsupported ? task.note : task[focus].detail}`;
    },
    get label() {
      return task.label;
    },
  };
}
