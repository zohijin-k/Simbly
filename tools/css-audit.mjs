// Crawl every service and research route and interactive states. Pairs are counted once:
// both selector branches must match the same element/pseudo-element in one sampled state,
// declare a common longhand (or custom property), and have equal specificity and importance.
import { chromium } from "playwright";
import { writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { readRules, specificity, exactOverlaps, structuralHash, effectiveProperty, markupHash } from "./css-rules.mjs";
import { startServer } from "../server.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createBaseline } from "./css-baseline.mjs";
import { captureRareStates } from "./css-baseline-states.mjs";

const args=process.argv.slice(2);
const option=name=>args.includes(name)?args[args.indexOf(name)+1]:null;
const candidateDir=option("--candidate-dir");
if(candidateDir&&option("--baseline-dir"))throw Error("기준과 후보 캡처 옵션을 함께 사용할 수 없습니다.");
const baselineDir=option("--baseline-dir")??candidateDir;
const viewportFilter=option("--viewport");
const gutter=option("--gutter");
if(gutter!==null&&!['0','15'].includes(gutter))throw Error("--gutter는 0 또는 15여야 합니다.");
const rareOnly=args.includes("--rare-only");
const captureOnly=option("--capture-only");
const captureOrdinals=option("--capture-ordinals")?new Set(option("--capture-ordinals").split(",").map(Number)):null;
if(captureOrdinals&&(!baselineDir||!viewportFilter||[...captureOrdinals].some(n=>!Number.isInteger(n)||n<1)))throw Error("--capture-ordinals는 단일 viewport의 양의 정수 목록이어야 합니다.");
const shouldCapture=(state,ordinal)=>(!captureOnly||captureOnly===state)&&(!captureOrdinals||captureOrdinals.has(ordinal));
const motionReference=option("--motion-reference");
const motionPhase=option("--motion-phase");
const expectedEnvironmentPath=option("--capture-environment");
const expectedEnvironment=expectedEnvironmentPath?JSON.parse(readFileSync(expectedEnvironmentPath,"utf8")).captureEnvironment:null;
if(expectedEnvironmentPath&&!expectedEnvironment)throw Error("기준 캡처 환경 정보가 없습니다.");
const stable=args.includes("--stable")||Boolean(expectedEnvironment);
if(stable&&gutter!=="15")throw Error("고정 환경 캡처에는 --gutter 15가 필요합니다.");
if(captureOnly&&(!baselineDir||!viewportFilter))throw Error("--capture-only는 한 viewport의 캡처가 필요합니다.");
const legacyOnly=args.includes("--legacy-only");
if(rareOnly&&legacyOnly)throw Error("수집 범위 옵션이 충돌합니다.");
if(rareOnly&&(!baselineDir||!viewportFilter))throw Error("--rare-only는 기준 폴더와 한 viewport가 필요합니다.");
let baseline=null;

const retiredPath=fileURLToPath(new URL("./CSS_REWRITE_RETIRED.json",import.meta.url));
const retired=existsSync(retiredPath)&&!option("--baseline-dir")?Object.keys(JSON.parse(readFileSync(retiredPath,"utf8"))):[];
const rules=readRules();
const initialStructure=structuralHash(rules),initialMarkup=markupHash();
const branches=rules.flatMap(r=>r.selectors.map((selector,i)=>({
  id:`${r.file}:${r.index}:${i}`, rule:`${r.file}:${r.index}`, file:r.file, line:r.line,
  selector, specificity:specificity(selector).join(","), context:r.context, body:r.body,
})));
const sizes=[[1494,948,"light"],[1280,720,"dark"],[768,1024,"light"],[390,844,"light"],[390,844,"dark"],[320,844,"light"]];
const routes=["#/","#/studio/memory","#/studio/cpu","#/studio/gpu","#/studio/storage","#/my-specs",
  "#/compare/memory","#/compare/cpu","#/compare/gpu","#/compare/storage",
  "#/lab","#/simulations","#/packs","#/study","#/usability","#/studio/render-job",
  "#/studio/frame-experience","#/studio/dev-build","#/studio/blender-render","#/compare/render-job","#/compare/frame-experience","#/compare/dev-build","#/compare/blender-render"];
const area=route=>route==="#/"?"home":route==="#/my-specs"||/^#\/compare\/(memory|cpu|gpu|storage)$/.test(route)?"records":/^#\/studio\/(memory|cpu|gpu|storage)$/.test(route)?route.split("/").at(-1):"research";
const seen=new Map(), overlaps=new Map(), missed=new Set(branches.map(b=>b.id)), errors=[], samples=[];
const map=new Map(branches.map(b=>[b.id,b]));
const ruleMap=new Map(rules.map(r=>[`${r.file}:${r.index}`,r]));

async function sample(page,route,state,coverage="legacy") {
  if(baseline)await page.clock.runFor(32);
  if(baseline&&shouldCapture(state,samples.length+1))await baseline.prepare(page,{route,state,ordinal:samples.length+1});
  const result=await page.evaluate(()=>{
    const branches=globalThis.__cssAuditBranches;
    const activeSheets=new Set(Array.from(document.styleSheets).map(s=>{try{return new URL(s.href).pathname.split("/").at(-1)}catch{return null}}));
    const byElement=new Map(), matched=[], errors=[], pairs=new Map(), modes=new WeakMap();
    for(const name of globalThis.__cssAuditRetired)if(document.getElementsByClassName(name).length)errors.push("퇴역 클래스가 실제 DOM에 남아 있습니다: "+name);
    const condition=(context,el)=>{
      for(const c of context){
        if(c.startsWith("@media ")&&!matchMedia(c.slice(7)).matches)return false;
        if(c.startsWith("@supports ")&&!CSS.supports(c.slice(10)))return false;
        if(c.startsWith("@container ")){
          const m=/^@container\s+(?:(\w[\w-]*)\s+)?\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)$/.exec(c);
          if(!m){errors.push("unsupported container: "+c);return false;}
          let container=el.parentElement;
          while(container){
            const cs=getComputedStyle(container);
            if(cs.containerType!=="normal"&&(!m[1]||cs.containerName.split(" ").includes(m[1])))break;
            container=container.parentElement;
          }
          if(!container)return false;
          const cs=getComputedStyle(container);
          const width=container.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
          if(m[2]==="min"?width<+m[3]:width>+m[3])return false;
        }
      }
      return true;
    };
    for(const b of branches){
      if(!activeSheets.has(b.file))continue;
      if(b.context.some(c=>c.startsWith("@media ")&&!matchMedia(c.slice(7)).matches))continue;
      const pseudo=/::([\w-]+)$/.exec(b.selector);
      const query=pseudo?b.selector.slice(0,pseudo.index).trim()||"*":b.selector;
      let els;
      try{els=document.querySelectorAll(query)}catch(e){errors.push(b.id+": "+String(e));continue;}
      const elements=[...els].filter(el=>condition(b.context,el) && (pseudo?.[1]!=="backdrop"||el.matches("dialog[open]")));
      if(!elements.length)continue;
      matched.push(b.id);
      const props=b.props;
      for(const el of elements){
        let data=byElement.get(el); if(!data){data=new Map();byElement.set(el,data);}
        let mode=modes.get(el);
        if(mode===undefined){
          const cs=getComputedStyle(el);
          const vertical=cs.writingMode==="horizontal-tb"?0:cs.writingMode.endsWith("-rl")?1:2;
          mode=vertical*2+(cs.direction==="rtl"?1:0);
          modes.set(el,mode);
        }
        for(const [properties,importance] of props){
          const prop=properties[mode];
          const key=[pseudo?.[1]??"",b.specificity,importance,prop].join("|");
          const others=data.get(key)??[];
          for(const other of others){
            if(other===b.rule)continue;
            const pair=[b.rule,other].sort().join("|");
            const set=pairs.get(pair)??new Set();set.add(prop);pairs.set(pair,set);
          }
          if(!others.includes(b.rule))others.push(b.rule);
          data.set(key,others);
        }
      }
    }
    return {matched,pairs:[...pairs].map(([id,properties])=>[id,[...properties]]),errors:[...new Set(errors)]};
  });
  for(const id of result.matched){missed.delete(id);if(!seen.has(id))seen.set(id,new Set());seen.get(id).add(area(route));}
  for(const [id,properties] of result.pairs){if(!overlaps.has(id))overlaps.set(id,new Set());properties.forEach(p=>overlaps.get(id).add(p));}
  errors.push(...result.errors.map(error=>({route,state,error})));
  samples.push({route,state,viewport:page.viewportSize(),matches:result.matched.length});
  if(baseline&&shouldCapture(state,samples.length))await baseline.capture(page,{route,state,matches:result.matched.length,coverage,ordinal:samples.length});
}

