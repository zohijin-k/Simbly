// Immutable screenshot and full computed-style capture for the rewrite.
// No product source is injected or changed. Content-addressed objects deduplicate
// exact captures; the manifest identifies every sampled state independently.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { platform, arch, release } from "node:os";
import assert from "node:assert/strict";

export const BASELINE_COMMIT = "49fa6b3d7b206ffff523e7ff61ea848265d6a5fc";
const sha = value => createHash("sha256").update(value).digest("hex");
const served = ["web", "engine", "data", "research", "server.mjs", "vercel.json"];

export function verifyBaselineSource() {
  const actual = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  assert.equal(actual, BASELINE_COMMIT, "기준 캡처는 고정 커밋에서만 실행합니다.");
  assert.equal(execFileSync("git", ["status", "--porcelain", "--", ...served], { encoding: "utf8" }).trim(), "", "배포 소스에 변경이 있습니다.");
}

export function createBaseline(dir, browser, {candidate=false,expectedGutter=null}={}) {
  if(!candidate)verifyBaselineSource();
  const source=candidate?execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim():BASELINE_COMMIT;
  assert.ok(!existsSync(join(dir, "manifest.json")), "완성된 기준은 덮어쓸 수 없습니다.");
  const objects = join(dir, "objects");
  mkdirSync(objects, { recursive: true });
  const samples = [], visibility = {};
  function save(bytes, ext) {
    const hash = sha(bytes);
    const name = `${hash}.${ext}`;
    const path = join(objects, name);
    if (!existsSync(path)) writeFileSync(path, bytes, { flag: "wx" });
    else assert.equal(sha(readFileSync(path)), hash);
    return { object: name, sha256: hash, bytes: bytes.length };
  }
  return {
    async capture(page, { route, state, matches, coverage }) {
      // The same clock schedule and capture code are used for subsequent comparisons.
      // A screenshot includes the actual viewport; computed styles cover the entire
      // document, including offscreen/hidden elements and generated pseudo-elements.
      const snapshot = await page.evaluate(candidate => {
        const dictionary = [], keys = new Map(), rows = [], actualVisibility=[];
        const intern = values => {
          const key = JSON.stringify(values);
          if (!keys.has(key)) { keys.set(key, dictionary.length); dictionary.push(values); }
          return keys.get(key);
        };
        const read = (el, pseudo = null) => {
          const cs = getComputedStyle(el, pseudo);
          return intern(Array.from(cs).sort().map(name => [name, cs.getPropertyValue(name).replaceAll(location.origin, "")]));
        };
        const nodes = [...document.querySelectorAll("*")];
        for (const el of nodes) {
          // Nonvisual metadata can change with stylesheet/module load structure.
          // Keep it in the frozen record, but mark it for the later comparison.
          const metadata = el.closest("head") !== null;
          const rect = el.getBoundingClientRect();
          const pseudo = [];
          for (const p of ["::before", "::after"]) if (!["none", "normal"].includes(getComputedStyle(el, p).content)) pseudo.push([p, read(el, p)]);
          if (el.matches("dialog[open]")) pseudo.push(["::backdrop", read(el, "::backdrop")]);
          if (el.matches("li") && getComputedStyle(el).display === "list-item") pseudo.push(["::marker", read(el, "::marker")]);
          if (el.matches("input[placeholder],textarea[placeholder]")) pseudo.push(["::placeholder", read(el, "::placeholder")]);
          if (el.matches('input[type="file"]')) pseudo.push(["::file-selector-button", read(el, "::file-selector-button")]);
          const visible=!metadata&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,contentVisibilityAuto:true})&&el.getClientRects().length>0;
          actualVisibility.push(visible);
          rows.push({ tag: el.localName, id: el.id, class: el.getAttribute("class"), metadata, rect: [rect.x,rect.y,rect.width,rect.height], style: read(el), pseudo, ...(candidate?{visible}:{}) });
        }
        return { viewport: [innerWidth,innerHeight], scroll: [scrollX,scrollY], document: [document.documentElement.scrollWidth,document.documentElement.scrollHeight], title: document.title, path: location.pathname+location.search+location.hash, theme: matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light", explicitTheme: document.documentElement.dataset.theme??null, reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, focus: nodes.indexOf(document.activeElement), dictionary, rows, actualVisibility };
      }, candidate);
      if(expectedGutter!==null)assert.equal(snapshot.viewport[0]-snapshot.rows[0].rect[2],expectedGutter,"기준 스크롤바 예약 폭을 맞추지 못했습니다.");
      const visible=snapshot.actualVisibility;delete snapshot.actualVisibility;
      const bytes = Buffer.from(JSON.stringify(snapshot));
      const styles = save(brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }), "json.br");
      const png=await page.screenshot({ animations: "disabled", caret: "hide" });
      const width=await page.evaluate(()=>document.documentElement.getBoundingClientRect().width);
      assert.equal(width,snapshot.rows[0].rect[2],"캡처 도중 스크롤바 예약 폭이 변경됐습니다.");
      const screenshot=save(png,"png");
      const id = `${String(samples.length+1).padStart(4,"0")}-${snapshot.viewport[0]}-${snapshot.theme}-${state.replace(/[^\w-]+/g,"-")}`;
      visibility[id]=visible;
      samples.push({ id, route, state, coverage, viewport: snapshot.viewport, theme: snapshot.theme, explicitTheme: snapshot.explicitTheme, reducedMotion: snapshot.reducedMotion, path: snapshot.path, title: snapshot.title, scroll: snapshot.scroll, nodes: snapshot.rows.length, matches, screenshot, styles: { ...styles, rawSha256: sha(bytes), rawBytes: bytes.length } });
    },
    finish({ errors, summary, viewportFilter }) {
      const manifest = { schema: "simbly-css-baseline-1", source, ...(candidate?{candidate:true}:{}), browser: { name:"chromium", version:browser.version(), playwright:JSON.parse(readFileSync("node_modules/playwright/package.json","utf8")).version }, environment: { platform: platform(), arch: arch(), release: release() }, screenshot: "viewport PNG; caret hidden; CSS animations disabled for screenshot; all computed styles and geometry stored separately", states: samples.length, legacyStates: samples.filter(r=>r.coverage==="legacy").length, additionalStates: samples.filter(r=>r.coverage==="rare").length, viewportFilter: viewportFilter??null, errors, audit: summary, samples };
      writeFileSync(join(dir,"visibility.json"),JSON.stringify({source,candidate,samples:visibility})+"\n",{flag:"wx"});
      writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
      assert.equal(errors.length,0,"기준 수집 오류가 남아 있습니다.");
      if (!viewportFilter) assert.equal(manifest.legacyStates,780,"기존 감사 780개 상태를 모두 수집해야 합니다.");
      console.log("기준 캡처:",manifest.states,"(기존",manifest.legacyStates,", 추가",manifest.additionalStates,")",dir);
    },
  };
}

