import { test, expect } from "@playwright/test";
import { collectErrors, STORE_KEY } from "./support.mjs";
import { loadAll } from "../helpers.mjs";
import { solveRender } from "../../research/engine/solver.mjs";
import { newPilot, submitPilotAnswers, formsFor } from "../../research/engine/usability/pilot.mjs";

test("연구 진입점과 서비스 바닥글 링크는 별도 연구 페이지를 연다",async({page})=>{
  const errors=collectErrors(page);
  await page.goto("/web/#/");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  await page.locator(".l-footer__research summary").click();
  const link=page.locator('.l-footer__research a[href*="#/lab"]');
  await expect(link).toHaveAttribute("href","/research/index.html#/lab");
  await link.click();
  await page.waitForURL(u=>u.pathname==="/research/index.html"&&u.hash==="#/lab");
  await expect(page.locator("main h1")).toBeVisible();
  expect(errors).toEqual([]);
});
test("연구 진입 주소만 열면 연구 시작 화면이 열린다",async({page})=>{
  await page.goto("/research/index.html");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  await expect(page.locator("main h1")).toHaveText("작업으로 사양 차이 보기");
});
test("작업과 기준에서 연구 기록을 펼치면 기존 내용이 보인다",async({page})=>{
  await page.goto("/web/#/my-specs");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  await page.locator(".research-goals summary").focus();
  await page.locator(".research-goals summary").press("Enter");
  await expect(page.locator(".research-goals .spec-doc-wrap .empty")).toContainText("아직 저장한 기준이 없습니다");
  await expect(page.locator(".research-goals")).toHaveAttribute("open","");
  await expect(page.locator(".research-goals summary")).toBeFocused();
});
test("진행 중인 점검은 예전 서비스 주소에서도 체험과 기록을 유지한다",async({page})=>{
  let active=newPilot({id:"p-test-00000001",mode:"rehearsal",seed:1,startedAt:"2026-12-07T09:00:00Z",consent:true,requirementsVersion:"2026-12-02.1",catalogCheckedAt:"2026-12-02"});
  const answers=Object.fromEntries(formsFor(active.protocol)[active.formOrder[0]].map(([id])=>[id,"unknown"]));
  active=submitPilotAnswers(active,"before",answers,2000);
  await page.addInitScript(value=>{if(!localStorage.getItem("simbly.usability-pilot.1"))localStorage.setItem("simbly.usability-pilot.1", JSON.stringify({active:value,sessions:[]}));},active);
  await page.goto("/v3/web/#/studio/memory");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  await expect(page.locator(".pilot-active-bar")).toBeVisible();
  await expect(page.locator(".pilot-active-bar")).toContainText("리허설 진행 중");
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("simbly.usability-pilot.1")).active);
  expect(saved.id).toBe(active.id);
  expect(saved.exploration.events.some(e=>e.event==="memory")).toBe(true);
});
test("서비스 첫 화면과 네 체험은 연구 파일을 요청하지 않는다",async({page})=>{
  const requests=[];
  page.on("request",req=>requests.push(new URL(req.url()).pathname));
  await page.goto("/web/#/");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  for(const experience of ["memory","cpu","gpu","storage"]){
    await page.goto("/web/#/studio/"+experience);
    await expect(page.locator("html")).toHaveAttribute("data-ready","true");
    await expect(page.locator("main h1")).toBeVisible();
  }
  expect(requests.filter(path=>path.startsWith("/research/"))).toEqual([]);
});
test("예전 연구 기준은 분리된 화면에서 읽히고 원래 저장 형식도 유지된다",async({page})=>{
  const {packs,registry}=loadAll();
  const result=solveRender({criterion:{maxSeconds:1.5,workers:8,background:0},packs,registry});
  const spec={id:"legacy-research",createdAt:"2026-11-30T10:00:00.000Z",simulation:"render-job",result};
  await page.addInitScript(({key,spec})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({specs:[spec],experienced:["render-job"]}));},{key:STORE_KEY,spec});
  await page.goto("/web/#/my-specs");
  await expect(page.locator("html")).toHaveAttribute("data-ready","true");
  await page.locator(".research-goals summary").click();
  await expect(page.locator('[data-spec="legacy-research"]')).toContainText(result.requirement.statement);
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).specs,STORE_KEY)).toEqual([spec]);
});
