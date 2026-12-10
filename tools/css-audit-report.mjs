// Publish a real crawl's compact, reproducible findings for the dependency-free test:v3 guard.
// No guessed results; the raw report must match the current CSS structure and contain no crawl errors.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readRules, exactOverlaps, structuralHash, markupHash, FILE_ORDER } from "./css-rules.mjs";

const ROOT=fileURLToPath(new URL("../",import.meta.url));
const WEB=join(ROOT,"web");
const DEFAULT=join(ROOT,"tools/CSS_AUDIT.json");

function webSources(){
  const out=[];
  function walk(dir,prefix=""){
    for(const e of readdirSync(dir,{withFileTypes:true})){
      const rel=prefix+e.name,p=join(dir,e.name);
      if(e.isDirectory())walk(p,rel+"/");
      else if(/\.(js|html)$/.test(e.name)&&!e.name.endsWith(".min.js"))
        out.push({file:rel,lines:readFileSync(p,"utf8").split("\n")});
    }
  }
  walk(WEB,"web/");walk(join(ROOT,"research/web"),"research/web/");
  out.push({file:"research/index.html",lines:readFileSync(join(ROOT,"research/index.html"),"utf8").split("\n")});return out;
}
const ruleId=r=>r.file+":"+r.index;
const exactCross=rules=>exactOverlaps(rules).filter(p=>{
  const [a,b]=p.pair.split("|");return a.split(":")[0]!==b.split(":")[0];
});
const areaCounts=(record,file)=>({
  withinFile:record.withinFile.filter(r=>r.a.startsWith(file+":")).length,
  wrongRoleRules:new Set(record.roles.filter(r=>r.file===file).map(r=>r.rule)).size,
  unmatchedUnique:new Set(record.unmatched.filter(r=>r.file===file).map(r=>r.selector)).size,
});
export function makeAuditRecord(raw,previous=null){
  const rules=readRules(),hash=structuralHash(rules);
  if(raw.structureSha256!==hash)throw Error("감사 결과와 현재 CSS 구조가 다릅니다. 현재 파일로 다시 크롤링하세요.");
  if(raw.markupSha256&&raw.markupSha256!==markupHash())throw Error("감사 당시와 현재 화면 코드가 다릅니다.");
  if(raw.summary.errors||raw.errors?.length)throw Error("감사 크롤링 오류가 남았습니다. 오류를 수정하고 다시 실행하세요.");
  const map=new Map(rules.map(r=>[ruleId(r),r]));
  const cross=raw.pairs.filter(p=>p.crossFile).map(p=>{
    const [a,b]=[map.get(p.a),map.get(p.b)];
    const cond=[...new Set([...a.context,...b.context])];
    return {...p,context:[a.context,b.context],reason:cond.length?
      `동시 성립하는 조건(${cond.join(" · ")})에서 실제 같은 속성의 우선순위가 같다. 조건별 원래 덮어쓰기 순서를 보존해야 하므로 추가 통합 검증이 필요하다.`:
      "서로 다른 컴포넌트/화면의 기본값과 후속 변형 규칙이 같은 요소에서 만난다. 현재 우선순위를 바꾸지 않고 통합할 근거가 아직 충분하지 않다."};
  });
  const withinFile=raw.pairs.filter(p=>!p.crossFile).map(p=>{
    const [a,b]=[map.get(p.a),map.get(p.b)];
    const conditionDiff=JSON.stringify(a.context)!==JSON.stringify(b.context);
    return {...p,context:[a.context,b.context],reason:conditionDiff?
      "기본값과 조건별 변형이 겹치는 구간에서 원래 CSS 덮어쓰기를 유지한다. 서로 다른 반응형/미디어 조건을 하나로 지우면 다른 구간의 결과가 변한다.":
      "서로 다른 선택자 범위가 같은 요소에서 만난다. 각 범위의 다른 요소에 필요한 선언도 있으므로 단순 삭제하지 않고 한 역할 파일에서 원래 순서를 유지한다."};
  });
  const sources=webSources();
  const unmatched=raw.unmatched.map(u=>{
    const classes=[...new Set([...u.selector.matchAll(/\.([\w-]+)/g)].map(x=>x[1]))];
    const references=[];
    // Keep source locations for investigation, not a false claim of reachability.
    for(const cls of classes.slice(-3)){
      let found=0;
      for(const s of sources){
        for(const [i,line] of s.lines.entries()){
          if(line.includes(cls)&&found<2){references.push({class:cls,file:s.file,line:i+1});found++;}
        }
        if(found>=2)break;
      }
    }
    let reason="크롤링에서 실제 DOM 매칭을 확인하지 못했다. 코드 참조 또는 선택자 조합의 도달 여부를 더 검증해야 하므로 삭제하지 않았다.";
    if(/\b(?:blane|blender-stage|blender-)/.test(u.selector))reason="Blender 연구 화면은 현재 검증 게이트 대기 상태이며, 실행 장면은 조건이 충족될 때만 만들어진다. 근거 상태는 변경하지 않았다.";
    else if(/:(?:hover|focus|active|checked|disabled|empty|focus-visible)\b|\[(?:open|hidden|aria-|data-)/.test(u.selector))reason="특정 상호작용 또는 상태 속성을 요구한다. 이 정확한 조건 조합은 샘플에서 맞지 않았으며 생성 불가능으로 단정할 수 없다.";
    else if(u.context.length)reason=`조건 ${u.context.join(" · ")}에서 해당 DOM 조합이 관찰되지 않았다. 다른 크기·상태에서의 생성 불가능은 확인되지 않았다.`;
    return {...u,reason,references};
  });
  const roles=raw.roles.map(r=>{
    const rule=map.get(r.rule),edges=raw.pairs.filter(p=>p.a===r.rule||p.b===r.rule);
    return {...r,context:rule.context,properties:rule.declarations.map(d=>d.property),reason:rule.selectors.length>1?
      "이 규칙은 여러 선택자에 선언을 공유한다. 선택자 일부의 역할은 다른 파일이지만, 공유 컴포넌트 또는 동일 우선순위 관계를 보존해야 한다.":
      edges.length?
        `같은 요소의 속성을 덮어쓰는 관계 ${edges.length}개가 있어 역할 이동 시 우선순위 재검증이 필요하다.`:
        "선택자 이름/관찰 화면 기준 소유 역할과 현재 파일이 다르다. 적용 범위 전체의 이동 검증이 아직 필요하다.",
      related:edges.slice(0,5).map(p=>p.a===r.rule?p.b:p.a)};
  });
  const record = {
    schema:"simbly-css-audit-1",structureSha256:hash,markupSha256:markupHash(),
    date:new Date().toISOString().slice(0,10),
    method:raw.method,summary:raw.summary,
    viewportStates:raw.samples.length,
    crossFile:cross,withinFile,roles,unmatched,exactCross:exactCross(rules),
    ...(previous?{before:previous.summary}:{}),
  };
  if(previous?.withinFile || previous?.areaSummary) record.areaSummary=FILE_ORDER.map(file=>({
    file,
    before:previous.withinFile?areaCounts(previous,file):previous.areaSummary.find(r=>r.file===file).before,
    after:areaCounts(record,file),
  }));
  return record;
}
export function verifyAuditRecord(report,rules=readRules()){
  const problems=[];
  if(report.schema!=="simbly-css-audit-1")problems.push("감사 형식이 다릅니다.");
  if(report.structureSha256!==structuralHash(rules))problems.push("CSS 규칙이 바뀌었습니다. 실제 브라우저 감사로 새 겹침/역할 이탈을 확인하세요.");
  if(report.markupSha256!==markupHash())problems.push("화면 코드가 바뀌었습니다. 선택자 매칭을 다시 검증하세요.");
  if(JSON.stringify(report.exactCross)!==JSON.stringify(exactCross(rules)))problems.push("파일 사이의 동일 선택자·조건·속성 겹침이 바뀌었습니다.");
  if(report.summary.crossFilePairs!==report.crossFile.length||report.summary.overlapPairs!==report.crossFile.length+report.withinFile.length)problems.push("겹침 수와 개별 목록이 일치하지 않습니다.");
  if(report.summary.wrongRoleSelectors!==report.roles.length||report.summary.wrongRoleRules!==new Set(report.roles.map(r=>r.rule)).size)problems.push("역할 이탈 수와 목록이 일치하지 않습니다.");
  if(report.summary.unmatchedSelectors!==report.unmatched.length||report.summary.unmatchedUnique!==new Set(report.unmatched.map(r=>r.selector)).size)problems.push("미확인 선택자 수와 목록이 일치하지 않습니다.");
  if([...report.crossFile,...report.withinFile,...report.roles,...report.unmatched].some(x=>!x.reason))problems.push("남은 항목의 개별 이유가 누락됐습니다.");
  if(report.summary.errors)problems.push("크롤링 오류가 있습니다.");
  if(report.areaSummary&&(JSON.stringify(report.areaSummary.map(r=>r.file))!==JSON.stringify(FILE_ORDER)||
    report.areaSummary.some(r=>JSON.stringify(r.after)!==JSON.stringify(areaCounts(report,r.file)))))
    problems.push("파일별 감사 집계와 개별 목록이 일치하지 않습니다.");
  if(report.cleanup&&Object.values(report.cleanup).flat().some(r=>!r.reason))
    problems.push("정리 근거가 누락됐습니다.");
  if(report.before){
    for(const key of ["overlapPairs","crossFilePairs","wrongRoleRules","unmatchedUnique"])
      if(report.summary[key]>report.before[key])problems.push(`정리 전보다 ${key}가 늘었습니다.`);
  }
  return problems;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [rawPath,output=DEFAULT,beforePath]=process.argv.slice(2);
  if(!rawPath)throw Error("사용법: node tools/css-audit-report.mjs <실제 감사 JSON> [보고서 경로] [정리 전 감사 JSON]");
  const raw=JSON.parse(readFileSync(rawPath,"utf8"));
  const old=existsSync(output)?JSON.parse(readFileSync(output,"utf8")):null;
  const before=beforePath?JSON.parse(readFileSync(beforePath,"utf8")):old?.before?{summary:old.before,areaSummary:old.areaSummary}:null;
  const record=makeAuditRecord(raw,before);
  if(old?.cleanup&&old.structureSha256===record.structureSha256)record.cleanup=old.cleanup;
  // A committed report is an exception inventory, not a permission to add new
  // cross-file overlaps. Any structural change must be freshly audited.
  // One finding per line keeps the tracked exception inventory reviewable.
  const fields=Object.entries(record).map(([key,value])=>{
    const indent=text=>text.replaceAll("\n","\n  ");
    const serialized=Array.isArray(value)?
      (value.length?"[\n"+value.map(row=>"    "+JSON.stringify(row)).join(",\n")+"\n  ]":"[]"):
      indent(JSON.stringify(value,null,2));
    return "  "+JSON.stringify(key)+": "+serialized;
  });
  writeFileSync(output,"{\n"+fields.join(",\n")+"\n}\n");
  console.log(JSON.stringify(record.summary,null,2));
}
