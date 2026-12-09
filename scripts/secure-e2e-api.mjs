import pg from "pg";
import { openSync, mkdirSync } from "node:fs";
mkdirSync(".runtime", { recursive: true });
const log = openSync(".runtime/secure-api.log", "w");
import { spawn } from "node:child_process";
const db = new pg.Client({
  host: "127.0.0.1",
  port: 55432,
  user: "postgres",
  password: "postgres",
  database: "postgres",
});
await db.connect();
const databaseName = "simbly_secure_" + process.pid;
await db.query("CREATE DATABASE " + databaseName);
await db.end();
const provider = spawn("node", ["scripts/oidc-test-provider.mjs"], {
  stdio: "inherit",
});
for (let i = 0; i < 80; i++) {
  try {
    await fetch("http://127.0.0.1:19761/.well-known/openid-configuration");
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}
const api = spawn(
  "bash",
  [
    "scripts/java.sh",
    "-jar",
    "apps/api/target/simbly-api-0.1.0.jar",
    "--simbly.security.enforced=true",
    "--simbly.fixtures.enabled=false",
    "--simbly.rate.requests-per-minute=1000",
  ],
  {
    stdio: ["ignore", log, log],
    env: {
      ...process.env,
      SIMBLY_PROFILE: "test",
      PORT: "19762",
      DATABASE_URL: "jdbc:postgresql://127.0.0.1:55432/" + databaseName,
      SIMBLY_PUBLIC_URL: "http://127.0.0.1:32761",
      SIMBLY_OIDC_ENABLED: "true",
      SIMBLY_OIDC_ISSUER: "http://127.0.0.1:19761",
      SIMBLY_OIDC_CLIENT_ID: "simbly-test",
      SIMBLY_OIDC_CLIENT_SECRET: "test-secret",
      LOGGING_LEVEL_ROOT: "INFO",
      LOGGING_LEVEL_ORG_SPRINGFRAMEWORK: "INFO",
      DEBUG: "false",
    },
  },
);
const stop = () => {
  api.kill("SIGTERM");
  provider.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
api.on("exit", (code) => {
  provider.kill("SIGTERM");
  process.exit(code || 0);
});
