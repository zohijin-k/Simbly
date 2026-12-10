#!/usr/bin/env node
// Local static server for the Simbly 3.0 prototype. Loopback only, allowlisted paths only.
//   node server.mjs [--port 4317]
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname } from "node:path";

const ROOT = dirname(fileURLToPath(import.meta.url));
let devBusy = false;

/**
 * Local "run on this device": the fixed DEV-1 job (real tsc on the frozen fixture), default profile only.
 * Inputs are enum-validated; no user-controlled command, path or argument reaches the child process.
 * Streams NDJSON events. One run at a time (409 while busy).
 */
async function devRun(req, res, url) {
  const { DEV_SCENARIOS, runDevJob, verifyFixture, toolVersions, startBackgroundLoad } = await import("./research/measure/dev-harness.mjs");
  const scenario = url.searchParams.get("scenario") ?? "full";
  const background = Number(url.searchParams.get("background") ?? 0);
  if (!DEV_SCENARIOS[scenario] || ![0, 4].includes(background)) return res.writeHead(400, { "Content-Type": "text/plain" }).end("unsupported condition");
  if (devBusy) return res.writeHead(409, { "Content-Type": "text/plain" }).end("a run is already in progress");
  devBusy = true;
  res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  const send = (o) => res.write(JSON.stringify(o) + "\n");
  let bg = null;
  try {
    const manifest = verifyFixture();
    send({ type: "prepare", scenario, background });
    bg = await startBackgroundLoad(background);
    const r = await runDevJob(scenario, "default", { onEvent: (e) => send(e) });
    await bg.stop();
    bg = null;
    const { log, ...rest } = r;
    send({ type: "result", record: { ...rest, log, background, fixtureSha256: manifest.fixtureSha256, ...toolVersions(), class: "Measured", scope: "이 기기 · 1회 실행 · 로컬 서버에서 실제 tsc 실행" } });
  } catch (e) {
    send({ type: "error", message: String(e.message ?? e).slice(0, 300) });
  } finally {
    await bg?.stop().catch(() => {});
    devBusy = false;
    res.end();
  }
}
const argPort = process.argv.indexOf("--port");
const PORT = Number(argPort > 0 ? process.argv[argPort + 1] : process.env.SIMBLY_V3_PORT ?? 4317);
const HOST = "127.0.0.1";

// Only these prefixes/files are served. Everything else in the repository stays private.
const ALLOW = ["web/", "engine/", "data/", "research/index.html", "research/web/", "research/engine/", "research/data/", "research/lab/measure/kernels.mjs"];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".avif": "image/avif", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".wasm": "application/wasm" };

export function resolvePath(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p === "/" || p === "" || p === "/v3/web" || p === "/v3/web/") return { redirect: "/web/" };
  if (p === "/web" || p === "/research") return { redirect: p + "/" };
  // Frozen evidence keeps old output image paths; local research can still
  // read the same bytes. Vercel continues to exclude raw measurements.
  if (p.startsWith("/v3/data/measurements/")) p = "/research/data/measurements/" + p.slice("/v3/data/measurements/".length);
  if (p.endsWith("/")) p += "index.html";
  const rel = normalize(p).replace(/^[/\\]+/, "").split("\\").join("/");
  if (rel.includes("..") || !ALLOW.some((a) => (a.endsWith("/") ? rel.startsWith(a) : rel === a))) return { status: 404 };
  return { file: join(ROOT, rel) };
}

export function startServer(port = PORT) {
  const server = createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (["/v3/api/dev/run", "/research/api/dev/run"].includes(url.pathname) && req.method === "GET") return devRun(req, res, url);
    if (["/v3/api/status", "/research/api/status"].includes(url.pathname)) return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ liveDev: true, busy: devBusy }));
    const r = resolvePath(req.url ?? "/");
    if (r.redirect) return res.writeHead(302, { Location: r.redirect + url.search }).end();
    if (r.status) return res.writeHead(r.status, { "Content-Type": "text/plain" }).end("Not found");
    try {
      const st = await stat(r.file);
      if (!st.isFile()) throw Error("not a file");
      const body = await readFile(r.file);
      res.writeHead(200, {
        "Content-Type": TYPES[extname(r.file)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    }
  });
  return new Promise((resolve) => server.listen(port, HOST, () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await startServer();
  console.log(`Simbly 3.0 prototype: http://${HOST}:${PORT}/  (Ctrl+C to stop)`);
}