export function verifyBaseline(dir) {
  const m=JSON.parse(readFileSync(join(dir,"manifest.json"),"utf8"));
  assert.equal(m.schema,"simbly-css-baseline-1");
  assert.equal(m.source,BASELINE_COMMIT);
  assert.equal(m.states,m.samples.length);
  assert.equal(new Set(m.samples.map(r=>r.id)).size,m.states);
  assert.equal(m.errors.length,0);
  assert.equal(m.legacyStates,m.samples.filter(r=>r.coverage==="legacy").length);
  assert.equal(m.additionalStates,m.samples.filter(r=>r.coverage==="rare").length);
  if(!m.viewportFilter){
    assert.equal(m.legacyStates,780);
    for(const v of ["1494-light","1280-dark","768-light","390-light","390-dark","320-light"]){
      const rows=m.samples.filter(s=>`${s.viewport[0]}-${s.theme}`===v);
      assert.equal(rows.filter(s=>s.coverage==="legacy").length,130);
      assert.ok(rows.some(s=>s.coverage==="rare"));
    }
  }
  const checked=new Set();
  for(const sample of m.samples)for(const object of [sample.screenshot,sample.styles]){
    if(checked.has(object.object))continue;
    const bytes=readFileSync(join(dir,"objects",object.object));
    assert.equal(bytes.length,object.bytes);assert.equal(sha(bytes),object.sha256);assert.ok(object.object.startsWith(object.sha256+"."));
    if(object.rawSha256){
      const raw=brotliDecompressSync(bytes);assert.equal(sha(raw),object.rawSha256);assert.equal(raw.length,object.rawBytes);
      const snapshot=JSON.parse(raw);assert.equal(snapshot.rows.length,sample.nodes);assert.ok(snapshot.dictionary.length);
      assert.deepEqual(snapshot.viewport,sample.viewport);assert.equal(snapshot.theme,sample.theme);assert.equal(snapshot.path,sample.path);
      assert.ok(snapshot.rows.every(r=>Number.isInteger(r.style)&&r.style>=0&&r.style<snapshot.dictionary.length&&r.rect.length===4&&r.pseudo.every(([,i])=>Number.isInteger(i)&&i>=0&&i<snapshot.dictionary.length)));
    }else{
      assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],sample.viewport);
    }
    checked.add(object.object);
  }
  return {states:m.states,legacy:m.legacyStates,rare:m.additionalStates,objects:checked.size,bytes:m.samples.reduce((n,r)=>n+r.screenshot.bytes+r.styles.bytes,0)};
}

if(process.argv[1] && new URL(import.meta.url).pathname===process.argv[1]) {
  assert.ok(process.argv[2],"사용법: node tools/css-baseline.mjs 기준폴더");
  console.log(verifyBaseline(process.argv[2]));
}
