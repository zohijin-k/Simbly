import test from "node:test";
import assert from "node:assert/strict";
import { createLegacyAccess, hasLegacyRecords } from "../../web/store/legacy.js";
import { defaults } from "./configuration-fixture.mjs";

const key="simbly.v3.state.2";
const fixtureStorage=raw=>{
  const values=new Map([[key,raw]]);
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
};
test("통합 호환 모듈은 기존 저장 키의 원본 선택과 형식을 읽는다",()=>{
  const previous=defaults();
  const raw=JSON.stringify(previous);
  const storage=fixtureStorage(raw);
  const access=createLegacyAccess({key,defaults:defaults(),storage,now:()=>1});
  assert.equal(hasLegacyRecords(access.state.service),true);
  assert.deepEqual(access.state.service.mac.picks,previous.service.mac.picks);
  assert.equal(access.recoveryBytes(),raw);
  assert.equal(storage.values.get(key),raw);
  assert.equal(storage.values.size,1);
});
test("통합 호환 모듈은 깨진 원본을 복구용 키에 먼저 보존한다",()=>{
  const raw='{"service":';
  const storage=fixtureStorage(raw);
  const access=createLegacyAccess({key,defaults:defaults(),storage,now:()=>1});
  assert.equal(storage.values.get(key+".recovery.1"),raw);
  assert.equal(storage.values.get(key),raw);
  assert.equal(access.recoveryBytes(),raw);
  assert.equal(access.backupOriginal(),true);
});
