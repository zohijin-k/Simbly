import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../helpers.mjs";

test("배포 소스에는 테스트 전용 __simbly 연결 고리가 없다",()=>{
  const hits=[];
  function walk(dir){
    for(const e of readdirSync(dir,{withFileTypes:true})){
      const p=join(dir,e.name);
      if(e.isDirectory())walk(p);
      else if(/\.(?:m?js|html|css)$/.test(e.name)&&readFileSync(p,"utf8").includes("__simbly"))hits.push(p);
    }
  }
  for(const d of ["web","engine","research/web","research/engine"])walk(join(ROOT,d));
  assert.deepEqual(hits,[]);
});
