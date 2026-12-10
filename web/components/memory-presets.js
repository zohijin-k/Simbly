import { removeData } from "../../../engine/service/memory.mjs";

// Shared illustrative workspaces for the memory tool and MacBook live preview.
export const PRESETS = {
  office: {
    label: "문서 · 웹",
    open: ["browser", "messenger", "docs", "music"],
    data: [],
  },
  photo: {
    label: "사진 편집",
    open: ["browser", "messenger", "photo"],
    data: ["photos50"],
  },
  video: { label: "영상 편집", open: ["browser", "video"], data: ["clip4k"] },
  dev: {
    label: "개발 작업",
    open: ["browser", "code", "vm"],
    data: ["bigproject"],
  },
};

const presetItems = (ids, key) => new Set(ids.flatMap((id) => PRESETS[id][key]));
const sameItems = (a, b) => [...a].sort().join() === [...b].sort().join();

export function memoryPresetSelection(workspace) {
  const selection = workspace.presetSelection;
  if (selection === undefined) {
    const match = Object.entries(PRESETS).find(
      ([, preset]) =>
        sameItems(workspace.open, preset.open) &&
        sameItems(workspace.data, preset.data),
    );
    if (match) {
      const [id, preset] = match;
      return {
        ids: [id],
        addedOpen: [...preset.open],
        addedData: [...preset.data],
      };
    }
  }

  // Removing a required app or file by hand turns off only the affected examples.
  const ids = Array.isArray(selection?.ids)
    ? [...new Set(selection.ids)].filter(
        (id) =>
          typeof id === "string" &&
          Object.hasOwn(PRESETS, id) &&
          PRESETS[id].open.every((item) => workspace.open.includes(item)) &&
          PRESETS[id].data.every((item) => workspace.data.includes(item)),
      )
    : [];
  const keepOwned = (items, key) => {
    const covered = presetItems(ids, key);
    return Array.isArray(items)
      ? [...new Set(items)].filter((item) => covered.has(item))
      : [];
  };
  return {
    ids,
    addedOpen: keepOwned(selection?.addedOpen, "open"),
    addedData: keepOwned(selection?.addedData, "data"),
  };
}

export function toggleMemoryPreset(config, workspace, id) {
  const preset = PRESETS[id];
  const selection = memoryPresetSelection(workspace);
  if (!selection.ids.includes(id)) {
    // The first example opens its own workspace. Additional examples share it.
    const open = selection.ids.length ? workspace.open : [];
    const data = selection.ids.length ? workspace.data : [];
    const addedOpen = preset.open.filter((item) => !open.includes(item));
    const addedData = preset.data.filter((item) => !data.includes(item));
    return {
      ...workspace,
      open: [...open, ...addedOpen],
      data: [...data, ...addedData],
      presetSelection: {
        ids: [...selection.ids, id],
        addedOpen: [...selection.addedOpen, ...addedOpen],
        addedData: [...selection.addedData, ...addedData],
      },
    };
  }

  const ids = selection.ids.filter((selected) => selected !== id);
  const keptOpen = presetItems(ids, "open");
  const keptData = presetItems(ids, "data");
  const data = selection.addedData
    .filter((item) => !keptData.has(item))
    .reduce((next, item) => removeData(next, item), workspace).data;
  const requiredByFiles = new Set(
    config.memory.data
      .filter((file) => data.includes(file.id))
      .map((file) => file.program),
  );
  return {
    ...workspace,
    open: workspace.open.filter(
      (item) =>
        !selection.addedOpen.includes(item) ||
        keptOpen.has(item) ||
        requiredByFiles.has(item),
    ),
    data,
    presetSelection: {
      ids,
      addedOpen: selection.addedOpen.filter((item) => keptOpen.has(item)),
      addedData: selection.addedData.filter((item) => keptData.has(item)),
    },
  };
}
