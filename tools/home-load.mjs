// Cold browser contexts, alternating the previous Git revision and current site.
import { chromium, firefox, webkit } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server.mjs';
const ref=process.argv[2]??'HEAD';
const root=mkdtempSync(join(tmpdir(),'simbly-load-reference-'));
let servers=[];
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function measure(browser,server){
  const context=await browser.newContext({viewport:{width:1494,height:948},reducedMotion:'reduce'});
  try{
    const page=await context.newPage();
    await page.addInitScript(()=>{
      new MutationObserver((_,observer)=>{
        if(document.documentElement?.dataset.ready==='true'){
          performance.mark('simbly-ready');observer.disconnect();
        }
      }).observe(document,{attributes:true,subtree:true,attributeFilter:['data-ready']});
    });
    const responses=[];
    page.on('response',r=>responses.push(r.body().then(b=>({url:r.url(),bytes:b.length,status:r.status()}))));
    await page.goto(`http://127.0.0.1:${server.address().port}/web/#/`);
    await page.locator('html[data-ready=true]').waitFor();
    await page.waitForLoadState('networkidle');
    const timings=await page.evaluate(()=>{
      const navigation=performance.getEntriesByType('navigation')[0];
      const entries=performance.getEntriesByType('resource');
      return {readyMs:performance.getEntriesByName('simbly-ready')[0].startTime,
        loadMs:navigation.loadEventEnd,resourcesEndMs:Math.max(navigation.responseEnd,...entries.map(e=>e.responseEnd))};
    });
    const files=await Promise.all(responses);
    if(files.some(r=>r.status!==200))throw Error(JSON.stringify(files.filter(r=>r.status!==200)));
    return {...timings,requests:files.length,bytes:files.reduce((sum,r)=>sum+r.bytes,0)};
  }finally{await context.close();}
}
try{
  execFileSync('tar',['-xf','-','-C',root],{input:execFileSync('git',['archive',ref],{maxBuffer:100*1024*1024})});
  const baseline=await import(pathToFileURL(join(root,'server.mjs')).href);
  servers=await Promise.all([baseline.startServer(0),startServer(0)]);
  const report={ref,conditions:'loopback, cold context, 7 repetitions per browser per revision, alternating order',browsers:{}};
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    const browser=await engine.launch();
    try{
      const results=[[],[]];
      for(let i=0;i<7;i++)for(const index of i%2?[1,0]:[0,1])results[index].push(await measure(browser,servers[index]));
      report.browsers[name]=results.map(rows=>({median:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,median(rows.map(r=>r[k]))])),runs:rows}));
      console.log(name, JSON.stringify(report.browsers[name].map(r=>r.median)));
    }finally{await browser.close();}
  }
  if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n');
}finally{await Promise.all(servers.map(s=>new Promise(resolve=>s.close(resolve))));rmSync(root,{recursive:true,force:true});}
