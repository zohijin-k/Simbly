// Explicit external hardware and schema validation, not deterministic CI tests.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { writeSyntheticResult, XPLAT } from "./helpers.mjs";
import { RESEARCH_TOOL_DIR } from "../../../tools/external-toolchain.mjs";

const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "xplat-kit-"));

test("runner smoke run on this machine produces a valid, private result package", { timeout: 120000 }, () => {
  const d = tmp();
  try {
    const out = join(d, "smoke");
    // --allow-battery: the development Mac may be unplugged; recorded as a deviation.
    const r = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out, "--allow-battery"], {
      cwd: join(XPLAT, "kit"),
      encoding: "utf8",
    });
    assert.ok(r.status === 0, `exit ${r.status}\n${r.stdout}\n${r.stderr}`);
    const rep = validateResultDir(out, { protocolPath: join(XPLAT, "protocol", "xplat-smoke.json") });
    assert.ok(rep.ok, rep.errors.join("\n"));
    assert.equal(rep.summary.sessions[0].status, "complete");
    assert.equal(rep.summary.sessions[0].runs, 12);
    const md = JSON.parse(readFileSync(join(out, "metadata.json"), "utf8"));
    assert.equal(md.fields.runtime.value, process.version);
    assert.ok(md.fields.workloadVersion.value["harness-lib.mjs"]);
    const all = readdirSync(out).map((f) => readFileSync(join(out, f), "utf8")).join("\n");
    assert.ok(!all.includes(process.env.HOME), "home path must not appear");
    // Re-running into the same folder is refused (attempts are never overwritten).
    const again = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out], { cwd: join(XPLAT, "kit"), encoding: "utf8" });
    assert.equal(again.status, 2);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("smoke-run and synthetic files conform to the published JSON Schemas", { timeout: 120000 }, async () => {
  const root = new URL("../../../../", import.meta.url);
  const requireTool = createRequire(new URL(RESEARCH_TOOL_DIR + "/../package.json", root));
  let ajvPath, formatsPath;
  try {
    ajvPath = requireTool.resolve("ajv/dist/2020.js");
    formatsPath = requireTool.resolve("ajv-formats");
  } catch (error) {
    throw Error(`외부 JSON Schema 검사 도구가 없습니다 (${RESEARCH_TOOL_DIR}/ajv, ajv-formats): ${error.message}`);
  }
  const { default: Ajv2020 } = await import(pathToFileURL(ajvPath).href);
  const { default: addFormats } = await import(pathToFileURL(formatsPath).href);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const vMeta = ajv.compile(JSON.parse(readFileSync(join(XPLAT, "schemas", "hardware-metadata.schema.json"), "utf8")));
  const vMeas = ajv.compile(JSON.parse(readFileSync(join(XPLAT, "schemas", "measurement.schema.json"), "utf8")));
  const d = tmp();
  try {
    const out = join(d, "smoke");
    const r = spawnSync(process.execPath, ["node/xrun.mjs", "run", "--protocol", "protocol/xplat-smoke.json", "--out", out, "--allow-battery"], { cwd: join(XPLAT, "kit"), encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout);
    const syn = join(d, "syn");
    writeSyntheticResult(syn);
    for (const dir of [out, syn]) {
      const md = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
      assert.ok(vMeta(md), JSON.stringify(vMeta.errors));
      const s = JSON.parse(readFileSync(join(dir, "session-1.measurement.json"), "utf8"));
      assert.ok(vMeas(s), JSON.stringify(vMeas.errors));
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
