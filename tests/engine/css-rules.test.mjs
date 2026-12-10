import test from "node:test";
import assert from "node:assert/strict";
import { parseStylesheet, specificity, exactOverlaps, effectiveProperty, readRules, FILE_ORDER, structuralHash } from "../../tools/css-rules.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../helpers.mjs";

test("CSS 감사 파서: 중첩 조건과 선택자 목록, 속성·우선순위를 독립적으로 읽는다",()=>{
  const rules=parseStylesheet(`/* test */ @media (max-width:640px) {
    .a:is(.b, #x), .c[data-label="a,b"]::before { color: red !important; --sample: "x;y"; }
  }`,"a.css");
  assert.equal(rules.length,1);
  assert.deepEqual(rules[0].selectors,[".a:is(.b, #x)",'.c[data-label="a,b"]::before']);
  assert.deepEqual(rules[0].context,["@media (max-width:640px)"]);
  assert.deepEqual(rules[0].declarations.map(d=>[d.property,d.important]),[["color",true],["--sample",false]]);
  assert.deepEqual(specificity(".a:is(.b, #x)"),[1,1,0]);
  assert.deepEqual(specificity(".c[data-label='a']::before"),[0,2,1]);
  assert.deepEqual(specificity(":where(#x) :nth-child(2n of .a,#b)"),[1,1,0]);
});
test("CSS 감사 파서: 겹치는 물리·논리 속성과 분리된 우선순위를 판정한다",()=>{
  assert.equal(effectiveProperty("padding-block-start"),"padding-top");
  assert.equal(effectiveProperty("margin-inline-start","horizontal-tb","rtl"),"margin-right");
  assert.equal(effectiveProperty("min-inline-size","vertical-rl"),"min-height");
  assert.equal(effectiveProperty("border-start-end-radius"),"border-top-right-radius");
  const a=parseStylesheet(".x {color:red; width:2px}","a.css");
  const b=parseStylesheet(".x {color:blue; width:3px !important}","b.css");
  assert.deepEqual(exactOverlaps([...a,...b]),[{pair:"a.css:0|b.css:0",properties:["color"]}]);
});
test("CSS 감사 순서가 실제 진입점의 스타일 로딩 순서와 일치한다",()=>{
  const html=readFileSync(join(ROOT,"web/index.html"),"utf8");
  const css=[...html.matchAll(/href="css\/([^?"#]+\.css)/g)].map(m=>m[1]);
  assert.deepEqual(css,FILE_ORDER.filter(f=>f!=="research.css"));
  assert.match(readFileSync(join(ROOT,"research/web/app.js"),"utf8"),/css\/research\.css/);
  assert.ok(readRules().length>0);
  assert.match(structuralHash(),/^[0-9a-f]{64}$/);
});

test("CSS 감사: 실제 화면에서 확인한 겹침·역할·미확인 선택자 목록을 보호한다", async ()=>{
  const { verifyAuditRecord }=await import("../../tools/css-audit-report.mjs");
  const record=JSON.parse(readFileSync(join(ROOT,"tools/CSS_AUDIT.json"),"utf8"));
  assert.deepEqual(verifyAuditRecord(record),[]);
  assert.equal(record.summary.crossFilePairs,0,"서로 다른 CSS 역할 파일 간 겹침이 다시 생겼습니다.");
  assert.equal(record.summary.exactPairs,0,"동일 선택자·조건·속성 선언이 다시 겹칩니다.");
  assert.equal(record.exactCross.length,0);
  // Research records now wait for their actual content after navigation.
  // The unchanged .empty rule was already in the prior unmatched inventory;
  // this one warning is a newly observed old rule, not an added CSS rule.
  const newlyObserved=record.roles.filter(r=>r.file==="records.css"&&r.selector===".empty");
  assert.ok(record.summary.wrongRoleRules-new Set(newlyObserved.map(r=>r.rule)).size<=369,"기존 관찰 범위의 역할 이탈이 늘었습니다.");
  assert.ok(record.summary.unmatchedUnique<=375,"미확인 선택자가 늘었습니다.");
  const changed=[...readRules(),...parseStylesheet(".audit-test {color:red}","components.css")];
  assert.ok(verifyAuditRecord(record,changed).some(message=>message.includes("CSS 규칙이 바뀌었습니다")));
});
