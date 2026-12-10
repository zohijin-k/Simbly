// Recreate captures from the fixed Git commit, never from the rewrite workspace.
// Output is local/CI artifact data only; the checked-in manifest remains immutable.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,readFileSync,symlinkSync,existsSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {brotliDecompressSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {BASELINE_COMMIT,verifyBaseline} from './css-baseline.mjs';
import {VIEWPORTS} from './css-baseline-merge.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2),opt=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
const captureOnly=opt("--capture-only"),motionReference=opt("--motion-reference"),motionPhase=opt("--motion-phase");
assert.ok(!(motionReference&&motionPhase));
const all=args.includes('--all'),viewport=opt('--viewport')??'390-dark',kind=opt('--kind')??'rare';
// The real error UI prints its loopback origin. These ports are transcribed
// from the six frozen error screenshots, not normalized away from pixels.
const errorPorts={'1494-light':60671,'1280-dark':60858,'768-light':60942,'390-light':61010,'390-dark':60643,'320-light':62543};
assert.ok(!all||!captureOnly);assert.ok(VIEWPORTS.includes(viewport));assert.ok(['legacy','rare'].includes(kind));
const output=resolve(opt('--output')??join(root,'.runtime/css-baseline-replay-'+Date.now()));
const resume=args.includes('--resume');assert.ok(output!==resolve(join(root,'.runtime/css-baseline')),'원본 기준에 덮어쓸 수 없습니다.');
assert.ok(resume?Boolean(opt('--output')):!existsSync(output),'재생 결과는 기존 기준과 다른 새 폴더여야 합니다.');
const override=opt('--gutter-override');assert.ok(override===null||override==='15'||override==='0');
const unify=args.includes('--unify-15');assert.ok(!unify||all);assert.ok(!(unify&&override));
mkdirSync(output,{recursive:true});
const original=JSON.parse(readFileSync(join(root,'tests/css-baseline/manifest.json'),'utf8'));
const temp=mkdtempSync(join(tmpdir(),'simbly-css-source-'));
const worktree=join(temp,'source');
const git=(argv)=>execFileSync('git',['-C',root,...argv],{stdio:'inherit'});
const jobs=Number(opt('--jobs')??1);assert.ok(Number.isInteger(jobs)&&jobs>=1&&jobs<=3);
const run=(file,params)=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[file,...params],{cwd:worktree,stdio:'inherit'});child.on('error',reject);child.on('exit',(code,signal)=>code===0?resolve():reject(Error(`${file}: ${code??signal}`)));});
try{
  git(['worktree','add','--detach',worktree,BASELINE_COMMIT]);
  for(const name of ['css-audit.mjs','css-baseline.mjs','css-baseline-states.mjs','css-baseline-merge.mjs'])copyFileSync(join(root,'tools',name),join(worktree,'tools',name));
  symlinkSync(join(root,'node_modules'),join(worktree,'node_modules'),'dir');
  const selected=[], combinedVisibility={}, tasks=[], failures=[];
  for(const v of all?VIEWPORTS:[viewport])for(const k of all?['legacy','rare']:[kind]){
    const expected=original.samples.filter(s=>`${s.viewport[0]}-${s.theme}`===v&&s.coverage===k&&(!captureOnly||s.state===captureOnly));
    const modes=unify?[15]:[...new Set(expected.map(s=>s.scrollbarGutter))];
    for(const gutter of modes)tasks.push({v,k,gutter,expected:unify?expected:expected.filter(s=>s.scrollbarGutter===gutter),mixed:modes.length>1});
  }
  let cursor=0;
  async function worker(){
    while(cursor<tasks.length){const {v,k,gutter,expected,mixed}=tasks[cursor++];
      const dir=join(output,`${v}-${k}${mixed?'-gutter'+gutter:''}`);
      try{
        let reused=false;
        if(resume&&existsSync(dir)){
          try{const m=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));assert.equal(m.samples.length,expected.length);assert.deepEqual(new Set(m.samples.map(s=>s.id)),new Set(expected.map(s=>s.id)));console.log(verifyBaseline(dir));reused=true;}
          catch(error){const failed=dir+'.failed-'+Date.now();renameSync(dir,failed);if(existsSync(dir+'-audit.json'))renameSync(dir+'-audit.json',failed+'-audit.json');console.log('실패 자료 보존',failed);}
        }
        if(!reused){
          console.log('재생 시작',v,k,gutter,expected.length);
          await run('tools/css-audit.mjs',[dir+'-audit.json','--baseline-dir',dir,'--viewport',v,`--${k}-only`,'--gutter',override??String(gutter),...(unify||original.captureEnvironment?['--stable']:[]),...(!unify&&original.captureEnvironment?['--capture-environment',join(root,'tests/css-baseline/manifest.json')]:[]),...(captureOnly?['--capture-only',captureOnly]:[]),...(mixed?['--capture-ordinals',expected.map(s=>Number(s.id.split('-')[0])).join(',')]:[]),...(motionReference?['--motion-reference',resolve(motionReference)]:[]),...(motionPhase?['--motion-phase',resolve(motionPhase)]:[]),...(k==='rare'?['--server-port',String(errorPorts[v])]:[])]);
          console.log(verifyBaseline(dir));
        }
        const captured=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
        const visibility=JSON.parse(readFileSync(join(dir,'visibility.json'),'utf8'));
        assert.equal(captured.samples.length,expected.length);
        for(const old of expected){const next=captured.samples.find(s=>s.id===old.id);assert.ok(next,old.id);selected.push({dir,old,next});combinedVisibility[old.id]=visibility.samples[old.id];}
        console.log('재생 완료',v,k,gutter,'누적',selected.length,'/',all?978:expected.length);
      }catch(error){failures.push({v,k,gutter,error:String(error)});console.error('재생 실패',v,k,gutter,String(error));}
    }
  }
  await Promise.all(Array.from({length:Math.min(jobs,tasks.length)},worker));
  writeFileSync(join(output,'partition-status.json'),JSON.stringify({selected:selected.length,failures},null,2)+'\n');
  assert.equal(failures.length,0,'실패한 파티션이 있습니다. 정상 파티션의 자료는 보존했습니다.');
  const order=new Map(original.samples.map((s,i)=>[s.id,i]));selected.sort((a,b)=>order.get(a.old.id)-order.get(b.old.id));
  const orderedVisibility=Object.fromEntries(selected.map(({old})=>[old.id,combinedVisibility[old.id]]));
  if(all){
    assert.equal(selected.length,978);assert.equal(new Set(selected.map(x=>x.old.id)).size,978);
    const dir=join(output,'combined');
    if(unify||original.captureEnvironment){
      await run('tools/css-baseline-merge.mjs',[dir,...[...new Set(selected.map(s=>s.dir))]]);
      const visBytes=Buffer.from(JSON.stringify({source:BASELINE_COMMIT,candidate:false,samples:orderedVisibility})+'\n');
      writeFileSync(join(dir,'visibility.json'),visBytes);
      const m=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));m.visibilitySha256=createHash('sha256').update(visBytes).digest('hex');writeFileSync(join(dir,'manifest.json'),JSON.stringify(m,null,2)+'\n');console.log(verifyBaseline(dir));
    }else{
      mkdirSync(join(dir,'objects'),{recursive:true});
      const samples=selected.map(({dir:part,next})=>{for(const o of [next.screenshot,next.styles]){const dest=join(dir,'objects',o.object);if(!existsSync(dest))copyFileSync(join(part,'objects',o.object),dest);}const snapshot=JSON.parse(brotliDecompressSync(readFileSync(join(part,'objects',next.styles.object))));return {...next,scrollbarGutter:next.viewport[0]-snapshot.rows[0].rect[2]};});
      const m={...original,samples,errors:[],regenerated:true};writeFileSync(join(dir,'manifest.json'),JSON.stringify(m,null,2)+'\n');writeFileSync(join(dir,'visibility.json'),JSON.stringify({source:BASELINE_COMMIT,candidate:false,samples:orderedVisibility})+'\n');console.log(verifyBaseline(dir));
    }
  }
  const comparisons=selected.map(({dir,old,next:s})=>{
    assert.equal(s.route,old.route);assert.equal(s.state,old.state);assert.equal(s.path,old.path,`${s.id}: 주소가 달라졌습니다.`);assert.equal(s.title,old.title,`${s.id}: 화면 제목이 달라졌습니다.`);
    const snapshot=JSON.parse(brotliDecompressSync(readFileSync(join(dir,'objects',s.styles.object))));
    const newGutter=s.viewport[0]-snapshot.rows[0].rect[2];
    return {id:s.id,pngMatch:old.screenshot.sha256===s.screenshot.sha256,rawStyleMatch:old.styles.rawSha256===s.styles.rawSha256,styleObjectMatch:old.styles.sha256===s.styles.sha256,styleMatch:old.styles.rawSha256===s.styles.rawSha256&&old.styles.sha256===s.styles.sha256,oldGutter:old.scrollbarGutter,newGutter,gutterMatch:old.scrollbarGutter===newGutter};
  });
  const report={source:BASELINE_COMMIT,states:comparisons.length,...(all&&original.visibilitySha256?{visibilityHashMatch:original.visibilitySha256===JSON.parse(readFileSync(join(output,"combined/manifest.json"),"utf8")).visibilitySha256}:{}),pngHashMatches:comparisons.filter(s=>s.pngMatch).length,styleHashMatches:comparisons.filter(s=>s.styleMatch).length,rawStyleHashMatches:comparisons.filter(s=>s.rawStyleMatch).length,styleObjectHashMatches:comparisons.filter(s=>s.styleObjectMatch).length,allHashesMatch:comparisons.filter(s=>s.pngMatch&&s.styleMatch).length,gutterMatches:comparisons.filter(s=>s.gutterMatch).length,comparisons};
  writeFileSync(join(output,'replay-report.json'),JSON.stringify(report,null,2)+'\n');console.log({...report,comparisons:undefined});
}finally{
  if(existsSync(worktree))git(['worktree','remove','--force',worktree]);
  rmSync(temp,{recursive:true,force:true});
}
