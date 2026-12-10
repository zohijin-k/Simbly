// Compare the current workspace with a Git revision using the real browser engines.
// No screenshot baseline is committed; the previous revision is extracted to a temporary directory.
import { chromium, firefox, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { sameSourceBytes, isRasterOnly } from "./ui-regression-policy.mjs";
import { startServer } from "../server.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const ref = option("--ref", "HEAD");
const output = resolve(option("--output", join(tmpdir(), "simbly-ui-regression")));
const names = option("--browser", "chromium,firefox,webkit").split(",");
const sizes = [
  [1494, 948, "light"], [1280, 720, "dark"], [768, 1024, "light"],
  [390, 844, "light"], [390, 844, "dark"],
];
const routes = [
  "#/", "#/studio/memory", "#/studio/cpu", "#/studio/gpu", "#/studio/storage", "#/my-specs",
  "#/compare/memory", "#/compare/cpu", "#/compare/gpu", "#/compare/storage",
  "#/lab", "#/simulations", "#/packs", "#/study", "#/usability",
  "#/studio/render-job", "#/studio/frame-experience", "#/studio/dev-build", "#/studio/blender-render",
];
const cases = [
  ...routes.map(route => ({ route, state: "default" })),
  { route: "#/my-specs", state: "preview", query: "?preview=creator" },
  { route: "#/studio/memory", state: "settings" },
  { route: "#/studio/memory", state: "work-profile" },
  { route: "#/studio/gpu", state: "gpu-settings" },
  { route: "#/studio/cpu", state: "cpu-settings" },
  { route: "#/studio/cpu", state: "cores" },
  { route: "#/", state: "home-cpu" },
  { route: "#/", state: "home-gpu" },
  { route: "#/", state: "home-storage" },
  { route: "#/", state: "manual-theme" },
  { route: "#/studio/memory", state: "hover" },
  { route: "#/studio/memory", state: "keyboard" },
  { route: "#/studio/cpu", state: "finished" },
  { route: "#/studio/gpu", state: "landscape" },
  { route: "#/studio/storage", state: "copy" },
];

const root = mkdtempSync(join(tmpdir(), "simbly-ui-reference-"));
let servers = [];
let baselineHasNewPath = false;
let sameSource = false;
mkdirSync(output, { recursive: true });

function unpack() {
  const tar = execFileSync("git", ["archive", ref], { maxBuffer: 100 * 1024 * 1024 });
  execFileSync("tar", ["-xf", "-", "-C", root], { input: tar });
}
const urlFor = server => `http://127.0.0.1:${server.address().port}${server===servers[0]&&!baselineHasNewPath?"/v3/web/":"/web/"}`;

async function capture(page, base, item) {
  await page.bringToFront();
  await page.goto("about:blank");
  await page.mouse.move(0, 0);
  await page.goto(base + (item.query ?? "") + item.route);
  if(item.route==="#/packs") await page.waitForURL(u=>u.hash==="#/simulations");
  await page.locator("html[data-ready=true]").waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (item.state === "settings") {
    await page.locator(".memory-demand-shortcut").click();
    await page.locator("dialog[open]").waitFor();
  } else if (item.state === "work-profile") {
    await page.locator(".work-profile-button").click();
    await page.locator("dialog.work-profile-dialog[open]").waitFor();
  } else if (["gpu-settings","cpu-settings"].includes(item.state)) {
    const id=item.state==="gpu-settings"?"gpu-conditions":"cpu-conditions";
    await page.locator(`[aria-controls="${id}"]`).click();
    await page.locator(`dialog#${id}[open]`).waitFor();
  } else if (item.state === "cores") {
    await page.locator(".how-toggle").click();
  } else if (item.state.startsWith("home-")) {
    const exp=item.state.slice(5);
    await page.locator(`#home-tab-${exp}`).click();
    await page.locator(`#home-experience[data-exp="${exp}"]`).waitFor();
  } else if (item.state === "manual-theme") {
    await page.locator("#theme").click();
  } else if (item.state === "hover") {
    await page.locator('.memory-app[aria-pressed="false"]').first().hover();
  } else if (item.state === "keyboard") {
    for(let i=0;i<15;i++){
      await page.keyboard.press("Tab");
      if(await page.evaluate(()=>document.activeElement?.closest("#app")))break;
    }
  } else if (item.state === "finished") {
    await page.locator('[data-action="run"]').click();
    await page.clock.runFor(32); // start the existing playback clock
    await page.clock.fastForward(10000); // capture the actual completed state without drawing hundreds of intermediate frames
    await page.locator('input[name="enough-cpu"]:enabled').first().waitFor({state:"attached",timeout:30000});
  } else if (item.state === "landscape") {
    await page.locator('[name="gpu-scene"][data-value="landscape"]').click();
    await page.locator('[data-stage="gpu"][data-scene="landscape"]').waitFor();
  } else if (item.state === "copy") {
    await page.getByRole("tab", { name: "파일 옮기기" }).click();
  }
  // Keep pointer hover only in the explicit hover case. A click that opens a
  // modal leaves the pointer over an inert background, and WebKit can update
  // that hover state on different compositor turns.
  if(item.state!=="hover")await page.mouse.move(0,0);
  if(item.route === "#/studio/cpu" || item.state === "home-cpu") await page.waitForLoadState("networkidle");
  // The research frame studio intentionally reports browser-dependent measurements.
  // Compare its initial rendered scene before the first live statistics publication.
  await page.clock.runFor(item.route === "#/studio/frame-experience" ? 64 : 200);
  await page.waitForTimeout(100);
  const computed = await page.evaluate(async () => {
    const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), x => x.toString(16).padStart(2, "0")).join("");
    // Resource hints are non-rendering head metadata; compare every other
    // element including its full computed styles and geometry.
    const nodes = Array.from(document.querySelectorAll("*:not(head > link[rel=modulepreload])"));
    const styles = nodes.map(el => {
      const snapshot = pseudo => {
        const cs = getComputedStyle(el, pseudo);
        // Sorting normalizes the browser's custom-property enumeration order.
        return Array.from(cs).sort().map(name => [name, cs.getPropertyValue(name).replaceAll(location.origin, "").replaceAll("/v3/web/", "/web/")]);
      };
      // Include every computed property, generated pseudo-elements, and element geometry.
      const pseudos = ["::before", "::after"].filter(p => !["none", "normal"].includes(getComputedStyle(el, p).content));
      const r = el.getBoundingClientRect();
      return [el.localName, el.getAttribute("class"), el.id, [r.x, r.y, r.width, r.height], snapshot(null), ...pseudos.map(snapshot)];
    });
    globalThis.__cssComparisonSnapshot=styles;
    const hashes = await Promise.all(styles.map(s => digest(JSON.stringify(s))));
    return { nodes: hashes, hash: await digest(hashes.join("")) };
  });
  const screenshot = await page.screenshot({ animations: "disabled" });
  if(item.state==="manual-theme")await page.evaluate(()=>localStorage.removeItem("simbly.v3.theme"));
  return { computed, screenshot };
}

