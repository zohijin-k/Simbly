// Compare immutable local baseline objects against independently captured
// candidate objects. No artifact or hash is overwritten by a comparison.
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {brotliDecompressSync} from 'node:zlib';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {BASELINE_COMMIT} from './css-baseline.mjs';
import {compareComputedRows} from './css-visual-policy.mjs';
import {isRasterOnly} from './ui-regression-policy.mjs';
const [baselineDir,candidateDir,output,replayDir]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(baselineDir&&candidateDir&&output,'사용법: node tools/css-baseline-compare.mjs 기준 후보 결과.json [동일원본재실행]');
const manifest=dir=>JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
const baseline=manifest(baselineDir),candidate=manifest(candidateDir),replay=replayDir&&manifest(replayDir);
assert.equal(baseline.source,BASELINE_COMMIT);assert.ok(!baseline.candidate);assert.ok(candidate.candidate);assert.equal(candidate.errors.length,0);
if(replay){assert.equal(replay.source,BASELINE_COMMIT);assert.ok(!replay.candidate);assert.equal(replay.errors.length,0);}
const byId=new Map(baseline.samples.map(s=>[s.id,s])),replayById=new Map((replay?.samples??[]).map(s=>[s.id,s]));
function object(dir,o){const b=readFileSync(join(dir,'objects',o.object));assert.equal(createHash('sha256').update(b).digest('hex'),o.sha256);return b;}
function snapshot(dir,s){const raw=brotliDecompressSync(object(dir,s.styles));assert.equal(createHash('sha256').update(raw).digest('hex'),s.styles.rawSha256);return JSON.parse(raw);}
function rows(s){let body=0,head=0;return s.rows.map(r=>{const css=s.dictionary[r.style],style=new Map(css);const visible=r.visible??(!r.metadata&&r.rect[2]>0&&r.rect[3]>0&&style.get('display')!=='none'&&style.get('visibility')!=='hidden'&&style.get('visibility')!=='collapse'&&style.get('opacity')!=='0');return {...r,key:`${r.metadata?'head:'+head++:'body:'+body++}:${r.tag}`,visible,css,pseudos:r.pseudo.map(([p,i])=>[p,s.dictionary[i]])};});}
async function pixelDiff(page,a,b){if(a.equals(b))return {pixels:0,maxChannelDelta:0};return page.evaluate(async images=>{const [a,b]=await Promise.all(images.map(async src=>{const im=new Image();im.src='data:image/png;base64,'+src;await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const c=cv.getContext('2d');c.drawImage(im,0,0);return c.getImageData(0,0,cv.width,cv.height).data;}));if(a.length!==b.length)return {pixels:-1,maxChannelDelta:255};let pixels=0,maxChannelDelta=0;for(let i=0;i<a.length;i+=4){let d=Math.max(...[0,1,2,3].map(j=>Math.abs(a[i+j]-b[i+j])));if(d){pixels++;maxChannelDelta=Math.max(maxChannelDelta,d);}}return {pixels,maxChannelDelta};},[a.toString('base64'),b.toString('base64')]);}
const browser=await chromium.launch();const results=[];
try{const page=await browser.newPage();for(const next of candidate.samples){const old=byId.get(next.id);assert.ok(old,next.id);assert.equal(old.state,next.state);assert.equal(old.route,next.route);const a=snapshot(baselineDir,old),b=snapshot(candidateDir,next);const styles=compareComputedRows(rows(a),rows(b));const first=object(baselineDir,old.screenshot),second=object(candidateDir,next.screenshot);const pixels=await pixelDiff(page,first,second);let proof=null;
if(pixels.pixels>0&&pixels.maxChannelDelta<=2&&styles.styleNodes===0&&replayById.has(next.id)){const r=replayById.get(next.id),third=object(replayDir,r.screenshot);const diff=await pixelDiff(page,first,third);proof={sameSourceVerified:true,...diff,styleNodes:compareComputedRows(rows(a),rows(snapshot(replayDir,r))).styleNodes,candidatePixels:(await pixelDiff(page,third,second)).pixels};}
const gutter=[old.scrollbarGutter,next.viewport[0]-b.rows[0].rect[2]];const rasterOnly=isRasterOnly({...pixels,styleNodes:styles.styleNodes},proof);const pass=gutter[0]===gutter[1]&&styles.styleNodes===0&&(pixels.pixels===0||rasterOnly);results.push({id:next.id,...pixels,gutter,pass,rasterOnly,proof,...styles});if(!pass)console.log('차이',next.id,pixels,'시각 요소',styles.styleNodes,'gutter',gutter);}
}finally{await browser.close();}
const report={source:BASELINE_COMMIT,states:results.length,passed:results.filter(r=>r.pass).length,results};writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log({states:report.states,passed:report.passed});if(report.states!==report.passed)process.exitCode=1;
