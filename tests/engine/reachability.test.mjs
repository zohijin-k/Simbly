import test from "node:test";
import assert from "node:assert/strict";
import { existsSync,readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { inventory } from "../../tools/reachability.mjs";
import { ROOT } from "../helpers.mjs";

test("미도달 파일은 0개이며 제거한 원본의 보관 해시가 일치한다",()=>{
  const report=JSON.parse(readFileSync(join(ROOT,"tools/legacy-archive-audit.json"),"utf8"));
  const retained=report.files.filter(r=>r.decision==="retain"), removed=report.files.filter(r=>r.decision==="remove");
  assert.deepEqual(inventory().unreachable,retained.map(r=>r.path).sort());
  assert.deepEqual(inventory().unreachable,[]);
  assert.deepEqual(report.latestRemoval.after.unreachable,[]);
  assert.match(report.archiveCommit,/^[0-9a-f]{40}$/);
  for(const r of retained){
    assert.equal(createHash("sha256").update(readFileSync(join(ROOT,r.path))).digest("hex"),r.currentSha256,r.path);
    assert.notEqual(r.currentSha256,r.archiveSha256);
  }
  for(const r of removed){
    assert.equal(r.currentSha256,r.archiveSha256);
    assert.equal(existsSync(join(ROOT,r.path)),false,r.path);
  }
});
