// Consolidate independently captured viewport partitions without re-rendering or
// altering the immutable PNG/style objects. Only a complete set can be frozen.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BASELINE_COMMIT, verifyBaseline, verifyBaselineSource } from "./css-baseline.mjs";

export const VIEWPORTS = ["1494-light", "1280-dark", "768-light", "390-light", "390-dark", "320-light"];
export function mergeBaseline(output, partitions) {
  verifyBaselineSource();
  assert.ok(!existsSync(join(output,"manifest.json")),"고정된 기준을 덮어쓸 수 없습니다.");
  const manifests=partitions.map(dir=>({dir,m:JSON.parse(readFileSync(join(dir,"manifest.json"),"utf8"))}));
  const samples=[], parts=[], auditReports=[];
  const first=manifests[0].m;
  for(const {dir,m} of manifests){
    assert.equal(m.source,BASELINE_COMMIT);assert.equal(m.errors.length,0);
    assert.deepEqual(m.browser,first.browser);assert.deepEqual(m.environment,first.environment);assert.deepEqual(m.captureEnvironment,first.captureEnvironment);
    assert.ok(VIEWPORTS.includes(m.viewportFilter));
    assert.ok(m.samples.every(s=>`${s.viewport[0]}-${s.theme}`===m.viewportFilter));
    parts.push({viewport:m.viewportFilter,legacy:m.legacyStates,rare:m.additionalStates,audit:m.audit});
    for(const sample of m.samples){
      const snap=JSON.parse(brotliDecompressSync(readFileSync(join(dir,"objects",sample.styles.object))));
      samples.push({...sample,scrollbarGutter:sample.viewport[0]-snap.rows[0].rect[2]});
    }
    const rawAudit=JSON.parse(readFileSync(dir+"-audit.json","utf8"));
    assert.deepEqual(rawAudit.summary,m.audit);assert.equal(rawAudit.summary.samples,m.states);
    auditReports.push(rawAudit);
  }
  assert.equal(new Set(samples.map(s=>s.id)).size,samples.length);
  let rareStates, legacyStates;
  for(const v of VIEWPORTS){
    const rows=samples.filter(s=>`${s.viewport[0]}-${s.theme}`===v);
    const legacy=rows.filter(s=>s.coverage==="legacy");
    assert.equal(legacy.length,130,`${v}: 기존 상태 누락`);
    const rare=rows.filter(s=>s.coverage==="rare");
    assert.equal(rare.length,33,`${v}: 드문 상태 누락`);
    const keys=rows=>rows.map(s=>`${s.route}|${s.state}`);
    legacyStates??=keys(legacy);assert.deepEqual(keys(legacy),legacyStates,`${v}: 기존 상태 순서 불일치`);
    rareStates??=keys(rare);assert.deepEqual(keys(rare),rareStates,`${v}: 드문 상태 순서 불일치`);
  }
  mkdirSync(join(output,"objects"),{recursive:true});
  for(const {dir,m} of manifests)for(const s of m.samples)for(const o of [s.screenshot,s.styles]){
    const dest=join(output,"objects",o.object);if(!existsSync(dest))copyFileSync(join(dir,"objects",o.object),dest);
  }
  const css=[...readFileSync("web/index.html","utf8").matchAll(/<link rel="stylesheet" href="([^?\"]+)(?:\?[^\"]*)?"/g)].map(m=>({file:basename(m[1]),bytes:statSync(join("web",m[1])).size}));
  const pairs=new Map(), unmatched=new Map(auditReports[0].unmatched.map(x=>[x.id,x]));
  for(const r of auditReports){
    assert.equal(r.structureSha256,auditReports[0].structureSha256);assert.equal(r.markupSha256,auditReports[0].markupSha256);
    const missed=new Set(r.unmatched.map(x=>x.id));for(const id of unmatched.keys())if(!missed.has(id))unmatched.delete(id);
    for(const p of r.pairs){const id=p.a+"|"+p.b;const existing=pairs.get(id);if(existing)existing.properties=[...new Set([...existing.properties,...p.properties])].sort();else pairs.set(id,{...p});}
  }
  const expandedAudit={states:samples.length,overlapPairs:pairs.size,crossFilePairs:[...pairs.values()].filter(p=>p.crossFile).length,unmatchedSelectors:unmatched.size,unmatchedUnique:new Set([...unmatched.values()].map(x=>x.selector)).size,roleMethod:"역할은 상태별 렌더 영역의 전체 결합이 필요하므로 기존 780개 감사 수치를 별도로 유지한다.",historical:JSON.parse(readFileSync("tools/CSS_AUDIT.json","utf8")).summary};
  writeFileSync(join(output,"coverage-audit.json"),JSON.stringify({summary:expandedAudit,pairs:[...pairs.values()],unmatched:[...unmatched.values()]},null,2)+"\n");
  const manifest={schema:first.schema,source:BASELINE_COMMIT,browser:first.browser,environment:first.environment,...(first.captureEnvironment?{captureEnvironment:first.captureEnvironment}:{}),screenshot:first.screenshot,
    clock:"2026-12-10T00:00:00Z install, pause at 00:10:00Z; 200ms per open, 32ms per sample; explicit playback advancement",
    states:samples.length,legacyStates:780,additionalStates:samples.length-780,viewportFilter:null,errors:[],
    firstScreenCSS:{files:css.length,bytes:css.reduce((n,f)=>n+f.bytes,0),resources:css,method:"web/index.html stylesheet links, raw response source bytes"},
    scrollbarGutters:Object.fromEntries([...new Set(samples.map(s=>s.scrollbarGutter))].map(g=>[g,samples.filter(s=>s.scrollbarGutter===g).length])),
    partitions:parts,expandedAudit,samples};
  writeFileSync(join(output,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
  return verifyBaseline(output);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [output,...partitions]=process.argv.slice(2);
  assert.ok(output&&partitions.length,"사용법: node tools/css-baseline-merge.mjs 기준폴더 캡처폴더...");
  console.log(mergeBaseline(resolve(output),partitions.map(p=>resolve(p))));
}
