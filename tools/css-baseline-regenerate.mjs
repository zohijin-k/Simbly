// Recreate captures from the fixed Git commit, never from the rewrite workspace.
// Output is local/CI artifact data only; the checked-in manifest remains immutable.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,readFileSync,symlinkSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {BASELINE_COMMIT,verifyBaseline} from './css-baseline.mjs';
import {VIEWPORTS} from './css-baseline-merge.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2),opt=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
const all=args.includes('--all'),viewport=opt('--viewport')??'390-dark',kind=opt('--kind')??'rare';
assert.ok(VIEWPORTS.includes(viewport));assert.ok(['legacy','rare'].includes(kind));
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
  const parts=[];
  for(const v of all?VIEWPORTS:[viewport])for(const k of all?['legacy','rare']:[kind]){
    const dir=join(output,`${v}-${k}`);parts.push(dir);
    run('tools/css-audit.mjs',[dir+'-audit.json','--baseline-dir',dir,'--viewport',v,`--${k}-only`]);
    console.log(verifyBaseline(dir));
  }
  if(all)run('tools/css-baseline-merge.mjs',[join(output,'combined'),...parts]);
  const indexed=new Map(original.samples.map(s=>[s.id,s]));
  const comparisons=parts.flatMap(dir=>JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8')).samples.map(s=>{
    const old=indexed.get(s.id);assert.ok(old,`기준 상태 없음: ${s.id}`);assert.equal(s.route,old.route);assert.equal(s.state,old.state);
    return {id:s.id,pngMatch:old.screenshot.sha256===s.screenshot.sha256,styleMatch:old.styles.rawSha256===s.styles.rawSha256,oldGutter:old.scrollbarGutter};
  }));
  const report={source:BASELINE_COMMIT,states:comparisons.length,pngHashMatches:comparisons.filter(s=>s.pngMatch).length,styleHashMatches:comparisons.filter(s=>s.styleMatch).length,comparisons};
  writeFileSync(join(output,'replay-report.json'),JSON.stringify(report,null,2)+'\n');console.log({...report,comparisons:undefined});
}finally{
  if(existsSync(worktree))git(['worktree','remove','--force',worktree]);
  rmSync(temp,{recursive:true,force:true});
}
