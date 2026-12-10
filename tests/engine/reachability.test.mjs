import test from "node:test";
import assert from "node:assert/strict";
import { existsSync,readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { inventory } from "../../tools/reachability.mjs";
import { ROOT } from "../helpers.mjs";

test("진입점에서 닿지 않는 파일은 보관 해시 불일치로 보존한 목록만 남는다",()=>{
  const report=JSON.parse(readFileSync(join(ROOT,"tools/legacy-archive-audit.json"),"utf8"));
  const retained=report.files.filter(r=>r.decision==="retain"), removed=report.files.filter(r=>r.decision==="remove");
  assert.deepEqual(inventory().unreachable,retained.map(r=>r.path).sort());
  for(const r of retained){
    assert.equal(createHash("sha256").update(readFileSync(join(ROOT,r.path))).digest("hex"),r.currentSha256,r.path);
    assert.notEqual(r.currentSha256,r.archiveSha256);
  }
  for(const r of removed){
    assert.equal(r.currentSha256,r.archiveSha256);
    assert.equal(existsSync(join(ROOT,r.path)),false,r.path);
  }
});
