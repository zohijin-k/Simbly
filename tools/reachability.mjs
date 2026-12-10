// Static inventory of local browser modules and styles. Dynamic route tables use
// literal module paths; resolve those as well as static and dynamic imports.
// No dependency or inference from a filename alone.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT=fileURLToPath(new URL("../",import.meta.url));
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const p=join(dir,e.name);
  if(e.isDirectory()&&![".results","node_modules","dist"].includes(e.name))return walk(p);
  return e.isFile()?[p]:[];
});
const rel=p=>relative(ROOT,p).split("\\").join("/");
const resolveReference=(file,ref)=>{
  const path=ref.split(/[?#]/)[0];
  if(!path||/^(?:https?:|data:|blob:)/.test(path))return null;
  const abs=path.startsWith("/")?join(ROOT,path.slice(1)):resolve(dirname(file),path);
  return abs.startsWith(ROOT)&&existsSync(abs)&&statSync(abs).isFile()?abs:null;
};
function references(file){
  const source=readFileSync(file,"utf8"),result=new Set();
  const add=ref=>{const p=resolveReference(file,ref);if(p)result.add(p);};
  if(file.endsWith(".html")){
    for(const m of source.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g))add(m[1]);
  }else if(/\.m?js$/.test(file)){
    for(const m of source.matchAll(/["']((?:(?:\.\.?\/)+|\/)[^"'\n]+?\.(?:m?js|css|html|json|png|jpg|svg)(?:\?[^"']*)?)["']/g))add(m[1]);
  }else if(file.endsWith(".css")){
    for(const m of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g))add(m[1].trim());
  }
  return [...result];
}
function graph(roots){
  const visited=new Set(),queue=roots.map(p=>join(ROOT,p));
  while(queue.length){
    const file=queue.pop();
    if(visited.has(file)||!existsSync(file))continue;
    visited.add(file);
    if(/\.(?:m?js|css|html)$/.test(file))queue.push(...references(file));
  }
  return visited;
}
export function inventory(){
  const scope=["web","engine","research/web","research/engine"].flatMap(d=>walk(join(ROOT,d))).filter(p=>/\.(?:m?js|css)$/.test(p));
  const browserRoots=["web/index.html","research/index.html"];
  const nodeRoots=["server.mjs",...walk(join(ROOT,"tests")).filter(p=>/\.(?:test|spec)\.mjs$/.test(p)).map(rel)];
  // Research CLI modules with their own executable entry are also real roots.
  for(const dir of ["tools","research/tools","research/measure","research/validation","research/workload-kit"]){
    for(const path of walk(join(ROOT,dir))){
      if(path.endsWith(".mjs")&&/process\.argv|^#!\/usr\/bin\/env node/m.test(readFileSync(path,"utf8")))nodeRoots.push(rel(path));
    }
  }
  const browser=graph(browserRoots),all=graph([...browserRoots,...nodeRoots]);
  return {browserRoots,nodeRoots,scope:scope.length,browserReachable:scope.filter(p=>browser.has(p)).length,
    reachable:scope.filter(p=>all.has(p)).length,
    browserUnreachable:scope.filter(p=>!browser.has(p)).map(rel).sort(),
    unreachable:scope.filter(p=>!all.has(p)).map(rel).sort()};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(inventory(),null,2));
