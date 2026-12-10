// Recreate captures from the fixed Git commit, never from the rewrite workspace.
// Output is local/CI artifact data only; the checked-in manifest remains immutable.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,readFileSync,symlinkSync,existsSync,rmSync,writeFileSync} from 'node:fs';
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
assert.ok(!existsSync(output),'재생 결과는 기존 기준과 다른 새 폴더여야 합니다.');
mkdirSync(output,{recursive:true});
const original=JSON.parse(readFileSync(join(root,'tests/css-baseline/manifest.json'),'utf8'));
const temp=mkdtempSync(join(tmpdir(),'simbly-css-source-'));
const worktree=join(temp,'source');
const git=(argv)=>execFileSync('git',['-C',root,...argv],{stdio:'inherit'});
const run=(file,params)=>{const r=spawnSync(process.execPath,[file,...params],{cwd:worktree,stdio:'inherit'});assert.equal(r.status,0,file);};
try{
  git(['worktree','add','--detach',worktree,BASELINE_COMMIT]);
  for(const name of ['css-audit.mjs','css-baseline.mjs','css-baseline-states.mjs','css-baseline-merge.mjs'])copyFileSync(join(root,'tools',name),join(worktree,'tools',name));
  symlinkSync(join(root,'node_modules'),join(worktree,'node_modules'),'dir');
  const selected=[], combinedVisibility={};
  for(const v of all?VIEWPORTS:[viewport])for(const k of all?['legacy','rare']:[kind]){
    const expected=original.samples.filter(s=>`${s.viewport[0]}-${s.theme}`===v&&s.coverage===k&&(!captureOnly||s.state===captureOnly));
    const modes=[...new Set(expected.map(s=>s.scrollbarGutter))];
    for(const gutter of modes){
      const dir=join(output,`${v}-${k}${modes.length>1?'-gutter'+gutter:''}`);
      run('tools/css-audit.mjs',[dir+'-audit.json','--baseline-dir',dir,'--viewport',v,`--${k}-only`,'--gutter',String(gutter),...(captureOnly?['--capture-only',captureOnly]:[]),...(motionReference?['--motion-reference',resolve(motionReference)]:[]),...(motionPhase?['--motion-phase',resolve(motionPhase)]:[]),...(k==='rare'?['--server-port',String(errorPorts[v])]:[])]);
      console.log(verifyBaseline(dir));
      const captured=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
      const visibility=JSON.parse(readFileSync(join(dir,'visibility.json'),'utf8'));
      for(const old of expected.filter(s=>s.scrollbarGutter===gutter)){
        const next=captured.samples.find(s=>s.id===old.id);assert.ok(next,old.id);selected.push({dir,old,next});combinedVisibility[old.id]=visibility.samples[old.id];
      }
    }
  }
  if(all){
    assert.equal(selected.length,978);const dir=join(output,'combined');mkdirSync(join(dir,'objects'),{recursive:true});
    const samples=selected.map(({dir:part,old,next})=>{for(const o of [next.screenshot,next.styles]){const dest=join(dir,'objects',o.object);if(!existsSync(dest))copyFileSync(join(part,'objects',o.object),dest);}return {...next,scrollbarGutter:old.scrollbarGutter};});
    const m={...original,samples,errors:[],regenerated:true};writeFileSync(join(dir,'manifest.json'),JSON.stringify(m,null,2)+'\n');writeFileSync(join(dir,'visibility.json'),JSON.stringify({source:BASELINE_COMMIT,candidate:false,samples:combinedVisibility})+'\n');console.log(verifyBaseline(dir));
  }
  const comparisons=selected.map(({dir,old,next:s})=>{
    assert.equal(s.route,old.route);assert.equal(s.state,old.state);
    const snapshot=JSON.parse(brotliDecompressSync(readFileSync(join(dir,'objects',s.styles.object))));
    const newGutter=s.viewport[0]-snapshot.rows[0].rect[2];
    return {id:s.id,pngMatch:old.screenshot.sha256===s.screenshot.sha256,styleMatch:old.styles.rawSha256===s.styles.rawSha256,oldGutter:old.scrollbarGutter,newGutter,gutterMatch:old.scrollbarGutter===newGutter};
  });
  const report={source:BASELINE_COMMIT,states:comparisons.length,pngHashMatches:comparisons.filter(s=>s.pngMatch).length,styleHashMatches:comparisons.filter(s=>s.styleMatch).length,gutterMatches:comparisons.filter(s=>s.gutterMatch).length,comparisons};
  writeFileSync(join(output,'replay-report.json'),JSON.stringify(report,null,2)+'\n');console.log({...report,comparisons:undefined});
}finally{
  if(existsSync(worktree))git(['worktree','remove','--force',worktree]);
  rmSync(temp,{recursive:true,force:true});
}
