import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../helpers.mjs";
import { testGroups } from "../../tools/test-groups.mjs";

test("기본·연구·외부 테스트 그룹은 중복과 누락 없이 분리되어 있다", () => {
  const groups = testGroups();
  const all = Object.values(groups).flat();
  const expected = ["tests/engine", "tests/research", "research/lab/tests", "research/lab/xplat/tests"]
    .flatMap(dir => readdirSync(join(ROOT, dir)).filter(name => name.endsWith(".test.mjs")).map(name => dir+"/"+name));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...all].sort(), expected.sort());
  assert.deepEqual(groups.external.sort(), [
    "research/lab/xplat/tests/kit.external.test.mjs",
    "tests/research/external.test.mjs",
  ]);
});
