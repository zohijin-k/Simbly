// Test-only executable. Not TypeScript, not a performance measurement.
// It exercises the real harness's process, output-hash, diagnostics and lifecycle code.
const assert = require("node:assert/strict");
const { mkdirSync, writeFileSync } = require("node:fs");
assert.deepEqual(process.argv.slice(2), ["-p", "tsconfig.json", "--extendedDiagnostics", "--pretty", "false"]);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/fixture.js", "export const fixture = 42;\n");
console.log("Files: 1\nProgram time: 0.001s\nBind time: 0.001s\nCheck time: 0.001s\nEmit time: 0.001s\nTotal time: 0.004s");
