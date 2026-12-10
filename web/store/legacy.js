// 예전 MacBook 구성 기록 호환. MacBook 구성 화면은 뺐지만(2026-12-09) 저장된 선택·구성 기록은 지우지 않고 읽는다.
// MacBook 목록·옵션 데이터와 모델 계산은 기록에 MacBook 선택이나 구성 기록이 있을 때, 또는 연구 화면·기록 파일
// 내보내기처럼 그 값이 필요할 때만 불러온다. 불러온 뒤의 검사와 모델 적용 순서는 예전과 같다(app.js).
import { decodeState, validateServiceReferences } from "../../engine/configuration/state-codec.mjs";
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


// Browser record compatibility: decode legacy data, keep the original bytes
// before repair, and expose one recovery path to the persistence store.
export function createLegacyAccess({ key: KEY, defaults: DEFAULT, preview, previewRecords: PREVIEW_RECORDS, storage = undefined, now = Date.now }) {
  const getStorage = () => storage ?? localStorage;
  const storeStatus = { message: "", recoveryKey: null, writable: true };
  let originalRaw = null,
    backupPending = false;
  function backupOriginal() {
    if (!backupPending) return true;
    try {
      const key = `${KEY}.recovery.${now()}`;
      getStorage().setItem(key, originalRaw);
      storeStatus.recoveryKey = key;
      backupPending = false;
      return true;
    } catch {
      storeStatus.writable = false;
      storeStatus.message =
        "원본 기록을 보호하기 위해 자동 저장을 멈췄습니다. 복구용 원본을 내려받을 수 있습니다.";
      return false;
    }
  }
  function previewState() {
    const seed = structuredClone(DEFAULT);
    Object.assign(seed.service, structuredClone(PREVIEW_RECORDS[preview.id].service));
    return decodeState(JSON.stringify(seed), DEFAULT).state;
  }
  function load() {
    if (preview) return previewState();
    try {
      originalRaw = getStorage().getItem(KEY);
      const result = decodeState(originalRaw, DEFAULT);
      backupPending = result.needsBackup;
      if (result.issues.length)
        storeStatus.message =
          "읽기 어려운 일부 설정은 안전한 상태로 열었습니다. 원본 기록은 복구용 사본으로 보존합니다.";
      backupOriginal();
      return result.state;
    } catch {
      storeStatus.writable = false;
      storeStatus.message =
        "이 브라우저의 저장 공간에 접근할 수 없어 현재 화면에서만 유지합니다.";
      return decodeState(null, DEFAULT).state;
    }
  }
  const state = load();
  function prepareServiceState(ctx) {
    const issues = validateServiceReferences(
      state.service,
      ctx.svc,
      ctx.macCatalog,
    );
    if (issues.length) {
      backupPending = originalRaw !== null;
      backupOriginal();
      storeStatus.message =
        "확인할 수 없는 작업 항목을 원본 사본에 보존했습니다. 현재 작업을 다시 선택할 수 있습니다.";
    }
    return issues;
  }
  function recoveryBytes() {
    return originalRaw ?? "{}";
  }
  return { state, storeStatus, backupOriginal, prepareServiceState, recoveryBytes };
}
