import { spawnSync } from "node:child_process";
const action = process.argv[2];
if (!["migrate", "seed"].includes(action))
  throw new Error("Use migrate or seed");
// Both are idempotent and deliberately run together so catalog cannot be partly initialized.
const result = spawnSync(
  "bash",
  [
    "scripts/maven.sh",
    "-f",
    "apps/api/pom.xml",
    "compile",
    "exec:java",
    "-Dexec.mainClass=dev.simbly.DatabaseCommand",
  ],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
