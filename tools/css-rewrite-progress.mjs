// Report measured audit history and actual stylesheet bytes. A stale capture
// is explicitly labelled; differences are not functional test failures.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseStylesheet,structuralHash,markupHash,readRules} from './css-rules.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const AUDIT='tools/CSS_AUDIT.json';
const SELF='tools/css-rewrite-progress.mjs';
const RETIRED='tools/CSS_REWRITE_RETIRED.json';
const dirs=['web/css','research/web/css'];
const git=(...args)=>execFileSync('git',['-C',ROOT,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const workingRead=p=>readFileSync(join(ROOT,p),'utf8');
const revisionRead=rev=>p=>git('show',`${rev}:${p}`);
function filesAt(rev){return rev?git('ls-tree','-r','--name-only',rev,'--',...dirs).trim().split('\n').filter(p=>p.endsWith('.css')):dirs.flatMap(d=>readdirSync(join(ROOT,d)).filter(n=>n.endsWith('.css')).map(n=>`${d}/${n}`));}

// Ignore selector strings (e.g. an attribute whose value happens to contain a
// dot). Count each style rule once if any branch references an old class.
export function selectorClasses(selector){
  const out=[];let quote=null;
  for(let i=0;i<selector.length;i++){
    const c=selector[i];if(quote){if(c==='\\')i++;else if(c===quote)quote=null;continue;}
    if(c==='"'||c==="'"){quote=c;continue;}
    if(c==='\\'){i++;continue;}
    if(c==='.') {const m=/^[\w-]+/.exec(selector.slice(i+1));if(m){out.push(m[0]);i+=m[0].length;}}
  }
  for(const m of selector.matchAll(/\[\s*class\s*~=\s*(["'])([\w-]+)\1\s*\]/g))out.push(m[2]);
  return out;
}
export const isNewClass=name=>/^(?:l|c|s|r)-[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:(?:__|--)[a-z][a-z0-9]*(?:-[a-z0-9]+)*){0,2}$/.test(name);
export function oldNameCounts(rules){
  const old=rules.filter(r=>r.selectors.some(s=>selectorClasses(s).some(n=>!isNewClass(n))));
  return {rules:old.length,selectors:old.reduce((n,r)=>n+r.selectors.filter(s=>selectorClasses(s).some(c=>!isNewClass(c))).length,0),names:[...new Set(old.flatMap(r=>r.selectors.flatMap(selectorClasses)).filter(n=>!isNewClass(n)))].sort()};
}
// Class-bearing source literals, including JS h() attributes and classList
// changes. Dynamic class values are additionally observed by the browser audit.
export function retiredClassViolations(rules,sources,retired){
  const dead=new Set(Object.keys(retired)),violations=[];
  for(const r of rules)for(const selector of r.selectors)for(const n of selectorClasses(selector))if(dead.has(n))violations.push({file:r.file,name:n,selector});
  for(const {file,source} of sources){
    const patterns=[/\b(?:class\s*[:=]|className\s*=)\s*(["'`])([^\n]*?)\1/g,/\bclassList\.(?:add|toggle|remove|replace|contains)\(\s*(["'])([^"']+)\1/g];
    for(const pattern of patterns)for(const m of source.matchAll(pattern))for(const n of m[2].split(/\s+/))if(dead.has(n))violations.push({file,name:n,literal:m[0]});
  }
  return violations;
}
function productSources(){
  const files=[];
  function walk(d){for(const e of readdirSync(join(ROOT,d),{withFileTypes:true})){if(e.name==='vendor')continue;const p=d+'/'+e.name;if(e.isDirectory())walk(p);else if(/\.(?:js|html)$/.test(e.name))files.push({file:p,source:workingRead(p)});}}
  walk('web');walk('research/web');files.push({file:'research/index.html',source:workingRead('research/index.html')});return files;
}
export function firstScreenCSS(read){
  const html=read('web/index.html');const paths=[...html.matchAll(/<link\b[^>]*>/gi)].flatMap(([tag])=>{
    const attrs=Object.fromEntries([...tag.matchAll(/\b([\w-]+)\s*=\s*(["'])(.*?)\2/g)].map(m=>[m[1].toLowerCase(),m[3]]));
    if(!attrs.rel?.split(/\s+/).includes('stylesheet'))return [];
    assert.ok(attrs.href&&/^css\/[\w-]+\.css(?:[?#].*)?$/.test(attrs.href),`지원하지 않는 첫 화면 CSS: ${attrs.href}`);return ['web/'+attrs.href.split(/[?#]/)[0]];
  });assert.ok(paths.length,'첫 화면 CSS 목록이 비어 있습니다.');
  return {files:paths.length,bytes:paths.reduce((n,p)=>n+Buffer.byteLength(read(p)),0)};
}
export function auditMetrics(record){
  const s=record.summary??{},e=record.rewriteCoverage??{};
  return {crossFile:e.crossFilePairs??null,withinFile:e.overlapPairs!=null?e.overlapPairs-e.crossFilePairs:null,
    wrongRole:s.wrongRoleRules??null,unmatched:e.unmatchedUnique??null,unmatchedBranches:e.unmatchedSelectors??null,
    crossFile780:s.crossFilePairs??null,withinFile780:s.overlapPairs!=null?s.overlapPairs-s.crossFilePairs:null,
    unmatched780:s.unmatchedUnique??null,unmatchedBranches780:s.unmatchedSelectors??null,
    visualStates:e.states??null,visualPassed:e.passed??null,visualStyleMismatches:e.visualStyleMismatches??null};
}
export function compareProgress(before,after){
  return Object.keys(before).filter(k=>typeof before[k]==='number'&&after[k]>before[k]).map(k=>({metric:k,before:before[k],after:after[k]}));
}
export function measure(rev=null){
  const read=rev?revisionRead(rev):workingRead;
  const audit=JSON.parse(read(AUDIT));
  const css=firstScreenCSS(read),rules=filesAt(rev).flatMap(p=>parseStylesheet(read(p),p)),old=oldNameCounts(rules);
  const auditCurrent=rev?null:audit.structureSha256===structuralHash(readRules())&&audit.markupSha256===markupHash();
  return {...auditMetrics(audit),auditCurrent,auditCapturedAt:audit.date??null,firstScreenCSSBytes:css.bytes,firstScreenCSSFiles:css.files,
    legacyRules:rules.filter(r=>r.context.includes('@layer legacy')||!r.context.some(c=>c.startsWith('@layer '))).length,
    oldNameRules:old.rules,oldNameSelectors:old.selectors,oldClassNames:old.names.length};
}
export function verifyProgress(){
  const head=git('rev-parse','HEAD').trim(),now=measure(),previous=measure(head);
  const comparisons=[{from:head,to:'작업 트리',before:previous,after:now}];
  // On CI and on a clean checkout compare the committed HEAD to its immediate
  // first parent as well. A dirty unrelated file must not bypass that check.
  let installed=false;try{git('cat-file','-e',`${head}:${SELF}`);installed=true;}catch{}
  if(installed){const parent=git('rev-parse','HEAD^1').trim();comparisons.unshift({from:parent,to:head,before:measure(parent),after:previous});}
  const retired=JSON.parse(workingRead(RETIRED));
  for(const [oldName,newName] of Object.entries(retired)){assert.ok(!isNewClass(oldName)&&isNewClass(newName),`퇴역 이름 등록 오류: ${oldName}`);}
  if(installed){const old=JSON.parse(revisionRead(head)(RETIRED));for(const [k,v] of Object.entries(old))assert.equal(retired[k],v,`퇴역 이름 기록 제거 금지: ${k}`);}
  const aliases=retiredClassViolations(filesAt(null).flatMap(p=>parseStylesheet(workingRead(p),p)),productSources(),retired);
  assert.deepEqual(aliases,[],'제거한 옛 클래스가 CSS 또는 마크업에 다시 나타났습니다.');
  const violations=comparisons.flatMap(c=>compareProgress(c.before,c.after).map(v=>({...v,from:c.from,to:c.to})));
  return {comparisons,violations};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const report=verifyProgress();console.log(JSON.stringify(report,null,2));}catch(error){console.error('CSS 진행 검사 실패:',error.message);process.exitCode=1;}
}
