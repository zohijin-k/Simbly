import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../helpers.mjs";
import { inventory } from "../../tools/reachability.mjs";

test("실제 진입점에서 쓰이는 서비스 화면 JS 파일은 400줄 이하", () => {
  const unreachable = new Set(inventory().browserUnreachable);
  const large = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".js")) {
        const name = relative(ROOT, path);
        if (unreachable.has(name)) continue;
        const lines = readFileSync(path, "utf8").replace(/\n$/, "").split("\n").length;
        if (lines > 400) large.push({ file: name, lines });
      }
    }
  }
  walk(join(ROOT, "web"));
  assert.deepEqual(large, []);
});
