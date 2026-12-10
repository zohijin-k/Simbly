import test from 'node:test';
import assert from 'node:assert/strict';
import {requireSameCaptureEnvironment} from '../../tools/css-baseline.mjs';
const env={os:'darwin',architecture:'arm64',kernel:'25.6.0',osVersion:'26.6',chromium:'159.0.8154.6',playwright:'1.65.2',scrollbarGutter:15,deviceScaleFactor:1,visualViewportScale:1,animationPolicy:'finite-end-infinite-zero'};
test('CSS 기준과 후보는 캡처 환경이 완전히 동일해야만 비교할 수 있다',()=>{
  assert.doesNotThrow(()=>requireSameCaptureEnvironment(env,{...env}));
  for(const [key,value] of Object.entries({os:'linux',architecture:'x64',kernel:'25.7.0',osVersion:'26.7',chromium:'160.0',playwright:'1.66.0',scrollbarGutter:0,deviceScaleFactor:2,visualViewportScale:1.25,animationPolicy:'legacy'}))assert.throws(()=>requireSameCaptureEnvironment(env,{...env,[key]:value}),/캡처 환경이 다릅니다/);
  assert.throws(()=>requireSameCaptureEnvironment(env,null),/환경 정보가 없습니다/);
});

import {mkdtempSync,mkdirSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {BASELINE_COMMIT} from '../../tools/css-baseline.mjs';
test('환경이 다른 비교 CLI는 객체나 브라우저를 읽기 전에 실패한다',()=>{
  const root=mkdtempSync(join(tmpdir(),'simbly-env-gate-'));
  try{
    const a=join(root,'a'),b=join(root,'b'),out=join(root,'compare.json');mkdirSync(a);mkdirSync(b);
    writeFileSync(join(a,'manifest.json'),JSON.stringify({source:BASELINE_COMMIT,errors:[],captureEnvironment:env}));
    writeFileSync(join(b,'manifest.json'),JSON.stringify({source:BASELINE_COMMIT,candidate:true,errors:[],captureEnvironment:{...env,scrollbarGutter:0}}));
    const result=spawnSync(process.execPath,['tools/css-baseline-compare.mjs',a,b,out],{encoding:'utf8'});
    assert.notEqual(result.status,0);assert.match(result.stderr,/캡처 환경이 다릅니다/);assert.equal(existsSync(out),false);
  }finally{rmSync(root,{recursive:true,force:true});}
});