async function pixelDiff(page, a, b) {
  if (a.equals(b)) return { pixels: 0, maxChannelDelta: 0, bounds: null };
  return page.evaluate(async images => {
    const load = async src => {
      const image = new Image(); image.src = "data:image/png;base64," + src; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [a, b] = await Promise.all(images.map(load));
    if (a.length !== b.length) return { pixels: -1, maxChannelDelta: 255, bounds: null };
    let diff = 0, maxChannelDelta = 0;
    for (let i = 0; i < a.length; i += 4) {
      const delta = Math.max(...[0,1,2,3].map(j=>Math.abs(a[i+j]-b[i+j])));
      if (delta) { diff++; maxChannelDelta=Math.max(maxChannelDelta,delta); }
    }
    return { pixels: diff, maxChannelDelta };
  }, [a.toString("base64"), b.toString("base64")]);
}

async function homeRequests(browser, base) {
  const context = await browser.newContext({ viewport: { width: 1494, height: 948 }, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  const requests = [];
  page.on("response", response => {
    requests.push((async () => {
      try { return { path: new URL(response.url()).pathname, status: response.status(), bytes: (await response.body()).length }; }
      catch { return { path: new URL(response.url()).pathname, status: response.status(), bytes: null }; }
    })());
  });
  await page.goto(base + "#/");
  await page.locator("html[data-ready=true]").waitFor();
  await page.waitForLoadState("networkidle");
  const files = await Promise.all(requests);
  await context.close();
  return { requests: files.length, bytes: files.reduce((n, f) => n + (f.bytes ?? 0), 0), unknown: files.filter(f => f.bytes === null).length, files };
}

async function detailDifferences(beforePage, afterPage, before, after) {
  const indexes=[];
  for(let i=0;i<Math.max(before.nodes.length,after.nodes.length)&&indexes.length<12;i++)
    if(before.nodes[i]!==after.nodes[i])indexes.push(i);
  const read=page=>page.evaluate(indexes=>{
    const nodes=globalThis.__cssComparisonSnapshot;
    return indexes.map(i=>{
      const row=nodes?.[i];if(!row)return null;
      const [tag,cls,id,rect,css,...pseudos]=row;
      return {tag,cls,id,rect,css:Object.fromEntries(css),pseudos};
    });
  },indexes);
  const [a,b]=await Promise.all([read(beforePage),read(afterPage)]);
  return indexes.map((index,i)=>({index,before:a[i]&&{tag:a[i].tag,cls:a[i].cls,id:a[i].id,rect:a[i].rect},
    after:b[i]&&{tag:b[i].tag,cls:b[i].cls,id:b[i].id,rect:b[i].rect},
    properties:a[i]&&b[i]?Object.keys({...a[i].css,...b[i].css}).filter(k=>a[i].css[k]!==b[i].css[k]).map(k=>[k,a[i].css[k],b[i].css[k]]):[]}));
}
async function auditBrowser(name) {
  const browser = await ({ chromium, firefox, webkit })[name].launch();
  try {
    const home = await Promise.all(servers.map(s => homeRequests(browser, urlFor(s))));
    const selected = option("--size", "");
    const results = [];
    // The test clock advances both origins by exactly the same simulated frame times.
    // Real browser rendering is still used; no product code or CSS is changed.
    for (const [width, height, colorScheme] of sizes.filter(s => !selected || `${s[0]}-${s[2]}` === selected)) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
      const pages = await Promise.all(servers.map(() => context.newPage()));
      for (const page of pages) {
        await page.clock.install({time:new Date("2026-12-10T00:00:00Z")});
        // The page is still blank; a generous fixed future instant avoids a
        // slow browser host advancing past the chosen pause time.
        await page.clock.pauseAt(new Date("2026-12-10T00:10:00Z"));
      }
      try {
        for (const item of cases.filter(c => (!option("--route", "") || c.route.includes(option("--route", ""))) && (!option("--route-exact", "") || c.route === option("--route-exact", "")) && (!option("--state", "") || c.state === option("--state", "")))) {
          const id = `${name}-${width}-${colorScheme}-${item.route.replace(/[^\w]+/g,"-")}-${item.state}`;
          try {
            const before = await capture(pages[0],urlFor(servers[0]),item);
            const after = await capture(pages[1],urlFor(servers[1]),item);
            const { pixels,maxChannelDelta } = await pixelDiff(pages[1], before.screenshot, after.screenshot);
            const styleNodes = before.computed.hash === after.computed.hash ? 0 :
              before.computed.nodes.filter((hash,i) => hash !== after.computed.nodes[i]).length + Math.max(0, after.computed.nodes.length-before.computed.nodes.length);
            // Keep exact pixel counts. The observed settings-window raster noise
            // is allowed only for WebKit and proven byte-identical served inputs;
            // changed product code keeps the previous narrower tolerance.
            const rasterOnly = isRasterOnly({ ...item, pixels, maxChannelDelta, styleNodes }, sameSource, name);
            const result = { width,height,colorScheme,...item,pixels,maxChannelDelta,styleNodes,rasterOnly };
            if(styleNodes)result.details=await detailDifferences(pages[0],pages[1],before.computed,after.computed);
            results.push(result);
            if (pixels || styleNodes) {
              writeFileSync(join(output, id+"-before.png"), before.screenshot);
              writeFileSync(join(output, id+"-after.png"), after.screenshot);
              console.log("DIFF", name, JSON.stringify({...result,details:undefined}));
            }
          } catch(error) {
            results.push({width,height,colorScheme,...item,error:String(error)});
            console.error("ERROR",name,id,String(error));
          }
        }
      } finally { await context.close(); }
      console.log(name, width,colorScheme,"완료");
    }
    return { browser: name, home, results };
  } finally { await browser.close(); }
}
try {
  unpack();
  baselineHasNewPath=existsSync(join(root,"server.mjs"));
  sameSource = baselineHasNewPath && sameSourceBytes(root, fileURLToPath(new URL("../", import.meta.url)));
  console.log("동일 배포 소스 바이트:", sameSource);
  const baseline = await import(pathToFileURL(join(root,baselineHasNewPath?"server.mjs":"v3/server.mjs")).href);
  servers = await Promise.all([baseline.startServer(0),startServer(0)]);
  const results = await Promise.all(names.map(auditBrowser));
  writeFileSync(join(output,"report.json"), JSON.stringify({ref,sameSource,results},null,2));
  for (const r of results) console.log(r.browser, JSON.stringify({
    cases:r.results.length, errors:r.results.filter(s=>s.error).length,
    pixelDifferences:r.results.filter(s=>s.pixels).length, rasterOnly:r.results.filter(s=>s.rasterOnly).length, styleDifferences:r.results.filter(s=>s.styleNodes).length,
    home:r.home.map(({requests,bytes,unknown})=>({requests,bytes,unknown})),
  }));
  if (results.some(r=>r.results.some(s=>s.error||(s.pixels&&!s.rasterOnly)||s.styleNodes))) process.exitCode=1;
} finally {
  await Promise.all(servers.map(s=>new Promise(resolve=>s.close(resolve))));
  rmSync(root,{recursive:true,force:true});
}
