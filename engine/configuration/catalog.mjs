// Official product facts only. No benchmark, speed multiplier or frame rate is inferred.
/** @typedef {{url:string,publisher:string,checkedAt:string,title?:string}} ProductSource */
/** @typedef {{id:string,label:string,gb?:number,cpuCores?:number,gpuCores?:number,detail?:string,base?:boolean,requires?:Record<string,string>,allowedMemoryGb?:number[],allowedStorageGb?:number[]}} MacOption */
/** @typedef {{id:string,family:string,size:number,year:number,chip:string,memoryGb:number[],storageGb:number[],cpuCores:number,gpuCores:number,weightKg:number,displayInches:number,display:string,chipOptions:MacOption[],memoryRequirements?:Record<number,string>,storageRequirements?:Record<number,string>,source:ProductSource}} MacEntry */
/** @typedef {{id:string,label:string,meaning:string,facts:string[],options:MacOption[],experiences:{id:string}[],notLinked:string}} MacGroup */
/** @typedef {{model:{id:string,label:string,displayName:string,sizeLabel:string,chipLabel:string,yearIntroduced:number,weightKg?:number,displayInches?:number,displayLabel:string},source:ProductSource,storeSource?:ProductSource,catalogEntry?:MacEntry,groups:MacGroup[]}} MacModel */
/** @typedef {Record<string,string>} MacPicks */
/** @template {{models:MacEntry[]}} T @param {T} doc */
export function validateMacCatalog(doc) {
  const ids = new Set();
  for (const m of doc.models ?? []) {
    if (
      ids.has(m.id) ||
      !m.memoryGb?.length ||
      !m.storageGb?.length ||
      !m.chipOptions?.length
    )
      throw Error("Invalid MacBook catalog");
    ids.add(m.id);
    if (!/^https:\/\/(support|www)\.apple\.com\//.test(m.source?.url ?? ""))
      throw Error("Official Apple source required");
    for (const k of /** @type {const} */ (["memoryGb", "storageGb"]))
      if (!m[k].every((v) => Number.isFinite(v) && v > 0))
        throw Error("Invalid capacity");
    for (const id of Object.values({
      ...m.memoryRequirements,
      ...m.storageRequirements,
    }))
      if (!m.chipOptions.some((o) => o.id === id))
        throw Error("Unknown required chip");
    for (const chip of m.chipOptions) {
      for (const [field, capacities] of /** @type {["allowedMemoryGb"|"allowedStorageGb",number[]][]} */ ([
        ["allowedMemoryGb", m.memoryGb],
        ["allowedStorageGb", m.storageGb],
      ])) {
        if (
          chip[field] &&
          (!Array.isArray(chip[field]) ||
            !chip[field].length ||
            !chip[field].every((gb) => capacities.includes(gb)))
        )
          throw Error("Invalid chip capacity constraint");
      }
    }
    if (
      m.chipOptions.some((o) =>
        ["fps", "speedup", "seconds"].some((k) => k in o),
      )
    )
      throw Error("Product facts cannot carry performance");
  }
  if (!ids.size) throw Error("Empty MacBook catalog");
  return doc;
}
/** @template {object} T @param {T} template @param {MacEntry} entry */
export function makeMacModel(template, entry) {
  const doc = /** @type {T & MacModel} */ (structuredClone(template));
  doc.model = {
    id: entry.id,
    label: `MacBook ${entry.family} ${entry.size} · ${entry.chip} (${entry.year})`,
    displayName: `MacBook ${entry.family}`,
    sizeLabel: `${entry.size} 모델`,
    chipLabel: `Apple ${entry.chip} 칩`,
    yearIntroduced: entry.year,
    weightKg: entry.weightKg,
    displayInches: entry.displayInches,
    displayLabel: entry.display,
  };
  doc.source = { ...entry.source, title: doc.model.label };
  doc.storeSource = { ...doc.source };
  doc.catalogEntry = entry;
  doc.groups = [
    {
      id: "chip",
      label: `Apple ${entry.chip} 칩`,
      meaning:
        "CPU는 계산을, GPU는 그래픽 처리를 맡습니다. 코어는 그 일을 나누어 맡는 처리 단위입니다.",
      facts: [
        `Apple ${entry.chip}`,
        ...entry.chipOptions.map((o) => o.label),
        "코어 수만으로 실제 작업 시간을 계산할 수는 없습니다.",
      ],
      options: entry.chipOptions,
      experiences: [{ id: "cpu" }, { id: "gpu" }],
      notLinked:
        "칩의 실제 처리 시간과 그래픽 성능은 이 가상 비교에 연결하지 않습니다.",
    },
    ...["memory", "storage"].map((id) => ({
      id,
      label: id === "memory" ? "메모리" : "저장 공간",
      meaning:
        id === "memory"
          ? "동시에 열어 두는 프로그램과 작업이 사용하는 공간입니다."
          : "사진, 영상, 앱과 파일을 보관하는 공간입니다.",
      facts: [
        `${id === "memory" ? "메모리" : "SSD"} 구성: ${(id === "memory" ? entry.memoryGb : entry.storageGb).map((v) => (v >= 1000 ? `${v / 1000}TB` : `${v}GB`)).join(" · ")}`,
      ],
      options: (id === "memory" ? entry.memoryGb : entry.storageGb).map(
        (gb, i) => ({
          id: `${id === "memory" ? "mem" : "ssd"}-${gb}`,
          label: gb >= 1000 ? `${gb / 1000}TB` : `${gb}GB`,
          gb,
          base: i === 0,
          detail: id === "memory" ? "통합 메모리" : "SSD 저장 장치",
          ...((id === "memory"
            ? entry.memoryRequirements
            : entry.storageRequirements)?.[gb]
            ? {
                requires: {
                  chip: /** @type {Record<number,string>} */ (id === "memory"
                    ? entry.memoryRequirements
                    : entry.storageRequirements)[gb],
                },
              }
            : {}),
        }),
      ),
      experiences: [{ id }],
      notLinked:
        "용량만 비교하며 이 제품의 실제 실행 속도를 예측하지 않습니다.",
    })),
  ];
  return doc;
}
/** @param {MacModel} mac @param {MacPicks} picks @param {MacModel|null} previous */
export function normalizeMacPicks(mac, picks = {}, previous = null) {
  /** @type {MacPicks} */
  const out = {};
  for (const g of mac.groups) {
    const valid = g.options.find((o) => o.id === picks[g.id]);
    const old = previous?.groups
      .find((x) => x.id === g.id)
      ?.options.find((o) => o.id === picks[g.id]);
    const oldGb = old?.gb;
    out[g.id] = (
      valid ??
      (oldGb
        ? [...g.options]
            .filter((o) => o.gb)
            .sort(
              (a, b) => Math.abs(/** @type {number} */ (a.gb) - oldGb) - Math.abs(/** @type {number} */ (b.gb) - oldGb),
            )[0]
        : null) ??
      g.options[0]
    ).id;
  }
  return nearestConfiguration(mac, out);
}

/** @param {MacModel} mac @param {MacPicks} picks */
export function isMacConfigurationSupported(mac, picks) {
  const options = Object.fromEntries(
    mac.groups.map((g) => [g.id, g.options.find((o) => o.id === picks[g.id])]),
  );
  if (Object.values(options).some((o) => !o)) return false;
  // The preceding check establishes that each requested group resolved.
  const selected = /** @type {Record<string,MacOption>} */ (options);
  for (const option of Object.values(selected))
    if (
      Object.entries(option.requires ?? {}).some(
        ([id, required]) => picks[id] !== required,
      )
    )
      return false;
  return (
    (!selected.chip.allowedMemoryGb ||
      selected.chip.allowedMemoryGb.includes(/** @type {number} */ (selected.memory.gb))) &&
    (!selected.chip.allowedStorageGb ||
      selected.chip.allowedStorageGb.includes(/** @type {number} */ (selected.storage.gb)))
  );
}
/** @param {MacModel} mac @param {MacPicks} picks @param {string|null} fixedGroup */
function nearestConfiguration(mac, picks, fixedGroup = null) {
  /** @type {MacPicks[]} */
  let candidates = [{}];
  for (const g of mac.groups)
    candidates = candidates.flatMap((c) =>
      g.options
        .filter((o) => g.id !== fixedGroup || o.id === picks[g.id])
        .map((o) => ({ ...c, [g.id]: o.id })),
    );
  /** @param {MacPicks} candidate */
  const distance = (candidate) =>
    mac.groups.reduce((score, g) => {
      if (candidate[g.id] === picks[g.id]) return score;
      const from = g.options.find((o) => o.id === picks[g.id]);
      const to = /** @type {MacOption} */ (g.options.find((o) => o.id === candidate[g.id]));
      return (
        score +
        (g.id === "chip"
          ? 1
          : 100 +
            Math.abs((to.gb ?? 0) - (from?.gb ?? 0)) /
              Math.max(1, from?.gb ?? 1))
      );
    }, 0);
  const result = candidates
    .filter((c) => isMacConfigurationSupported(mac, c))
    .sort((a, b) => distance(a) - distance(b))[0];
  if (!result) throw Error("No supported MacBook configuration");
  return result;
}
// The explicitly selected option wins; dependent capacities/chip follow a supported combination.
/** @param {MacModel} mac @param {MacPicks} picks @param {string} groupId @param {string} optionId */
export function selectMacOption(mac, picks, groupId, optionId) {
  if (
    !mac.groups
      .find((g) => g.id === groupId)
      ?.options.some((o) => o.id === optionId)
  )
    throw Error("Unknown MacBook option");
  return nearestConfiguration(mac, { ...picks, [groupId]: optionId }, groupId);
}
