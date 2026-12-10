// 지금 화면이 쓰는 작업(app) 선택 형식과 app별 공식 요구 사항 데이터 검사. MacBook 구성 판단(purchase-guidance.mjs)과 분리했다.
/** @typedef {{apps:string[],filesGb:number|null,otherApp:string}} SelectionProfile */
/** @typedef {{publisher:string,url:string,checkedAt:string,section:string}} RequirementSource */
/** @typedef {{id:string,label:string,task:string,version:string,platforms:string[],unsupportedArchitectures?:string[],memory:{minGb:number|null,recommendedGb:number|null},diskFreeGb:number|null,os:string,note:string,experiences:string[],source:RequirementSource}} AppRequirement */
/** @typedef {{version:string,checkedAt:string,scope:string,apps:AppRequirement[]}} AppRequirements */
/** @type {Readonly<SelectionProfile>} */
export const EMPTY_SELECTION_PROFILE = Object.freeze({
  apps: [],
  filesGb: null,
  otherApp: "",
});
/** @param {unknown} candidate @returns {candidate is SelectionProfile} */
export function validSelectionProfile(candidate) {
  // Property reads are checked below; only their names, not values, are asserted.
  const value = /** @type {{apps?:unknown,filesGb?:unknown,otherApp?:unknown}|null} */ (candidate);
  return !!(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) =>
      ["apps", "filesGb", "otherApp"].includes(key),
    ) &&
    Array.isArray(value.apps) &&
    value.apps.length <= 20 &&
    value.apps.every((id) => typeof id === "string" && id.length <= 80) &&
    new Set(value.apps).size === value.apps.length &&
    (value.filesGb === null ||
      (typeof value.filesGb === "number" &&
        Number.isFinite(value.filesGb) &&
        value.filesGb >= 0 &&
        value.filesGb <= 1000000)) &&
    typeof value.otherApp === "string" &&
    value.otherApp.length <= 100
  );
}
/** @param {AppRequirements} doc @returns {AppRequirements} */
export function validateAppRequirements(doc) {
  const ids = new Set();
  const publishers = new Set([
    "support.google.com",
    "developer.android.com",
    "code.visualstudio.com",
    "helpx.adobe.com",
    "support.riotgames.com",
  ]);
  if (!doc?.version || !doc.apps?.length) throw Error("Empty requirements");
  for (const app of doc.apps) {
    const url = new URL(app.source?.url);
    if (
      ids.has(app.id) ||
      !app.id ||
      url.protocol !== "https:" ||
      !publishers.has(url.hostname) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(app.source.checkedAt) ||
      !app.version ||
      !app.source.section ||
      !app.platforms?.length
    )
      throw Error("Invalid official app source");
    ids.add(app.id);
    for (const n of [
      app.memory?.minGb,
      app.memory?.recommendedGb,
      app.diskFreeGb,
    ])
      if (n !== null && !(typeof n === "number" && Number.isFinite(n) && n > 0))
        throw Error("Invalid requirement capacity");
    if (["fps", "seconds", "speedup"].some((key) => key in app))
      throw Error("Requirements are not benchmarks");
  }
  return doc;
}