async function open(page,base,route,query=""){
  await page.goto("about:blank");await page.goto(base+query+route);
  if(route==="#/packs")await page.waitForURL(u=>u.hash==="#/simulations");
  await page.locator("html[data-ready=true]").waitFor();
  await page.evaluate(()=>document.fonts.ready);
  if(baseline)await page.clock.runFor(200);
  await page.waitForTimeout(50);
}

async function extra(page,base,width,theme){
  const doState=async(route,state,action,query="")=>{
    try{await open(page,base,route,query);await action();await sample(page,route,state);}
    catch(error){errors.push({route,state,width,theme,error:String(error)});}
  };
  await doState("#/studio/memory","dialog",()=>page.locator(".memory-demand-shortcut").click());
  await doState("#/studio/memory","work-profile",async()=>{
    await page.locator(".work-profile-button").click();
    await sample(page,"#/studio/memory","work-profile-open");
    const app=page.locator(".work-profile-app").first();
    if(await app.isVisible())await app.click();
  });
  await doState("#/","home-experiences",async()=>{
    for(const exp of ["cpu","gpu","storage","memory"]){
      await page.locator(`#home-tab-${exp}`).click();
      await sample(page,"#/",`home-${exp}`);
    }
  });
  await doState("#/study","rehearsal-a",async()=>{
    await page.locator('[data-action="rehearse-a"]').click();
    await sample(page,"#/study","rehearsal-numbers");
    await page.locator('[data-action="next"]').click();
  });
  await doState("#/study","rehearsal-b",()=>page.locator('[data-action="rehearse-b"]').click());
  await doState("#/studio/memory","opened-apps",async()=>{
    for(const id of ["browser","messenger","docs","music","photo","code","video","game","vm"]){
      const button=page.locator(`.memory-app[data-program="${id}"]`);
      if(await button.count()&&await button.getAttribute("aria-pressed")!=="true")await button.click();
      await sample(page,"#/studio/memory","app-"+id);
    }
  });
  await doState("#/studio/memory","keyboard",async()=>{for(let i=0;i<8;i++){await page.keyboard.press("Tab");await sample(page,"#/studio/memory","tab-"+i);}});
  await doState("#/studio/memory","hover",async()=>{for(const item of await page.locator(".memory-app").all()){await item.hover();await sample(page,"#/studio/memory","hover-app");}});
  await doState("#/studio/cpu","finished",async()=>{
    await page.locator('[data-action="run"]').click();
    if(baseline){await page.clock.runFor(32);await page.clock.fastForward(12000);}
    await page.locator('input[name="enough-cpu"]:enabled').first().waitFor({state:"attached",timeout:30000});
    await sample(page,"#/studio/cpu","finished-unselected");
    await page.locator('label:has(input[name="enough-cpu"][data-value="1.5"])').click();
  });
  await doState("#/studio/cpu","cores",async()=>{
    const toggle=page.getByRole("button",{name:"작동 원리"});if(await toggle.count())await toggle.click();
  });
  await doState("#/studio/gpu","landscape",()=>page.locator('[name="gpu-scene"][data-value="landscape"]').click());
  await doState("#/studio/gpu","custom",async()=>{
    await page.getByRole("button",{name:"프레임·지연 설정"}).click();
    await page.locator("dialog[open]").waitFor();
    await sample(page,"#/studio/gpu","conditions-dialog");
    const plus=page.locator('[data-action="add-lane"]'); if(await plus.isVisible())await plus.click();
  });
  await doState("#/studio/storage","copy",async()=>{
    await page.getByRole("tab",{name:"파일 옮기기"}).click();
    await sample(page,"#/studio/storage","copy-unhovered");
    const control=page.locator(".tool-content .seg button.on:visible").first();
    if(await control.isVisible())await control.hover();
  });
  await doState("#/my-specs","preview",async()=>{
    // Opening research records now uses the research entry while retaining the
    // same record screen. Wait for the new document before sampling details.
    await page.locator(".research-goals").evaluate(x=>x.open=true);
    await page.waitForURL(u=>u.pathname==="/research/index.html"&&u.hash==="#/my-specs");
    await page.locator("html[data-ready=true]").waitFor();
    await page.locator(".spec-doc-wrap > :not(.muted)").first().waitFor();
    for(const d of await page.locator("main details").all())await d.evaluate(x=>x.open=true);
  },"?preview=creator");
  await doState("#/studio/storage","fill-more",async()=>{
    for(const b of await page.locator('[data-action="add-file"]').all()) if(await b.isEnabled())await b.click();
  });
  await doState("#/","footer-research",async()=>{const d=page.locator(".footer-research, .l-footer__research");if(await d.count()){await d.evaluate(x=>x.open=true);await d.locator("summary").hover();}});
  for(const route of ["#/studio/cpu","#/studio/gpu","#/studio/storage"]) {
    await doState(route,"detail-dialogs",async()=>{
      for(const button of await page.locator('button[aria-haspopup="dialog"]').all()){
        if(!(await button.isVisible()))continue;
        await button.click();await sample(page,route,"open-detail");await page.keyboard.press("Escape");
      }
    });
    await doState(route,"hover-controls",async()=>{
      for(const button of (await page.locator("main button:visible, main a:visible").all()).slice(0,8)){
        if(await button.isVisible()&&await button.isEnabled()){await button.hover();await sample(page,route,"hover-control");}
      }
    });
  }
  // Explicitly visit the existing segmented control: document navigation
  // no longer carries pointer hover from a preceding research route.
  await doState("#/studio/render-job","seg-hover",async()=>{
    const control=page.locator(".seg button.on:visible").first();
    if(await control.isVisible())await control.hover();
  });
  await doState("#/my-specs","manual-theme",async()=>{
    const toggle=page.locator("#theme");
    await toggle.click();
    if(await page.locator("html").getAttribute("data-theme")!=="dark")await toggle.click();
    await sample(page,"#/my-specs","explicit-dark");
    await page.evaluate(()=>localStorage.removeItem("simbly.v3.theme"));
  },"?preview=creator");
  await doState("#/my-specs","print",async()=>{await page.emulateMedia({media:"print"});await sample(page,"#/my-specs","print");await page.emulateMedia({media:"screen"});},"?preview=creator");
  // Focus, pointer and transient UI states must be matched as real DOM states,
  // not inferred from the presence of class names in source.
  await doState("#/","shell-focus-hover",async()=>{
    await page.locator(".skip, .l-skip").focus();
    await sample(page,"#/","skip-focus");
    for(const link of await page.locator(".nav a:visible, .l-nav a:visible").all()){
      await link.hover();
      await sample(page,"#/","nav-hover");
    }
    const themeButton=page.locator("#theme");
    await themeButton.hover();
    await page.mouse.down();
    try{await sample(page,"#/","button-active");}
    finally{await page.mouse.move(0,0);await page.mouse.up();}
  });
  await doState("#/my-specs","records-summary-hover",async()=>{
    for(const summary of await page.locator("main summary:visible").all()){
      await summary.hover();
      await sample(page,"#/my-specs","summary-hover");
    }
  },"?preview=creator");
  await doState("#/studio/frame-experience","reset-toast",async()=>{
    const reset=page.locator('[data-action="reset"]');
    if(await reset.isVisible())await reset.click();
  });
  await page.emulateMedia({reducedMotion:"no-preference"});
  for(const route of ["#/studio/memory","#/studio/cpu","#/studio/gpu","#/studio/storage","#/studio/frame-experience"]){
    await doState(route,"motion-allowed",async()=>{});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  await doState("#/","hero-tabs",async()=>{
    for(const tab of await page.locator(".studio-experiences :is(a,button)").all()){
      if(await tab.isVisible()){await tab.hover();await sample(page,"#/","hover-tab");}
    }
  });
}

// Ownership is based on the selected target (not an arbitrary matching ancestor).
// Global custom-property rules are token rules, shell targets are layout, element-only
// defaults are base; selectors used by exactly one screen area belong to it, other
// rendered components are shared. Unmatched selectors are not guessed.
function owner(b,areas) {
  const rule=ruleMap.get(b.rule), selector=b.selector;
  if(rule.declarations.every(d=>d.property.startsWith("--")||d.property==="color-scheme")){
    const owner=["memory","cpu","gpu","storage","home","my-specs","compare","research"].find(name=>rule.declarations.some(d=>d.property.startsWith(`--${name}-`)));
    return owner?owner+".css":"tokens.css";
  }
  // A service-frame condition is an ancestor scope, not ownership of the
  // selected header, footer or main element. Component and layout prefixes
  // assign ownership to the actual target even in :where()/ :is().
  const frameScope=/^:where\(body:has\(:is\([^()]+\)\)\)\s*(?:>\s*)?/;
  const target=selector.replace(frameScope,"");
  if(/^(?::(?:where|is)\()?\.l-/.test(target)||frameScope.test(selector)&&/^(?:main\b|:is\(main,\.l-footer\))/.test(target))return "layout.css";
  if(/^(?::(?:where|is)\()?\.c-/.test(target))return "components.css";
  if(/^body:has\(:is\([^()]+\)\)$/.test(selector)&&rule.declarations.every(d=>/^(?:display|flex-direction|min-height)$/.test(d.property)))return "layout.css";
  if(/^body\s+main(?:\b|:)/.test(selector)||/^body:has\(.*\)\s+(?::is\(\.top-inner,\s*\.foot\)|\.(?:top-inner|foot))/.test(selector))return "layout.css";
  if(/^(?:\.skip|\.top(?:-inner)?|\.brand(?:-mark|-period)?|\.nav(?:-icon)?|\.foot(?:er(?:-[\w-]+)?)?|\.page)(?=[\s.:#[>+~]|$)/.test(selector)||/^main(?:\b|:)/.test(selector)) {
    // .page.svc-studio is a shared page frame; .page.records-page is records-specific.
    if(!/\.(?:records-page|svc-compare|service-home|s-home)/.test(selector))return "layout.css";
  }
  if(!/[.#]/.test(selector.replace(/\[[^\]]+\]/g,""))&&!/\bbody:has\(/.test(selector))return "base.css";
  const classes=[...selector.matchAll(/\.([\w-]+)/g)].map(x=>x[1]);
  const domains=new Set();
  for(const c of classes){
    if(/^(?:memory-(?!number$)|app-surface|app-window|app-preview)/.test(c))domains.add("memory");
    if(/^(?:storage-|stor-|copy-|experience-storage$)/.test(c))domains.add("storage");
    if(/^(?:cpu-|experience-cpu$|rlane|rl-|tiles$)/.test(c))domains.add("cpu");
    if(/^(?:gpu-|experience-gpu$|lane-|lanes(?:-|$)|frame-stage|scene$)/.test(c))domains.add("gpu");
    if(/^(?:records-|svc-compare|svc-cmp|personal-|research-goals|compare-)/.test(c))domains.add("records");
    if(/^(?:study-|pilot-|blane|blender-|sim-table|sim-row|spec-pack)/.test(c))domains.add("research");
  }
  if(domains.size===1){
    // A service domain still owns the component when the home page embeds it.
    const role=[...domains][0];return role+".css";
  }
  if(domains.size>1)return "components.css";
  if(classes.some(c=>/^(?:service-home|home-experience|s-home)/.test(c))&&!(areas?.size>1))return "home.css";
  if(classes.some(c=>/^(?:tool-shell|tool-content|svc-studio|svc-tabs|svc-tabbar|service-experience|studio-experiences)$/.test(c))&&rule.declarations.every(d=>/^(?:display|grid|flex|align|justify|gap|row-gap|column-gap|margin|padding|width|min-width|max-width|height|min-height|max-height|overflow|position|inset|order)/.test(d.property)))return "layout.css";
  if(areas?.size===1&&areas.has("research"))return "research.css";
  if(!areas?.size)return null;
  return "components.css";
}

const server=await startServer(Number(option("--server-port")??0));
const browser=await chromium.launch({args:gutter==="15"?["--disable-features=OverlayScrollbar"]:gutter==="0"?["--enable-features=OverlayScrollbar","--force-overlay-scrollbars"]:[]});
try{
  if(baselineDir)baseline=createBaseline(resolve(baselineDir),browser,{candidate:Boolean(candidateDir),expectedGutter:gutter===null?null:Number(gutter),motionReference:motionReference?resolve(motionReference):null,motionPhase:motionPhase?resolve(motionPhase):null,stable,expectedEnvironment});
  const base=`http://127.0.0.1:${server.address().port}/v3/web/`;
  const prep=await browser.newPage();
  const props=await prep.evaluate(bodies=>{
    const style=document.createElement("i").style;
    return bodies.map(body=>{
      style.cssText=body;
      return Array.from(style).map(prop=>[prop,style.getPropertyPriority(prop)]);
    });
  },branches.map(b=>b.body));
  await prep.close();
  const modes=["horizontal-tb","vertical-rl","vertical-lr"].flatMap(writingMode=>["ltr","rtl"].map(direction=>[writingMode,direction]));
  branches.forEach((b,i)=>{b.props=props[i].map(([property,importance])=>[modes.map(([wm,dir])=>effectiveProperty(property,wm,dir)),importance]);delete b.body;});
  for(const [width,height,theme] of sizes){
    if(viewportFilter&&viewportFilter!==`${width}-${theme}`)continue;
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme,reducedMotion:"reduce"});
    await context.addInitScript(({branches,retired})=>{globalThis.__cssAuditBranches=branches;globalThis.__cssAuditRetired=retired;},{branches,retired});
    const page=await context.newPage();
    page.setDefaultTimeout(baseline?10000:4000);
    if(baseline){await page.clock.install({time:new Date("2026-12-10T00:00:00Z")});await page.clock.pauseAt(new Date("2026-12-10T00:10:00Z"));}
    try{
      if(!rareOnly){
        for(const route of routes){
          try{await open(page,base,route);await sample(page,route,"default");}
          catch(e){errors.push({route,width,theme,error:String(e)});}
        }
        await extra(page,base,width,theme);
      }
      if(baseline&&!legacyOnly)await captureRareStates(page,base,open,sample,errors,width,theme);
    }finally{await context.close();}
    console.log("crawl",width,theme, "samples",samples.length,"pairs",overlaps.size,"unmatched",missed.size);
  }
  const pairs=[...overlaps].map(([id,props])=>{
    const [a,b]=id.split("|"),x=ruleMap.get(a),y=ruleMap.get(b);
    return {a,b,properties:[...props].sort(),crossFile:x.file!==y.file,selectors:[x.header,y.header],lines:[x.line,y.line]};
  });
  const roles=branches.map(b=>({id:b.id,rule:b.rule,file:b.file,line:b.line,selector:b.selector,areas:[...(seen.get(b.id)??[])].sort(),owner:owner(b,seen.get(b.id))})).filter(b=>b.owner&&b.owner!==b.file);
  const unmatched=[...missed].map(id=>{const b=map.get(id);return {id,rule:b.rule,file:b.file,line:b.line,selector:b.selector,context:b.context}});
  const exact=exactOverlaps(rules);
  const summary={rules:rules.length,selectors:branches.length,samples:samples.length,overlapPairs:pairs.length,crossFilePairs:pairs.filter(x=>x.crossFile).length,wrongRoleSelectors:roles.length,wrongRoleRules:new Set(roles.map(x=>x.rule)).size,unmatchedSelectors:unmatched.length,unmatchedUnique:new Set(unmatched.map(x=>x.selector)).size,propertyPairs:pairs.reduce((n,x)=>n+x.properties.length,0),crossFilePropertyPairs:pairs.filter(x=>x.crossFile).reduce((n,x)=>n+x.properties.length,0),exactPairs:exact.length,errors:errors.length};
  const report={structureSha256:initialStructure,markupSha256:initialMarkup,summary,method:"Same element/pseudo, active media/container, equal specificity and !important, shared effective physical CSSOM longhand (including logical aliases); per pair of rules, union of sampled states. Role is rendered area plus explicit shell/token/base classification.",samples,pairs,roles,unmatched,exact,errors};
  const file=resolve(process.argv[2]??join(tmpdir(),"simbly-css-audit.json"));
  writeFileSync(file,JSON.stringify(report,null,2));console.log(JSON.stringify(summary,null,2));console.log(file);
  if(summary.errors)process.exitCode=1;
  if(baseline)baseline.finish({errors,summary,viewportFilter});
  if(structuralHash()!==initialStructure||markupHash()!==initialMarkup){
    console.error("감사 도중 CSS 또는 화면 코드가 변경됐습니다.");process.exitCode=1;
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
