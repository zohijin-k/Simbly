import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "../helpers.mjs";

function sources(dir) {
  return readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    const path=join(dir,entry.name);
    return entry.isDirectory()?sources(path):/\.m?js$/.test(entry.name)?[path]:[];
  });
}
test("서비스 JavaScript는 연구 폴더의 모듈을 가져오지 않는다",()=>{
  const references=[];
  for(const file of [...sources(join(ROOT,"web")),...sources(join(ROOT,"engine"))]){
    const code=readFileSync(file,"utf8");
    for(const match of code.matchAll(/["']((?:(?:\.\.?\/)+|\/)[^"'\n]+\.m?js(?:\?[^"']*)?)["']/g)){
      const target=match[1].startsWith("/")?join(ROOT,match[1].slice(1)):resolve(file,"..",match[1]);
      if(target.startsWith(join(ROOT,"research")+"/"))references.push({file,import:match[1]});
    }
  }
  assert.deepEqual(references,[]);
});
