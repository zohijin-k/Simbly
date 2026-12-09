import pg from "pg";
import { readFileSync, writeFileSync, renameSync, chmodSync } from "node:fs";
import { createHash } from "node:crypto";
export const tables = [
  "data_sources",
  "component_skus",
  "component_versions",
  "component_specifications",
  "price_observations",
  "builds",
  "build_branches",
  "build_revisions",
  "revision_components",
  "revision_workspaces",
  "catalog_imports",
  "component_owners",
  "build_shares",
  "optimization_quotas",
];
const [action, file] = process.argv.slice(2);
if (
  !["backup", "restore"].includes(action) ||
  !file ||
  !process.env.SIMBLY_RECOVERY_DATABASE_URL
)
  throw Error(
    "Use backup|restore FILE with explicit SIMBLY_RECOVERY_DATABASE_URL (never logged). Restore requires a migrated empty target.",
  );
const db = new pg.Client({
  connectionString: process.env.SIMBLY_RECOVERY_DATABASE_URL,
});
await db.connect();
const hash = (x) => createHash("sha256").update(x).digest("hex");
try {
  if (action === "backup") {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const migrations = (
      await db.query(
        "SELECT version,checksum,success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank",
      )
    ).rows;
    const data = {};
    for (const table of tables)
      data[table] = (
        await db.query(`SELECT row_to_json(t) AS row FROM ${table} t`)
      ).rows.map((x) => x.row);
    const payload = JSON.stringify({
      schemaVersion: "1.0.0",
      createdAt: new Date().toISOString(),
      migrations,
      tables: data,
    });
    await db.query("COMMIT");
    writeFileSync(file + ".tmp", payload, { mode: 0o600 });
    chmodSync(file + ".tmp", 0o600);
    renameSync(file + ".tmp", file);
    writeFileSync(file + ".sha256", hash(payload) + "\n", { mode: 0o600 });
    console.log(
      JSON.stringify({
        action,
        sha256: hash(payload),
        tables: tables.length,
        rows: Object.values(data).reduce((n, x) => n + x.length, 0),
      }),
    );
  } else {
    const raw = readFileSync(file);
    if (hash(raw) !== readFileSync(file + ".sha256", "utf8").trim())
      throw Error("Backup checksum mismatch");
    const backup = JSON.parse(raw);
    if (
      backup.schemaVersion !== "1.0.0" ||
      Object.keys(backup.tables).join(",") !== tables.join(",")
    )
      throw Error("Unsupported backup schema");
    await db.query("BEGIN");
    await db.query("SET CONSTRAINTS ALL DEFERRED");
    const migrations = (
      await db.query(
        "SELECT version,checksum,success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank",
      )
    ).rows;
    if (JSON.stringify(migrations) !== JSON.stringify(backup.migrations))
      throw Error("Migration checksums differ");
    for (const table of tables) {
      if (
        Number(
          (await db.query(`SELECT count(*) AS count FROM ${table}`)).rows[0]
            .count,
        ) !== 0
      )
        throw Error("Restore refuses a nonempty target");
    }
    for (const table of tables) {
      if (!Array.isArray(backup.tables[table]))
        throw Error("Invalid backup table");
      await db.query(
        `INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table},$1::json)`,
        [JSON.stringify(backup.tables[table])],
      );
    }
    await db.query("COMMIT");
    console.log(
      JSON.stringify({ action, tables: tables.length, verifiedCommit: true }),
    );
  }
} catch (e) {
  await db.query("ROLLBACK").catch(() => {});
  throw Error(
    e.message?.startsWith("Backup") ||
      e.message?.startsWith("Restore") ||
      e.message?.startsWith("Migration")
      ? e.message
      : "Recovery failed; source data left unchanged",
  );
} finally {
  await db.end();
}
