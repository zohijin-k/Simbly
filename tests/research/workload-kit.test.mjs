// v3 Windows workload kit: protocol, job equivalence with the Mac harness, kit build (temp dir), a short smoke run of the
// runner result processing with fixed test data (not evidence). Real tool/kit runs: npm run test:research.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, readFileSync, mkdirSync, writeFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ROOT, readJson } from "../helpers.mjs";
import { RESEARCH_TOOL_DIR } from "../../research/tools/external-toolchain.mjs";
import { fixedKitSource, verifyKitConstruction, verifyBlenderStepStatus } from "./research-test-support.mjs";

const WK = join(ROOT, "research/workload-kit");
const measuring = () => existsSync(join(ROOT, "research/results/.measuring")) && "registered measurement running (research/results/.measuring)";
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-wk-test-"));

test("WK-1 draft is preserved; the final protocol is registered before any R2 result and keeps the draft's jobs", () => {
  const draft = readJson("research/workload-kit/protocol/WK-1.protocol.draft.json");
  assert.equal(draft.status, "draft", "the Phase 4 draft stays a draft");
  const p = readJson("research/workload-kit/protocol/WK-1.protocol.json");
  assert.equal(p.status, "final");
  const reg = readJson("research/workload-kit/protocol/WK-1.REGISTRATION.json");
  assert.equal(reg.sha256, sha(join(WK, "protocol/WK-1.protocol.json")), "registered file unchanged since registration");
  assert.ok(Date.parse(reg.registeredAt) <= Date.now());
  assert.ok(!existsSync(join(ROOT, "research/data/measurements/r2-wk1")), "no R2 result imported yet");
  for (const id of ["tsc", "tiles"]) assert.deepEqual(p.workloads.find((w) => w.id === id), draft.workloads.find((w) => w.id === id), `${id} job unchanged from the draft`);
  assert.equal(p.workloads.find((w) => w.id === "blender").blender.version, "4.5.17");
  assert.equal(p.criteria.W6.pass, "PSNR >= 40 dB AND meanAbsDiff <= 1.0 (8-bit levels) for the preset");
  assert.match(p.deviceUnderTest.declared.topology, /10 physical cores \/ 12 logical/);
  const byId = Object.fromEntries(p.workloads.map((w) => [w.id, w]));
  assert.deepEqual(Object.keys(byId), ["tsc", "tiles", "blender"]);
  assert.equal(byId.tsc.fixtureSha256, readJson("research/workloads/dev-tsc/manifest.json").fixtureSha256);
  assert.equal(byId.tsc.profile, "default");
  assert.ok(byId.tsc.notComparable["ecore-clamp"]);
  assert.deepEqual(byId.tsc.background, [0, 4]);
  const evp = readJson("research/validation/EVP-2.protocol.json").measurement;
  assert.equal(byId.tiles.units.tile.iterations, evp.units.tile.iterations);
  assert.equal(byId.tiles.expectedChecksums.tile, evp.expectedTileChecksum);
  for (const sc of byId.tiles.scenarios) {
    const ref = evp.scenarios.find((s) => s.id === sc.id);
    assert.deepEqual({ pool: sc.pool, background: sc.background ?? [] }, { pool: ref.pool, background: ref.background ?? [] }, sc.id);
  }
  assert.equal(byId.blender.optional, true);
  assert.equal(byId.blender.sceneSha256, readJson("research/workloads/blender-scene/manifest.json").sceneSha256);
  assert.equal(p.runtime.node, "v26.13.1");
  const smoke = readJson("research/workload-kit/protocol/WK-smoke.json");
  assert.equal(smoke.evidence, false);
});

test("kit TypeScript harness defines the same job as research/measure/dev-harness.mjs", async () => {
  const kit = await import(pathToFileURL(join(WK, "kit/node/tsc-harness.mjs")).href);
  const mac = await import("../../research/measure/dev-harness.mjs");
  assert.deepEqual(kit.DEV_SCENARIOS, mac.DEV_SCENARIOS);
  for (const s of Object.values(mac.DEV_SCENARIOS)) {
    const a = kit.tsconfigFor(s, "X"),
      b = mac.tsconfigFor(s);
    b.compilerOptions.typeRoots = ["X"];
    assert.deepEqual(a, b);
  }
  const text = "Files:  200\nProgram time:  0.18s\nBind time:  0.08s\nCheck time:  0.17s\nEmit time:  0.05s\nTotal time:  0.48s\n";
  assert.deepEqual(kit.parseDiagnostics(text), mac.parseDiagnostics(text));
  assert.deepEqual(kit.phasesFrom(kit.parseDiagnostics(text), 0.6, 0.59), mac.phasesFrom(mac.parseDiagnostics(text), 0.6, 0.59));
  assert.equal(kit.COMMAND, "node node_modules/typescript/bin/tsc -p tsconfig.json --extendedDiagnostics --pretty false");
});

test("고정 자료로 실제 kit 구성·해시·라이선스 복사·덮어쓰기 거부·tsc 결과 처리를 검사한다", { timeout:120000 }, async () => {
  assert.ok(!measuring(), "실제 측정이 진행 중이면 테스트를 실행하지 마세요");
  const d=tmp();
  try{
    const source=join(d,"source"), dist=join(d,"dist");
    mkdirSync(source);
    fixedKitSource(source);
    const {r,kitTsc}=await verifyKitConstruction(source,dist);
    const result=await kitTsc.runDevJob("full",{timeoutMs:10000});
    assert.equal(result.exitCode,0,result.log);
    assert.equal(result.diagnostics.Files,1,"고정 실행 자료이며 실제 컴파일 아님");
    assert.equal(result.output.sha256,"c833c9021b6fef007f01f3362947b920652948683e21aef6c7e06f24e27bada3");
    await verifyBlenderStepStatus(r.out);
  }finally{rmSync(d,{recursive:true,force:true});}
});

test("실제 kit 계획 함수는 고정 자료의 잘못된 TypeScript 버전을 거부한다",async()=>{
  const d=tmp();
  try{
    const root=fixedKitSource(d);
    const packageFile=join(root,RESEARCH_TOOL_DIR,"typescript/package.json");
    const meta=JSON.parse(readFileSync(packageFile,"utf8"));
    writeFileSync(packageFile,JSON.stringify({...meta,version:"0.0.0"}));
    const {planKit}=await import("../../research/workload-kit/build-kit.mjs");
    assert.throws(()=>planKit({sourceRoot:root}),/typescript is 0.0.0/);
  }finally{rmSync(d,{recursive:true,force:true});}
});


test("고정 도구 자료는 임시 폴더 밖의 연구 도구를 변경하지 않는다", () => {
  const d = tmp();
  try {
    fixedKitSource(d);
    assert.equal(realpathSync(join(d, RESEARCH_TOOL_DIR)),
      join(realpathSync(d), RESEARCH_TOOL_DIR));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
