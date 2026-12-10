import test from "node:test";
import assert from "node:assert/strict";
import { localBox } from "../../research/web/components/review-store.js";
function environment({ raw = null, quota = false, isolated = false } = {}) {
  const map = new Map();
  const key = (isolated ? "simbly.qa." : "simbly.") + "test";
  if (raw !== null) map.set(key, raw);
  globalThis.location = { search: isolated ? "?qaStore=isolated" : "" };
  globalThis.localStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (quota) throw Error("quota");
      map.set(k, v);
    },
  };
  return { map, key };
}
const valid = (x) => x && typeof x.value === "number";
test("corrupt stored records receive an original-byte recovery copy before replacement", () => {
  const { map, key } = environment({ raw: "{broken" });
  const box = localBox("test", valid, { value: 0 });
  assert.equal(box.writable, true);
  assert.ok(
    [...map].some(
      ([k, v]) => k.startsWith(key + ".recovery.") && v === "{broken",
    ),
  );
  box.write({ value: 1 });
  assert.equal(map.get(key), '{"value":1}');
});
test("failed recovery preserves original bytes and makes no misleading persistence claim", () => {
  const { map, key } = environment({ raw: "{broken", quota: true });
  const box = localBox("test", valid, { value: 0 });
  assert.equal(box.writable, false);
  assert.equal(box.write({ value: 2 }), false);
  assert.equal(map.get(key), "{broken");
  assert.match(box.message, /원본 기록을 보호/);
});
test("isolated validation writes cannot overwrite the normal store", () => {
  const { map, key } = environment({ isolated: true });
  map.set("simbly.test", '{"value":99}');
  const box = localBox("test", valid, { value: 0 });
  assert.equal(box.write({ value: 1 }), true);
  assert.equal(map.get("simbly.test"), '{"value":99}');
  assert.equal(map.get(key), '{"value":1}');
});
