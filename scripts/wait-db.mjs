import pg from "pg";
let ready = false;
for (let i = 0; i < 60; i++) {
  const client = new pg.Client({
    host: "127.0.0.1",
    port: 55432,
    user: "postgres",
    password: "postgres",
    database: "postgres",
    connectionTimeoutMillis: 500,
  });
  try {
    await client.connect();
    ready = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 500));
  } finally {
    await client.end().catch(() => {});
  }
}
if (!ready) throw new Error("PostgreSQL readiness timeout");
console.log("PostgreSQL ready");
