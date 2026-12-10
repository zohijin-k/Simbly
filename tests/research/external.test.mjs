// Explicit external research verification. Missing original archives or real tools
// cause failure, never a skipped/pass result. This command is not part of CI.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { ROOT, readJson, verifyFileHashes } from "../helpers.mjs";
import { RESEARCH_TOOL_DIR } from "../../research/tools/external-toolchain.mjs";
import { verifyKitConstruction, verifyBlenderStepStatus } from "./research-test-support.mjs";

const baseline=readJson("research/validation/PRESERVATION_BASELINE.json");
function requireFiles(paths){
  const missing=paths.filter(p=>!existsSync(join(ROOT,p)));
  assert.deepEqual(missing,[],`실물 연구 검증에 필요한 파일 없음: ${missing.join(", ")}`);
}
test("외부 실물 v2 결과 ZIP 원본 SHA256",()=>verifyFileHashes(Object.entries(baseline.preservedFiles).filter(([p])=>p.endsWith(".zip"))));
test("외부 실물 rc.1–rc.3 출시 압축본 SHA256",()=>verifyFileHashes(Object.entries(baseline.archives)));
test("실제 TypeScript 실행: 기존 DEV-1 결과 해시와 비교", {timeout:60000}, async()=>{
  requireFiles([`${RESEARCH_TOOL_DIR}/typescript/bin/tsc`,`${RESEARCH_TOOL_DIR}/@types/node/package.json`,"research/results/dev1-evaluation.json"]);
  const {runDevJob,verifyFixture,toolVersions}=await import("../../research/measure/dev-harness.mjs");
  const pinned=readJson("research/workload-kit/protocol/WK-1.protocol.json").workloads.find(w=>w.id==="tsc");
  const actual=toolVersions();
  assert.equal(actual.typescript,pinned.typescript,"registered TypeScript version");
  assert.equal(actual.typesNode,pinned.typesNode,"registered @types/node version");
  verifyFixture();
  const events=[];
  const r=await runDevJob("full","default",{onEvent:e=>events.push(e.type)});
  assert.equal(r.exitCode,0,r.log.slice(0,300));
  assert.deepEqual([events[0],events.at(-1)],["start","exit"]);
  assert.ok(r.phases.length===6&&r.phases.at(-1).end>=r.phases.at(-2).end);
  assert.ok(r.diagnostics["Total time"]>0,"real tsc reported its own timers");
  const ev=readJson("research/results/dev1-evaluation.json");
  if(ev.D2?.perScenario?.full?.outputSha256)
    assert.equal(r.output.sha256,ev.D2.perScenario.full.outputSha256,"same input → recorded output hash");
});
test("실제 TypeScript 포함 Windows 키트 구축과 자기 검사 (실측 근거 아님)", {timeout:120000}, async()=>{
  requireFiles([`${RESEARCH_TOOL_DIR}/typescript/bin/tsc`,`${RESEARCH_TOOL_DIR}/typescript/lib/_tsc.js`,`${RESEARCH_TOOL_DIR}/@types/node/package.json`,`${RESEARCH_TOOL_DIR}/undici-types/package.json`]);
  assert.ok(!existsSync(join(ROOT,"research/results/.measuring")),"실제 측정이 진행 중입니다. 연구 검증을 중지합니다.");
  const d=mkdtempSync(join(tmpdir(),"simbly-research-kit-"));
  try{
    const {r}=await verifyKitConstruction(ROOT,d,{real:true});
    const out=join(d,"smoke-test");
    const run=spawnSync(process.execPath,["node/wk-run.mjs","run","--protocol","protocol/WK-smoke.json","--out",out,"--blender","--allow-battery"],{cwd:r.out,encoding:"utf8",timeout:90000,env:{...process.env,SIMBLY_BLENDER:"",HOME:d}});
    assert.equal(run.status,0,run.stdout+run.stderr);
    const {validateResultDir}=await import(pathToFileURL(join(r.out,"node/validate-result.mjs")).href);
    const rep=validateResultDir(out,{protocolPath:join(r.out,"protocol/WK-smoke.json")});
    assert.ok(rep.ok,rep.errors.join("\n"));
    const st=Object.fromEntries(rep.summary.workloads.map(w=>[w.workload,w.status]));
    assert.equal(st.tsc,"complete");assert.equal(st.tiles,"complete");assert.equal(st.blender,"not-installed");
    const tscRec=JSON.parse(readFileSync(join(out,"workload-tsc.json"),"utf8"));
    assert.equal(tscRec.evidence,false);assert.equal(tscRec.runs[0].exitCode,0);assert.equal(tscRec.runs[0].diagnostics.Files,200);
    const env=JSON.parse(readFileSync(join(out,"environment.json"),"utf8"));
    assert.ok(env.needsInstall.every(n=>n.what.startsWith("Blender")||n.what.startsWith("portable Node")));
    const all=readdirSync(out).filter(f=>/\.(json|txt)$/.test(f)).map(f=>readFileSync(join(out,f),"utf8")).join("\n");
    assert.ok(!all.includes(process.env.HOME),"home path must not appear in results");
    const again=spawnSync(process.execPath,["node/wk-run.mjs","run","--protocol","protocol/WK-smoke.json","--out",out],{cwd:r.out,encoding:"utf8"});
    assert.equal(again.status,2,"attempt folders are never overwritten");
    await verifyBlenderStepStatus(r.out);
  }finally{rmSync(d,{recursive:true,force:true});}
});
