// Local Markdown and HTML document links/images. No network access or dependencies.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve, relative, extname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=fileURLToPath(new URL("../../",import.meta.url));
const EXCLUDED=new Set([".git","node_modules",".runtime",".vercel",".results","playwright-report","dist","__pycache__"]);
function walk(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const p=join(dir,e.name);
    if(e.isDirectory()&&!EXCLUDED.has(e.name))return walk(p);
    return e.isFile()&&e.name!=="AGENTS.md"&&/\.(md|html)$/i.test(e.name)?[p]:[];
  });
}
function uncode(s) {
  let fence=null;
  return s.split("\n").map(line=>{
    const m=/^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if(m){if(!fence)fence=m[1];else if(m[1][0]===fence[0]&&m[1].length>=fence.length)fence=null;return "";}
    return fence?"":line;
  }).join("\n").replace(/<!--[\s\S]*?-->/g,m=>m.replace(/[^\n]/g," "));
}
function targetOf(s) {
  s=s.trim();
  if(s.startsWith("<"))return s.slice(1,s.indexOf(">"));
  // Markdown destination followed by an optional quoted title. Escaped spaces belong to the path.
  let t="";
  for(let i=0;i<s.length;i++){
    if(s[i]==="\\"&&i+1<s.length){t+=s[++i];continue;}
    if(/\s/.test(s[i]))break;
    t+=s[i];
  }
  return t;
}
export function extractLinks(source,filename="doc.md") {
  const markdown=filename.endsWith(".md"), text=markdown?uncode(source):source;
  const links=[];
  const add=(target,index)=>{if(target)links.push({target,line:text.slice(0,index).split("\n").length});};
  if(markdown){
    for(const m of text.matchAll(/\]\(/g)){
      const start=m.index+2;
      let depth=1,i=start,angle=false,quote=null;
      for(;i<text.length;i++){
        const c=text[i];
        if(c==="\\"){i++;continue;}
        if(c==="\n"&&!angle&&!quote)break;
        if(quote){if(c===quote)quote=null;continue;}
        if(c==="<"&&i===start)angle=true;
        if(c===">")angle=false;
        if(angle)continue;
        if((c==='"'||c==="'")&&/\s/.test(text[i-1])){quote=c;continue;}
        if(c==="(")depth++;
        if(c===")"&&--depth===0)break;
      }
      if(depth===0)add(targetOf(text.slice(start,i)),m.index);
    }
    for(const m of text.matchAll(/^\s{0,3}\[[^\]\n]+\]:\s*(.+)$/gm))add(targetOf(m[1]),m.index);
  }
  // Markdown may contain HTML anchors/images. HTML documents also reference scripts/stylesheets.
  for(const tag of text.matchAll(/<(?:a|img|link|script|source|video|audio|iframe)\b[^>]*>/gi)){
    for(const m of tag[0].matchAll(/\s(href|src|poster|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
      const value=m[2]??m[3]??m[4];
      if(m[1].toLowerCase()==="srcset"&&!value.startsWith("data:"))
        for(const source of value.split(","))add(source.trim().split(/\s+/)[0],tag.index);
      else add(value,tag.index);
    }
  }
  return links;
}
function slug(s){
  return s.trim().toLowerCase().replace(/<[^>]+>/g,"").replace(/[^\p{L}\p{N}\p{M}\s_-]/gu,"").replace(/\s/g,"-");
}
function anchors(file){
  const content=uncode(readFileSync(file,"utf8"));
  const ids=new Set(), counts=new Map();
  for(const m of content.matchAll(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm)){
    const base=slug(m[1]),n=counts.get(base)??0;counts.set(base,n+1);ids.add(n?base+"-"+n:base);
  }
  for(const m of content.matchAll(/\b(?:id|name)=["']([^"']+)["']/g))ids.add(m[1]);
  return ids;
}
export function checkLinks(root=ROOT){
  const broken=[],files=walk(root);
  let checked=0;
  for(const file of files){
    for(const link of extractLinks(readFileSync(file,"utf8"),file)){
      const value=link.target;
      if(/^[a-z][a-z\d+.-]*:|^\/\//i.test(value))continue;
      // SPA routes are hash fragments, not filesystem paths. A query-only reference
      // points to the current document and is valid by construction.
      if(value.startsWith("#/")||value.startsWith("?"))continue;
      let target,fragment;
      try{
        const [path,hash]=value.split("#",2);
        const local=decodeURIComponent(path.split("?")[0]);
        fragment=hash?decodeURIComponent(hash):null;
        target=local?(local.startsWith("/")?resolve(root,"."+local):resolve(dirname(file),local)):file;
      }catch(e){broken.push({...link,file:relative(root,file),reason:"잘못된 URL 인코딩"});continue;}
      checked++;
      if(relative(root,target).startsWith("..")||isAbsolute(relative(root,target))||!existsSync(target)){
        broken.push({...link,file:relative(root,file),reason:"저장소 안에 대상 없음"});
      }else if(fragment&&!fragment.startsWith("/")&&statSync(target).isFile()&&/\.(md|html)$/i.test(target)&&!anchors(target).has(fragment)){
        broken.push({...link,file:relative(root,file),reason:"문서 앵커 없음"});
      }
    }
  }
  return {documents:files.length,checked,broken};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=checkLinks();
  console.log(JSON.stringify(result,null,2));
  if(result.broken.length)process.exitCode=1;
}
