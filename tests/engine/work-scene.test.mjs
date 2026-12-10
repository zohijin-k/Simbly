import test from "node:test";
import assert from "node:assert/strict";
import {
  EXAMPLE_FILES,
  selectExampleFiles,
  correctPhotoPixels,
} from "../../engine/configuration/work-scene.mjs";

test("editing the example's extension changes actual selected files without mutating its input", () => {
  const before = [...EXAMPLE_FILES];
  assert.deepEqual(selectExampleFiles(".jpg").files, [
    "mountain.jpg",
    "lake.jpg",
  ]);
  assert.deepEqual(selectExampleFiles(".png").files, ["poster.png"]);
  assert.deepEqual(
    selectExampleFiles(" .JPG ").files,
    selectExampleFiles(".jpg").files,
  );
  assert.deepEqual([...EXAMPLE_FILES], before);
});
test("invalid code parameters are rejected and empty valid selections stay empty", () => {
  for (const value of ["", "jpg", '.jpg\");alert(1)', ".a/b", ".abcdefghijk"])
    assert.ok(selectExampleFiles(value).error);
  assert.deepEqual(selectExampleFiles(".webp").files, []);
  assert.equal(selectExampleFiles(".webp").error, null);
});
test("zero photo adjustments preserve the original bytes, including transparency", () => {
  const p = new Uint8ClampedArray([10, 100, 240, 128, 255, 0, 30, 255]);
  const corrected = correctPhotoPixels(p);
  assert.deepEqual(corrected, p);
  assert.notEqual(corrected, p);
});
test("photo adjustment changes pixels, preserves alpha, and never changes the source", () => {
  const p = new Uint8ClampedArray([60, 90, 120, 200, 240, 245, 255, 255]),
    before = p.slice();
  const r = correctPhotoPixels(p, { brightness: 22, contrast: 12, warmth: 16 });
  assert.notDeepEqual(r, p);
  assert.deepEqual(p, before);
  assert.equal(r[3], 200);
  assert.equal(r[7], 255);
  assert.ok(r[0] > p[0]);
  assert.ok(r[6] <= 255);
  const warm = correctPhotoPixels(new Uint8ClampedArray([100, 100, 100, 255]), {
    warmth: 20,
  });
  assert.ok(warm[0] > warm[2]);
});
test("bounded pixel processing rejects malformed inputs and remains deterministic", () => {
  assert.throws(() => correctPhotoPixels(new Uint8ClampedArray([1, 2, 3])));
  assert.throws(() =>
    correctPhotoPixels(new Uint8ClampedArray(4), { brightness: Infinity }),
  );
  assert.throws(() =>
    correctPhotoPixels(new Uint8ClampedArray(4), { contrast: 41 }),
  );
  const p = new Uint8ClampedArray([20, 30, 40, 255]);
  assert.deepEqual(
    correctPhotoPixels(p, { brightness: 10 }),
    correctPhotoPixels(p, { brightness: 10 }),
  );
  for (const field of [
    "fps",
    "duration",
    "seconds",
    "speedup",
    "chip",
    "cores",
  ])
    assert.equal(field in selectExampleFiles(".jpg"), false);
});
