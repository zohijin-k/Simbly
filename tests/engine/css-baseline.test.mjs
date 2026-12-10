import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { BASELINE_COMMIT } from "../../tools/css-baseline.mjs";
import { VIEWPORTS } from "../../tools/css-baseline-merge.mjs";
import { ROOT } from "../helpers.mjs";

// Only the frozen hash inventory is tracked. Local/CI artifact integrity is
// separately checked with `node tools/css-baseline.mjs .runtime/css-baseline`.
test("CSS 전면 재작성 정답: 고정 커밋, 모든 상태 및 이미지·스타일 객체 보존",()=>{
  const dir=join(ROOT,"tests/css-baseline");
  const frozen={
    "manifest.json":"e6e62b36c8538c934926975c4af0ae0f65f158c61bbb22d7cacf229a4c09f5af",
  };
  for(const [name,hash] of Object.entries(frozen))assert.equal(createHash("sha256").update(readFileSync(join(dir,name))).digest("hex"),hash,`${name}: 고정 기준 변경 금지`);
  const m=JSON.parse(readFileSync(join(dir,"manifest.json"),"utf8"));
  assert.equal(m.source,BASELINE_COMMIT);assert.equal(m.legacyStates,780);
  assert.equal(m.states,m.samples.length);assert.equal(m.errors.length,0);
  assert.equal(new Set(m.samples.map(s=>s.id)).size,m.states);
  assert.equal(m.additionalStates,198);assert.equal(m.states,978);
  assert.equal(m.additionalStates,m.states-780);
  assert.deepEqual(m.scrollbarGutters,{"15":978});
  assert.equal(m.captureEnvironment.scrollbarGutter,15);
  assert.equal(m.captureEnvironment.deviceScaleFactor,1);
  assert.equal(m.captureEnvironment.visualViewportScale,1);
  assert.equal(m.captureEnvironment.chromium,m.browser.version);
  assert.equal(m.captureEnvironment.playwright,m.browser.playwright);
  assert.ok(m.captureEnvironment.osVersion);
  assert.equal(m.captureEnvironment.animationPolicy,"finite-end-infinite-zero");
  assert.match(m.visibilitySha256,/^[a-f0-9]{64}$/);
  assert.ok(m.samples.every(s=>s.scrollbarGutter===15));
  assert.equal(m.firstScreenCSS.files,10);assert.equal(m.firstScreenCSS.bytes,273259);
  for(const viewport of VIEWPORTS){
    const rows=m.samples.filter(s=>`${s.viewport[0]}-${s.theme}`===viewport);
    assert.equal(rows.filter(s=>s.coverage==="legacy").length,130);
    assert.equal(rows.filter(s=>s.coverage==="rare").length,m.additionalStates/VIEWPORTS.length);
    assert.ok(rows.some(s=>s.reducedMotion===false));
    assert.ok(rows.some(s=>s.state==="rare-pilot-score"));
    assert.ok(rows.some(s=>s.state==="rare-copy-refused"));
  }
  const checked=new Map();
  for(const row of m.samples)for(const file of [row.screenshot,row.styles]){
    assert.match(file.object,/^[a-f0-9]{64}\.(png|json\.br)$/);
    assert.equal(file.object.split(".")[0],file.sha256);assert.ok(file.bytes>0);
    if(checked.has(file.object))assert.deepEqual(file,checked.get(file.object));else checked.set(file.object,file);
    if(file.rawSha256){assert.match(file.rawSha256,/^[a-f0-9]{64}$/);assert.ok(file.rawBytes>0);}
  }
  assert.equal(checked.size,1573);
  // No baseline payloads may be accidentally staged, even if locally generated.
  assert.deepEqual(readdirSync(dir).sort(),["README.md","manifest.json"]);
});
