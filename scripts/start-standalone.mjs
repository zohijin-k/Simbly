import { cpSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
const dist = resolve("apps/web", process.env.SIMBLY_NEXT_DIR || ".next"),
  root = resolve(dist, "standalone/apps/web");
if (!existsSync(root + "/server.js"))
  throw Error("Build the standalone frontend first");
cpSync(
  dist + "/static",
  root + "/" + (process.env.SIMBLY_NEXT_DIR || ".next") + "/static",
  { recursive: true },
);
const child = spawn(process.execPath, [root + "/server.js"], {
  stdio: "inherit",
  env: {
    ...process.env,
    HOSTNAME: "127.0.0.1",
    PORT: process.env.PORT || "3000",
  },
});
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code || 0));
