// Dependency-free reader for the CSS syntax used by Simbly (style rules, grouping at-rules,
// declarations, strings, comments, functions and selector lists). Offsets refer to the original file.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CSS_DIR = fileURLToPath(new URL("../web/css/", import.meta.url));
export const RESEARCH_CSS_DIR = fileURLToPath(new URL("../research/web/css/", import.meta.url));
export const FILE_ORDER = ["tokens","base","layout","components","home","memory","cpu","gpu","storage","records","research"].map(x=>x+".css");

function balancedEnd(s, start, open, close) {
  let depth = 1, quote = null;
  for (let i=start+1;i<s.length;i++) {
    const c=s[i];
    if (quote) { if(c==="\\") i++; else if(c===quote) quote=null; continue; }
    if(c==="'"||c==='"') { quote=c; continue; }
    if(c==="/"&&s[i+1]==="*") { const k=s.indexOf("*/",i+2); if(k<0) throw Error("unterminated comment"); i=k+1; continue; }
    if(c==="\\") { i++; continue; }
    if(c===open) depth++;
    if(c===close&&!--depth) return i;
    // Only a closing token decrements depth.
  }
  throw Error(`unbalanced ${open}`);
}

function scanTop(s, start, stops) {
  let quote=null, square=0, round=0;
  for(let i=start;i<s.length;i++) {
    const c=s[i];
    if(quote) { if(c==="\\") i++; else if(c===quote) quote=null; continue; }
    if(c==="'"||c==='"') { quote=c; continue; }
    if(c==="/"&&s[i+1]==="*") { const k=s.indexOf("*/",i+2); if(k<0) throw Error("unterminated comment"); i=k+1; continue; }
    if(c==="\\") { i++; continue; }
    if(c==="[") square++;
    else if(c==="]") square--;
    else if(c==="(") round++;
    else if(c===")") round--;
    else if(!square&&!round&&stops.includes(c)) return i;
  }
  return s.length;
}
export function splitTop(s, sep=",") {
  const out=[]; let i=0;
  while(i<=s.length) {const j=scanTop(s,i,sep); const val=s.slice(i,j).trim(); if(val) out.push(val); if(j===s.length)break;i=j+1;}
  return out;
}
export const uncomment = s => s.replace(/\/\*[\s\S]*?\*\//g,"");
export function declarations(body) {
  return splitTop(body,";").map(raw=>{
    const s=uncomment(raw).trim(), at=scanTop(s,0,":");
    if(at===s.length) return null;
    const property=s.slice(0,at).trim(), value=s.slice(at+1).trim();
    return { property, value:value.replace(/\s*!important\s*$/i,""), important:/!important\s*$/i.test(value) };
  }).filter(Boolean);
}
export function specificity(selector) {
  const sum=[0,0,0];
  const add=a=>a.forEach((v,i)=>sum[i]+=v);
  const max=list=>list.reduce((a,b)=>a[0]>b[0]||a[0]===b[0]&&(a[1]>b[1]||a[1]===b[1]&&a[2]>=b[2])?a:b,[0,0,0]);
  const ident = (s,i) => {while(i<s.length&&/[\w\u0080-\uffff-]/.test(s[i])) i++; return i;};
  for(let i=0;i<selector.length;) {
    const c=selector[i++];
    if(c==="#"||c===".") {sum[c==="#"?0:1]++;i=ident(selector,i);continue;}
    if(c==="[") {sum[1]++; i=balancedEnd(selector,i-1,"[","]")+1;continue;}
    if(c===":") {
      const pseudoElement=selector[i]===":";
      if(pseudoElement)i++;
      const end=ident(selector,i), name=selector.slice(i,end).toLowerCase(); i=end;
      let arg=null;
      if(selector[i]==="(") {const j=balancedEnd(selector,i,"(",")");arg=selector.slice(i+1,j);i=j+1;}
      if(pseudoElement||["before","after","first-letter","first-line"].includes(name)) {sum[2]++;continue;}
      if(name==="where")continue;
      if(["is","not","has","matches"].includes(name)&&arg!==null) {add(max(splitTop(arg).map(specificity)));continue;}
      sum[1]++;
      if(["nth-child","nth-last-child"].includes(name)&&arg&&/\sof\s/.test(arg)) add(max(splitTop(arg.split(/\sof\s/).slice(1).join(" of ")).map(specificity)));
      continue;
    }
    if(/[a-zA-Z_\u0080-\uffff-]/.test(c)) {sum[2]++; i=ident(selector,i);continue;}
  }
  return sum;
}

export function parseStylesheet(source,file="<css>") {
  const rules=[];
  function walk(from,to,context) {
    for(let i=from;i<to;) {
      if(/\s/.test(source[i])) {i++;continue;}
      if(source.startsWith("/*",i)) {i=source.indexOf("*/",i+2)+2;continue;}
      const j=scanTop(source,i,"{;}");
      if(j>=to) break;
      const header=uncomment(source.slice(i,j)).trim();
      if(source[j]===";"){i=j+1;continue;}
      if(source[j]==="}")break;
      const end=balancedEnd(source,j,"{","}");
      if(/^@(media|supports|container|layer|scope)\b/.test(header)) walk(j+1,end,[...context,header]);
      else if(!header.startsWith("@")) {
        const body=source.slice(j+1,end);
        rules.push({file,index:rules.length,line:source.slice(0,i).split("\n").length,start:i,end:end+1,header,context,body,selectors:splitTop(header),declarations:declarations(body)});
      }
      i=end+1;
    }
  }
  walk(0,source.length,[]);
  return rules;
}

export function readRules(dir=CSS_DIR) {
  const files=readdirSync(dir).filter(x=>x.endsWith(".css"));
  if(files.some(x=>!FILE_ORDER.includes(x))) throw Error("CSS file order not registered: "+files.filter(x=>!FILE_ORDER.includes(x)).join(", "));
  return FILE_ORDER.filter(x=>files.includes(x) || (dir===CSS_DIR && x==="research.css")).flatMap(file=>parseStylesheet(readFileSync(join(file==="research.css" && dir===CSS_DIR ? RESEARCH_CSS_DIR : dir,file),"utf8"),file));
}

export function exactOverlaps(rules) {
  const seen=new Map(), pairs=new Map();
  for(const r of rules)for(const selector of r.selectors)for(const d of r.declarations) {
    const key=JSON.stringify([r.context,selector,d.property,d.important]);
    const id=`${r.file}:${r.index}`;
    for(const other of seen.get(key)??[]) {
      const pair=[other,id].sort().join("|");
      (pairs.get(pair)??pairs.set(pair,new Set()).get(pair)).add(d.property);
    }
    if(!seen.has(key)) seen.set(key,[]);
    if(!seen.get(key).includes(id))seen.get(key).push(id);
  }
  return [...pairs].map(([pair,properties])=>({pair,properties:[...properties].sort()}));
}


// A stable signature of the active CSS rules. Comments and insignificant formatting
// are not part of the audit contract, but selector/declaration/order changes are.
export function structuralHash(rules = readRules()) {
  return createHash("sha256").update(JSON.stringify(rules.map(r=>[
    r.file,r.context,r.selectors,r.declarations.map(d=>[d.property,d.value,d.important]),
  ]))).digest("hex");
}

// CSS logical and physical properties may address the same used side/dimension.
// Map using the sampled element's writing mode and direction, not assumptions
// about the spelling of the declaration.
export function effectiveProperty(prop, writingMode="horizontal-tb", direction="ltr") {
  const horizontal=writingMode==="horizontal-tb";
  const blockStart=horizontal?"top":writingMode.endsWith("-rl")?"right":"left";
  const blockEnd=horizontal?"bottom":blockStart==="right"?"left":"right";
  const inlineStart=horizontal?(direction==="rtl"?"right":"left"):(direction==="rtl"?"bottom":"top");
  const inlineEnd=horizontal?(inlineStart==="left"?"right":"left"):(inlineStart==="top"?"bottom":"top");
  const side=(axis,end)=>axis==="block"?(end==="start"?blockStart:blockEnd):(end==="start"?inlineStart:inlineEnd);
  const dimension=axis=>(axis==="block")===horizontal?"height":"width";
  let m=/^(min-|max-)?(block|inline)-size$/.exec(prop);
  if(m)return (m[1]??"")+dimension(m[2]);
  m=/^(margin|padding|scroll-margin|scroll-padding|inset)-(block|inline)-(start|end)$/.exec(prop);
  if(m)return (m[1]==="inset"?"":m[1]+"-")+side(m[2],m[3]);
  m=/^border-(block|inline)-(start|end)-(width|style|color)$/.exec(prop);
  if(m)return "border-"+side(m[1],m[2])+"-"+m[3];
  m=/^border-(start|end)-(start|end)-radius$/.exec(prop);
  if(m){
    const sides=[side("block",m[1]),side("inline",m[2])];
    return "border-"+sides.sort((a,b)=>["top","bottom"].includes(a)?-1:["top","bottom"].includes(b)?1:0).join("-")+"-radius";
  }
  m=/^overflow-(block|inline)$/.exec(prop);
  if(m)return "overflow-"+(dimension(m[1])==="height"?"y":"x");
  return prop;
}

// Selector matching also depends on the rendered markup. Include the web source
// (not the archived/vendor stylesheet) so a DOM change requires a fresh crawl.
export function markupHash(root=fileURLToPath(new URL("../",import.meta.url))) {
  const paths=[];
  function walk(dir,prefix=""){
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      const relative=prefix+entry.name,absolute=join(dir,entry.name);
      if(entry.isDirectory())walk(absolute,relative+"/");
      else if(/\.(js|html)$/.test(entry.name)&&!entry.name.endsWith(".min.js"))paths.push(relative);
    }
  }
  walk(join(root,"web"),"web/");
  walk(join(root,"research/web"),"research/web/");
  paths.push("research/index.html");
  const hash=createHash("sha256");
  for(const p of paths.sort())hash.update(p+"\0").update(readFileSync(join(root,p))).update("\0");
  return hash.digest("hex");
}
