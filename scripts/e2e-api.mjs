import pg from "pg";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, openSync } from "node:fs";
mkdirSync(".runtime", { recursive: true });
const client = new pg.Client({
  host: "127.0.0.1",
  port: 55432,
  user: "postgres",
  password: "postgres",
  database: "postgres",
});
await client.connect();
if (
  !(await client.query("SELECT 1 FROM pg_database WHERE datname='simbly_e2e'"))
    .rowCount
)
  await client.query("CREATE DATABASE simbly_e2e");
await client.end();
const log = openSync(".runtime/e2e-api.log", "a");
let restart = false,
  stopping = false,
  child;
function launch() {
  child = spawn(
    "bash",
    ["scripts/java.sh", "-jar", "apps/api/target/simbly-api-0.1.0.jar"],
    {
      env: {
        ...process.env,
        SIMBLY_PROFILE: "test",
        PORT: "18761",
        DATABASE_URL: "jdbc:postgresql://127.0.0.1:55432/simbly_e2e",
        LOGGING_LEVEL_ROOT: "INFO",
        LOGGING_LEVEL_ORG_SPRINGFRAMEWORK: "INFO",
        DEBUG: "false",
      },
      stdio: ["ignore", log, log],
    },
  );
  writeFileSync(".runtime/e2e-api.pid", String(child.pid));
  child.on("exit", (code) => {
    if (restart && !stopping) {
      restart = false;
      launch();
    } else process.exit(code || 0);
  });
}
writeFileSync(".runtime/e2e-supervisor.pid", String(process.pid));
process.on("SIGUSR2", () => {
  if (!stopping) {
    restart = true;
    child.kill("SIGTERM");
  }
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopping = true;
    child.kill("SIGTERM");
  });
launch();
