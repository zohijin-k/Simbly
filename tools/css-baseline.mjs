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

export function captureEnvironment(browser,{gutter=15,stable=true}={}){
  return {os:platform(),architecture:arch(),kernel:release(),osVersion:platform()==='darwin'?execFileSync('sw_vers',['-productVersion'],{encoding:'utf8'}).trim():release(),chromium:browser.version(),playwright:JSON.parse(readFileSync("node_modules/playwright/package.json","utf8")).version,scrollbarGutter:gutter,deviceScaleFactor:1,visualViewportScale:1,animationPolicy:stable?'finite-end-infinite-zero':'legacy'};
}
export function requireSameCaptureEnvironment(expected,actual){
  assert.ok(expected&&actual,'캡처 환경 정보가 없습니다.');
  assert.deepEqual(actual,expected,'캡처 환경이 다릅니다. 비교를 시작하지 않습니다.');
}
export function createBaseline(dir, browser, {candidate=false,expectedGutter=null,motionReference=null,motionPhase=null,stable=false,expectedEnvironment=null}={}) {
  const environmentRecord=stable?captureEnvironment(browser,{gutter:expectedGutter,stable}):null;
  if(expectedEnvironment)requireSameCaptureEnvironment(expectedEnvironment,environmentRecord);
  if(!candidate)verifyBaselineSource();
  const source=candidate?execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim():BASELINE_COMMIT;
  assert.ok(!existsSync(join(dir, "manifest.json")), "완성된 기준은 덮어쓸 수 없습니다.");
  const objects = join(dir, "objects");
  mkdirSync(objects, { recursive: true });
  const samples = [], visibility = {};
  assert.ok(!(candidate&&motionReference),"후보 값으로 기준 위상을 맞추면 안 됩니다. 원본 위상 파일을 사용하세요.");
  const phaseRecord=motionPhase?JSON.parse(readFileSync(motionPhase,"utf8")):null;
  if(phaseRecord)assert.equal(phaseRecord.source,BASELINE_COMMIT);
  const calibrated={};let phaseApplied=false;
  const motionManifest=motionReference?JSON.parse(readFileSync(join(motionReference,"manifest.json"),"utf8")):null;
  if(motionManifest)assert.equal(motionManifest.source,BASELINE_COMMIT);
  async function matchMotion(page,route,state,ordinal){
    phaseApplied=false;if(state!=="rare-motion-dialog")return;
    if(phaseRecord){
      const phase=phaseRecord.samples[state];assert.ok(phase,"원본 모션 위상 없음");
      const result=await page.evaluate(phase=>{
        const animations=document.getAnimations().filter(a=>a.animationName==="workspace-arrive"||a.effect?.target?.classList.contains("memory-demand-shortcut"));
        if(animations.length!==phase.length)return {error:"원본과 후보 애니메이션 수가 다릅니다"};
        const describe=a=>({name:a.animationName??null,property:a.transitionProperty??null,keyframes:a.effect.getKeyframes(),timing:a.effect.getTiming()});
        for(const [i,record] of phase.entries()){
          const a=animations[i];if(!a||JSON.stringify(describe(a))!==JSON.stringify(record.definition))return {error:"원본과 후보 애니메이션 정의가 다릅니다: "+i};
          a.pause();a.currentTime=record.time;
        }
        return {applied:phase.length};
      },phase);assert.ok(!result.error,result.error);phaseApplied=true;return;
    }
    if(!motionManifest)return;
    const viewport=page.viewportSize(),theme=await page.evaluate(()=>matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
    const old=motionManifest.samples.find(s=>s.route===route&&s.state===state&&s.viewport[0]===viewport.width&&s.theme===theme);
    assert.ok(old,"모션 기준 상태 없음");
    const bytes=readFileSync(join(motionReference,"objects",old.styles.object));assert.equal(sha(bytes),old.styles.sha256);
    const snapshot=JSON.parse(brotliDecompressSync(bytes));
    const targets=snapshot.rows.filter(r=>r.class?.split(/\s+/).includes("workspace-window")).map(r=>{
      const translate=new Map(snapshot.dictionary[r.style]).get("translate");
      const y=Number(translate?.split(" ")[1]?.replace("px",""));
      return {translate,displacement:r.rect[1]-Math.round((r.rect[1]-y)*64)/64};
    }).filter(t=>Number.isFinite(t.displacement));
    assert.ok(targets.length,"기준 애니메이션 변화량 없음");
    const button=snapshot.rows.find(r=>r.class?.split(/\s+/).includes("memory-demand-shortcut"));
    const buttonStyle=new Map(snapshot.dictionary[button.style]);
    const transitionTargets=Object.fromEntries(["border-top-color","border-right-color","border-bottom-color","border-left-color","box-shadow"].map(p=>[p,buttonStyle.get(p)]));
    const result=await page.evaluate(({targets,transitionTargets})=>{
      const animations=document.getAnimations().filter(a=>a.animationName==="workspace-arrive"&&a.effect?.target?.classList.contains("workspace-window"));
      if(animations.length!==targets.length)return {error:`장면 애니메이션 수 ${animations.length}/${targets.length}`};
      const all=document.getAnimations().filter(a=>a.animationName==="workspace-arrive"||a.effect?.target?.classList.contains("memory-demand-shortcut"));
      for(const a of all)a.pause();
      const applied=[],records=new Map();
      const remember=(a,t)=>records.set(a,{time:t,definition:{name:a.animationName??null,property:a.transitionProperty??null,keyframes:a.effect.getKeyframes(),timing:a.effect.getTiming()}});
      for(const [i,a] of animations.entries()){
        const target=targets[i],el=a.effect.target,duration=Number(a.effect.getTiming().duration);
        a.pause();a.currentTime=duration;const end=el.getBoundingClientRect().y;
        let lo=0,hi=duration,match=false;
        for(let n=0;n<60;n++){
          const t=(lo+hi)/2;a.currentTime=t;
          const displacement=el.getBoundingClientRect().y-end,translate=getComputedStyle(el).translate;
          if(displacement===target.displacement&&translate===target.translate){applied.push({time:t,translate,displacement});remember(a,t);match=true;break;}
          if(displacement>target.displacement||(displacement===target.displacement&&parseFloat(translate.split(" ")[1])>parseFloat(target.translate.split(" ")[1])))lo=t;else hi=t;
        }
        if(!match)return {error:`기준 애니메이션 위상 불일치 ${i}: ${getComputedStyle(el).translate}`};
      }
      const transitions=all.filter(a=>a.transitionProperty&&transitionTargets[a.transitionProperty]);
      if(transitions.length!==Object.keys(transitionTargets).length)return {error:`버튼 전환 수 ${transitions.length}/${Object.keys(transitionTargets).length}`};
      for(const a of transitions){
        const property=a.transitionProperty,el=a.effect.target,target=transitionTargets[property],duration=Number(a.effect.getTiming().duration);
        const scalar=value=>Number(property==="box-shadow"?value.match(/\/\s*([\d.]+)/)?.[1]:value.match(/oklab\(([\d.]+)/)?.[1]);
        a.currentTime=duration/4;const start=scalar(getComputedStyle(el).getPropertyValue(property));a.currentTime=duration*3/4;const end=scalar(getComputedStyle(el).getPropertyValue(property));const desired=scalar(target);
        if(![start,end,desired].every(Number.isFinite))return {error:"전환 위상 값 파싱 실패: "+property};
        const sign=end>start?1:-1,goal=desired*sign;
        const boundary=strict=>{
          let lo=duration/1000000,hi=duration-duration/1000000;
          for(let n=0;n<60;n++){const t=(lo+hi)/2;a.currentTime=t;const v=scalar(getComputedStyle(el).getPropertyValue(property))*sign;if(!Number.isFinite(v))break;if(strict?v<=goal:v<goal)lo=t;else hi=t;}
          return (lo+hi)/2;
        };
        const low=boundary(false),high=boundary(true);let match=false;
        for(let n=0;n<=300;n++){
          const t=low+(high-low)*(n+0.5)/301;a.currentTime=t;
          if(getComputedStyle(el).getPropertyValue(property)===target){remember(a,t);match=true;break;}
        }
        if(!match)return {error:`전환 위상 불일치 ${property}: ${getComputedStyle(el).getPropertyValue(property)}`};
      }
      if(all.some(a=>!records.has(a)))return {error:"기록되지 않은 모션 요소"};
      return {applied,phase:all.map(a=>records.get(a))};
    },{targets,transitionTargets});
    assert.ok(!result.error,result.error);phaseApplied=true;calibrated[state]=result.phase;console.log("기준 모션 위상 재현",state,JSON.stringify(result.applied));
  }
  function save(bytes, ext) {
    const hash = sha(bytes);
    const name = `${hash}.${ext}`;
    const path = join(objects, name);
    if (!existsSync(path)) writeFileSync(path, bytes, { flag: "wx" });
    else assert.equal(sha(readFileSync(path)), hash);
    return { object: name, sha256: hash, bytes: bytes.length };
  }
  return {
    async prepare(page,{route,state,ordinal}){await matchMotion(page,route,state,ordinal);},
    async capture(page, { route, state, matches, coverage, ordinal }) {
      if(stable){
        const actual=await page.evaluate(()=>({gutter:innerWidth-document.documentElement.getBoundingClientRect().width,dpr:devicePixelRatio,scale:visualViewport.scale}));
        assert.equal(actual.gutter,expectedGutter,'기준 스크롤바 예약 폭 불일치');assert.equal(actual.dpr,1);assert.equal(actual.scale,1);
        // Freeze only the browser's real animations at a documented common phase.
        // The source CSS, media preference and application state are not changed.
        await page.evaluate(()=>{for(const a of document.getAnimations()){const end=a.effect?.getComputedTiming().endTime;if(Number.isFinite(end)){try{a.finish();}catch{}}else{a.pause();a.currentTime=0;}}});
      }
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
      if(phaseApplied)await page.evaluate(()=>document.getAnimations().filter(a=>a.animationName==="workspace-arrive"||a.effect?.target?.classList.contains("memory-demand-shortcut")).forEach(a=>a.play()));
      const png=await page.screenshot({ animations: stable?"allow":"disabled", caret: "hide" });
      if(stable)await page.evaluate(()=>document.getAnimations().filter(a=>!Number.isFinite(a.effect?.getComputedTiming().endTime)).forEach(a=>a.play()));
      const width=await page.evaluate(()=>document.documentElement.getBoundingClientRect().width);
      assert.equal(width,snapshot.rows[0].rect[2],"캡처 도중 스크롤바 예약 폭이 변경됐습니다.");
      const screenshot=save(png,"png");
      const id = `${String(ordinal??samples.length+1).padStart(4,"0")}-${snapshot.viewport[0]}-${snapshot.theme}-${state.replace(/[^\w-]+/g,"-")}`;
      visibility[id]=visible;
      samples.push({ id, route, state, coverage, viewport: snapshot.viewport, theme: snapshot.theme, explicitTheme: snapshot.explicitTheme, reducedMotion: snapshot.reducedMotion, path: snapshot.path, title: snapshot.title, scroll: snapshot.scroll, nodes: snapshot.rows.length, matches, screenshot, styles: { ...styles, rawSha256: sha(bytes), rawBytes: bytes.length } });
    },
    finish({ errors, summary, viewportFilter }) {
      const manifest = { schema: "simbly-css-baseline-1", source, ...(environmentRecord?{captureEnvironment:environmentRecord}:{}), ...(candidate?{candidate:true}:{}), browser: { name:"chromium", version:browser.version(), playwright:JSON.parse(readFileSync("node_modules/playwright/package.json","utf8")).version }, environment: { platform: platform(), arch: arch(), release: release() }, screenshot: stable?"viewport PNG; caret hidden; finite animations at end, infinite animations paused at zero for screenshot and computed styles; source CSS unchanged":"viewport PNG; caret hidden; CSS animations disabled for screenshot; all computed styles and geometry stored separately", states: samples.length, legacyStates: samples.filter(r=>r.coverage==="legacy").length, additionalStates: samples.filter(r=>r.coverage==="rare").length, viewportFilter: viewportFilter??null, errors, audit: summary, samples };
      if(Object.keys(calibrated).length)writeFileSync(join(dir,"motion-phase.json"),JSON.stringify({source:BASELINE_COMMIT,samples:calibrated},null,2)+"\n",{flag:"wx"});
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
  if(m.visibilitySha256){
    const bytes=readFileSync(join(dir,"visibility.json"));assert.equal(sha(bytes),m.visibilitySha256);
    const visible=JSON.parse(bytes);assert.equal(visible.source,BASELINE_COMMIT);assert.equal(visible.candidate,false);
    assert.equal(Object.keys(visible.samples).length,m.states);for(const sample of m.samples)assert.equal(visible.samples[sample.id].length,sample.nodes);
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
