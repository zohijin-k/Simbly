import { RESEARCH_TOOL_DIR } from "../../research/tools/external-toolchain.mjs";
// Shared assertions for fixed-data and real external research checks.
// Fixture roots are temporary; the actual registered files are never changed.
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, symlinkSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ROOT } from "../helpers.mjs";
import { buildKit, KIT_VERSION } from "../../research/workload-kit/build-kit.mjs";

export const hash = p => createHash("sha256").update(readFileSync(p)).digest("hex");
export function fixedKitSource(root) {
  // Preserve the actual repository workloads, hash manifest, protocol and runner.
  mkdirSync(join(root, "research"), { recursive: true });
  for (const dir of ["workload-kit", "lab", "measure", "workloads"])
    symlinkSync(join(ROOT, "research", dir), join(root, "research", dir), "dir");
  for (const dir of ["engine", "data"])
    symlinkSync(join(ROOT, dir), join(root, dir), "dir");
  const fixtures=join(ROOT,"tests/fixtures/research");
  const versions=JSON.parse(readFileSync(join(fixtures,"tool-versions.json"),"utf8"));
  for(const [name,metadata] of Object.entries(versions)){
    const packageRoot=join(root,RESEARCH_TOOL_DIR,name);
    mkdirSync(packageRoot,{recursive:true});
    writeFileSync(join(packageRoot,"package.json"),JSON.stringify({name,...metadata}));
  }
  const fakeFiles=[
    "typescript/lib/_tsc.js","typescript/LICENSE.txt","typescript/ThirdPartyNoticeText.txt",
    "@types/node/LICENSE","undici-types/LICENSE",
  ];
  for(const file of fakeFiles){
    const p=join(root,RESEARCH_TOOL_DIR,file);mkdirSync(dirname(p),{recursive:true});
    writeFileSync(p,"TEST FIXTURE ONLY - NOT THE REAL THIRD PARTY PACKAGE\n");
  }
  mkdirSync(join(root,RESEARCH_TOOL_DIR,"typescript/bin"),{recursive:true});
  copyFileSync(join(fixtures,"tsc.cjs"),join(root,RESEARCH_TOOL_DIR,"typescript/bin/tsc"));
  return root;
}
export function verifyKitArchive(dist,{minBytes=0}={}){
  const want=readFileSync(dist+".zip.sha256","utf8").split(/\s+/)[0];
  assert.equal(hash(dist+".zip"),want);
  const km=JSON.parse(readFileSync(join(dist,"KIT_MANIFEST.json"),"utf8"));
  for(const f of km.files)assert.equal(hash(join(dist,f.path)),f.sha256,f.path);
  assert.ok(statSync(dist+".zip").size>minBytes);
}
export async function verifyKitConstruction(sourceRoot,distDir,{real=false}={}){
  const r=buildKit({sourceRoot,distDir,zip:true,log:()=>{}});
  assert.equal(r.out,join(distDir,KIT_VERSION));
  const km=JSON.parse(readFileSync(join(r.out,"KIT_MANIFEST.json"),"utf8"));
  assert.equal(km.kitVersion,KIT_VERSION);
  assert.equal(km.status,"prepared on the Mac; not run on Windows");
  for(const f of km.files)assert.equal(hash(join(r.out,f.path)),f.sha256,f.path);
  const sums=readFileSync(join(r.out,"SHA256SUMS"),"utf8").trim().split("\n");
  assert.equal(sums.length,km.files.length+1);
  for(const [k,src] of [
    ["node/worker.mjs","research/lab/measure/worker.mjs"],
    ["node/kernels.mjs","research/lab/measure/kernels.mjs"],
    ["node/harness-lib.mjs","research/lab/measure/harness-lib.mjs"],
    ["blender/adapter.mjs","research/measure/blender/adapter.mjs"],
    ["tools/node_modules/typescript/lib/_tsc.js",`${RESEARCH_TOOL_DIR}/typescript/lib/_tsc.js`],
  ])assert.equal(hash(join(r.out,k)),hash(join(sourceRoot,src)),k);
  for(const lic of [
    "tools/node_modules/typescript/LICENSE.txt","tools/node_modules/typescript/ThirdPartyNoticeText.txt",
    "tools/node_modules/@types/node/LICENSE","tools/node_modules/undici-types/LICENSE","THIRD_PARTY_NOTICES.txt",
  ])assert.ok(existsSync(join(r.out,lic)),lic);
  assert.throws(()=>buildKit({sourceRoot,distDir,zip:false,log:()=>{}}),/refusing to overwrite/);
  const kitTsc=await import(pathToFileURL(join(r.out,"node/tsc-harness.mjs")).href);
  assert.equal(kitTsc.fixtureSha256(),km.workloads.tsc.fixtureSha256);
  verifyKitArchive(r.out,{minBytes:real?1e6:0});
  return {r,km,kitTsc};
}
export async function verifyBlenderStepStatus(out){
  const {blenderStepStatus}=await import(pathToFileURL(join(out,"node/wk-run.mjs")).href);
  assert.equal(blenderStepStatus({requested:true,detection:{found:false}}).status,"not-installed");
  assert.equal(blenderStepStatus({requested:false,detection:{found:true,usable:true}}).status,"not-requested");
  assert.equal(blenderStepStatus({requested:true,detection:{found:true,usable:true,version:"4.5.17"},requiredVersion:"4.5.17"}).run,true);
  assert.equal(blenderStepStatus({requested:true,detection:{found:true,usable:true,version:"4.2.3"},requiredVersion:"4.5.17"}).status,"version-mismatch");
  assert.equal(blenderStepStatus({requested:true,detection:{found:true,usable:true,version:"4.5.17"},requiredVersion:"4.5.17"}).status,"pending"); // Eligible, but not executed yet.
}
