// 예전 MacBook 구성 기록 호환. MacBook 구성 화면은 뺐지만(2026-12-09) 저장된 선택·구성 기록은 지우지 않고 읽는다.
// MacBook 목록·옵션 데이터와 모델 계산은 기록에 MacBook 선택이나 구성 기록이 있을 때, 또는 연구 화면·기록 파일
// 내보내기처럼 그 값이 필요할 때만 불러온다. 불러온 뒤의 검사와 모델 적용 순서는 예전과 같다(app.js).
import { loadMacOptions } from "../../engine/experience.mjs";

const getJson = (u) => fetch(new URL(u, import.meta.url)).then((r) => r.json());
const filled = (x) => Boolean(x) && typeof x === "object" && Object.keys(x).length > 0;

/** 저장된 서비스 기록에 MacBook 선택·모델별 옵션·비교 목록·구성 기록이 남아 있는가. */
export function hasLegacyRecords(service) {
  const mac = service?.mac ?? {};
  return Boolean(
    mac.modelId ||
      filled(mac.picks) ||
      filled(mac.modelPicks) ||
      mac.compared?.length ||
      service?.configuration?.records?.length,
  );
}

/** ctx.mac · ctx.macTemplate · ctx.macCatalog와 모델 적용 함수(ctx.activateMacModel)를 한 번만 불러온다. */
export function legacyLoader(ctx) {
  let pending = null;
  return () =>
    (pending ??= (async () => {
      const [models, macDoc, catalogDoc] = await Promise.all([
        import("../views/mac-models.js"),
        getJson("../../data/service/macbook-options.json"),
        getJson("../../data/service/macbook-catalog.json"),
      ]);
      Object.assign(ctx, {
        mac: loadMacOptions(macDoc),
        macTemplate: loadMacOptions(macDoc),
        macCatalog: models.validateMacCatalog(catalogDoc),
        activateMacModel: models.activateMacModel,
      });
    })().catch((e) => {
      pending = null;
      throw e;
    }));
}

/** 시작할 때 적용하지 않은 경우(예전 기록이 없을 때) 필요해진 시점에 저장된 모델을 적용한다. */
export async function ensureMacModel(ctx) {
  await ctx.loadLegacy();
  if (ctx.macActive) return;
  ctx.activateMacModel(ctx, ctx.state.service.mac.modelId, { syncExperience: false });
  ctx.macActive = true;
}
