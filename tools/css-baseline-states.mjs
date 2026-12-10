// Additional reachable but previously undersampled states. Each scenario starts
// with isolated synthetic browser storage; no real user records are read.
import { newPilot, submitPilotAnswers, formsFor, logPilotEvent, REQUIRED_EXPOSURE } from "../research/engine/usability/pilot.mjs";

import { loadAll } from "../tests/helpers.mjs";
import { solveRender } from "../research/engine/solver.mjs";

const STORE = "simbly.v3.state.2";
const pilotKey = "simbly.usability-pilot.1";
export async function captureRareStates(page, base, open, sample, errors, width, theme) {
  async function fresh(seed={}) {
    // Leave the app before writing fixture storage. Active research sessions
    // persist on pagehide, so seeding while an old app is mounted can clobber it.
    const reset=new URL("/__css-baseline-reset",base).href;
    await page.route(reset,r=>r.fulfill({contentType:"text/html",body:"<!doctype html><title>Baseline reset</title>"}));
    try{await page.goto(reset);await page.evaluate(values=>{localStorage.clear();sessionStorage.clear();for(const [k,v] of Object.entries(values))localStorage.setItem(k,v);},seed);}
    finally{await page.unroute(reset);}
  }
  async function scenario(route, state, action, seed={}, query="") {
    try {
      await fresh(seed);
      await open(page,base,route,query);
      await action();
      await sample(page,route,state,"rare");
    } catch(error) { errors.push({route,state,width,theme,error:String(error)}); }
  }
  await scenario("#/없는-주소","rare-unknown-route",async()=>page.locator("main h1").waitFor());
  await scenario("#/","rare-recovery-error",async()=>page.locator(".storage-notice:visible").waitFor(),{[STORE]:'{"service": {"choices": {"cpu": '});
  await scenario("#/my-specs","rare-empty-records",async()=>page.locator(".records-page").waitFor());
  await scenario("#/my-specs","rare-empty-research-records",async()=>{
    await page.locator(".research-goals summary").click();
    await page.locator(".research-goals .spec-doc-wrap .empty").waitFor();
  });
  for(const [route,state,pattern] of [["#/simulations","rare-research-module-error","**/views/simulations.js*"],["#/lab","rare-research-css-error","**/css/research.css*"]]) {
    await fresh();
    await page.route(pattern,r=>r.abort());
    try { await open(page,base,route);await page.getByRole("heading",{name:"화면을 불러오지 못했습니다"}).waitFor();await sample(page,route,state,"rare"); }
    catch(error){errors.push({route,state,width,theme,error:String(error)});}
    finally{await page.unroute(pattern);}
  }
  await scenario("#/studio/memory","rare-memory-empty",async()=>{
    await page.locator('[data-action="clear"]').click();
  });
  await scenario("#/studio/memory","rare-memory-preset-selected",async()=>{
    await page.locator(".memory-demand-shortcut").click();
    const preset=page.locator(".memory-presets button").first();await preset.click();await preset.hover();
  });
  await scenario("#/studio/memory","rare-memory-input-keyboard",async()=>{
    await page.locator(".memory-demand-shortcut").click();
    const input=page.locator(".memory-demand-value input:visible").first();await input.focus();await page.keyboard.press("ArrowUp");
  });
  await scenario("#/studio/memory","rare-work-profile-error",async()=>{
    await page.locator(".work-profile-button").click();
    await page.locator(".work-profile-dialog button[type=submit]").click();
    await page.locator(".work-profile-error:visible").waitFor();
  });
  await scenario("#/studio/memory","rare-work-profile-keyboard",async()=>{
    await page.locator(".work-profile-button").click();
    await page.locator(".work-profile-app input").first().focus();await page.keyboard.press("Space");
  });
  await scenario("#/studio/memory","rare-capacity-keyboard",async()=>{
    const input=page.locator('input[name="memory-capacity"]').first();await input.focus();await page.keyboard.press("Space");
  });
  await scenario("#/studio/cpu","rare-cpu-running",async()=>{
    await page.locator('[data-action="run"]').click();await page.clock.runFor(700);
  });
  await scenario("#/studio/cpu","rare-cpu-paused",async()=>{
    await page.locator('[data-action="run"]').click();await page.clock.runFor(700);await page.locator('[data-action="run"]').click();await page.locator('.transport[data-state="paused"]').waitFor();
  });
  await scenario("#/studio/gpu","rare-gpu-pointer-drag",async()=>{
    const scene=page.locator(".scene:visible").first();const r=await scene.boundingBox();if(!r)throw Error("장면 없음");
    await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+18,r.y+r.height/2);await page.clock.runFor(80);
    await sample(page,"#/studio/gpu","rare-gpu-drag-active","rare");await page.mouse.up();
  });
  await scenario("#/studio/gpu","rare-gpu-choice-keyboard",async()=>{
    const input=page.locator('input[name="enough-gpu"]').first();await input.focus();await page.keyboard.press("Space");
  });
  await scenario("#/studio/storage","rare-storage-full-alert",async()=>{
    const add=page.getByRole("button",{name:"대형 게임 1개 추가",exact:true});
    for(let i=0;i<10&&!await page.locator(".storage-full-alert").isVisible();i++)await add.click();
    await page.locator(".storage-full-alert:visible").waitFor();await page.locator(".storage-full-close").hover();
  });
  await scenario("#/studio/storage","rare-copy-complete",async()=>{
    await page.getByRole("tab",{name:"파일 옮기기"}).click();await page.locator('[data-action="copy-run"]').click();await page.clock.runFor(32);await page.clock.fastForward(60000);
    await page.locator('.copy-lane[data-state="done"]').first().waitFor();
  });
  await scenario("#/compare/memory","rare-archive-confirm",async()=>{
    await page.locator(".comparison-saved > summary").click();
    await page.locator('[data-action="clear-choices"]').click();await page.locator(".configuration-confirm[open]").waitFor();
  },{},"?preview=creator");
  await scenario("#/compare/cpu","rare-compare-replay",async()=>{await page.locator(".compare-replay > summary").click();await page.locator(".comparison-details > summary").click();});
  await scenario("#/studio/storage","rare-copy-refused",async()=>{
    const add=page.getByRole("button",{name:"대형 게임 1개 추가",exact:true});
    for(let i=0;i<5;i++)await add.click();
    await page.getByRole("tab",{name:"파일 옮기기"}).click();
    await page.locator('[name="copy-size"][data-value="game"]').click();
    await page.locator('.copy-lane[data-refused="true"]').first().waitFor();
  });
  let active=newPilot({id:"p-baseline-000001",mode:"rehearsal",seed:1,startedAt:"2026-12-07T09:00:00Z",consent:true,requirementsVersion:"2026-12-02.1",catalogCheckedAt:"2026-12-02"});
  const pilotStorage=(active,sessions=[])=>({[pilotKey]:JSON.stringify({active,sessions})});
  await scenario("#/usability","rare-pilot-consent-error",async()=>{
    await page.locator(".pilot-start button[type=submit]").click();
    await page.locator(".review-error:visible").waitFor();
  },{},"?qaStore=isolated");
  await scenario("#/usability","rare-pilot-before",async()=>{
    await page.locator(".pilot-questions input").first().focus();await page.keyboard.press("Space");
  },pilotStorage(active));
  const answers=Object.fromEntries(formsFor(active.protocol)[active.formOrder[0]].map(([id])=>[id,"unknown"]));
  active=submitPilotAnswers(active,"before",answers,2000);
  const pilotSeed={[pilotKey]:JSON.stringify({active,sessions:[]})};
  await scenario("#/studio/memory","rare-active-pilot-bar",async()=>page.locator(".pilot-active-bar:visible").waitFor(),pilotSeed);
  await scenario("#/usability","rare-pilot-exploration",async()=>page.locator(".pilot-explore:visible").waitFor(),pilotSeed);
  for(const event of REQUIRED_EXPOSURE)active=logPilotEvent(active,event,2000);
  await scenario("#/usability","rare-pilot-after",async()=>{
    await page.getByRole("button",{name:"체험을 마치고 질문에 답하기"}).click();
    await page.locator(".pilot-questions").waitFor();
  },pilotStorage(active));
  const after={...active,phase:"after"};
  const decision=submitPilotAnswers(after,"after",Object.fromEntries(formsFor(after.protocol)[after.formOrder[1]].map(([id])=>[id,"unknown"])),2000);
  await scenario("#/usability","rare-pilot-decision",async()=>page.locator('input[name="choice"][value="recommended"]').waitFor(),pilotStorage(decision));
  await scenario("#/usability","rare-pilot-results",async()=>{
    for(const [k,v] of Object.entries({choice:"recommended",reason:"requirements",ease:"4",confidence:"4",friction:"none"}))await page.locator(`input[name="${k}"][value="${v}"]`).check();
    await page.locator(".pilot-questions button[type=submit]").click();await page.locator(".pilot-score").waitFor();
    await sample(page,"#/usability","rare-pilot-score","rare");
    await page.getByRole("link",{name:"진행자 결과로"}).click();await page.getByRole("heading",{name:"사용성 점검 결과"}).waitFor();
  },pilotStorage(decision));
  const {packs,registry}=loadAll();
  const result=solveRender({criterion:{maxSeconds:1.5,workers:8,background:0},packs,registry});
  const spec={id:"baseline-research",createdAt:"2026-11-30T10:00:00.000Z",simulation:"render-job",result};
  await scenario("#/my-specs","rare-saved-research",async()=>{
    await page.locator(".research-goals summary").click();await page.locator('[data-spec="baseline-research"]').waitFor();
  },{[STORE]:JSON.stringify({specs:[spec],experienced:["render-job"]})});
  await page.emulateMedia({reducedMotion:"no-preference"});
  try{
    await scenario("#/studio/cpu","rare-motion-default",async()=>page.locator("main h1").waitFor());
    await scenario("#/studio/memory","rare-motion-dialog",async()=>page.locator(".memory-demand-shortcut").click());
  }finally{await page.emulateMedia({reducedMotion:"reduce"});}
  await fresh();
}
