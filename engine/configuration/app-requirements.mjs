// 지금 화면이 쓰는 작업(app) 선택 형식과 app별 공식 요구 사항 데이터 검사. MacBook 구성 판단(purchase-guidance.mjs)과 분리했다.
export const EMPTY_SELECTION_PROFILE = Object.freeze({
  apps: [],
  filesGb: null,
  otherApp: "",
});
export function validSelectionProfile(value) {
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
