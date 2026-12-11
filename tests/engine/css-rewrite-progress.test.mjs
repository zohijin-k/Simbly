import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStylesheet} from '../../tools/css-rules.mjs';
import {compareProgress,firstScreenCSS,isNewClass,oldNameCounts,selectorClasses,retiredClassViolations,verifyProgress} from '../../tools/css-rewrite-progress.mjs';

test('CSS 재작성 진행: 감사·CSS 크기·옛 이름 변화는 보고한다',(t)=>{
  const report=verifyProgress();t.diagnostic(JSON.stringify(report,null,2));
  assert.ok(report.comparisons.length>=1);
});
test('정확한 수치 증가를 보고하고 같거나 감소한 수치는 구별한다',()=>{
  const before={crossFile:3,withinFile:7,wrongRole:2,unmatched:4,firstScreenCSSBytes:100,oldNameRules:20};
  assert.deepEqual(compareProgress(before,{...before,withinFile:6}),[]);
  for(const metric of Object.keys(before))assert.deepEqual(compareProgress(before,{...before,[metric]:before[metric]+1}),[{metric,before:before[metric],after:before[metric]+1}]);
});
test('옛 이름은 규칙과 선택자 단위로 세고 문자열의 점은 제외한다',()=>{
  const rules=parseStylesheet('.page,.c-card{color:red}:where(.service-experience) .c-button--primary{color:blue}.l-page{display:block}[data-x=".foo"]{display:none}[class~="old"]{display:block}');
  assert.deepEqual(oldNameCounts(rules),{rules:3,selectors:3,names:['old','page','service-experience']});
  assert.deepEqual(selectorClasses('.c-brand[data-name=".not-class"]'),['c-brand']);
  assert.ok(isNewClass('s-memory__window--active'));assert.ok(!isNewClass('page'));
});
test('첫 화면 바이트 수는 실제 링크와 UTF-8로 계산한다',()=>{
  const f={'web/index.html':'<link href="css/a.css?v=1" rel="stylesheet"><link rel="modulepreload" href="main.js">','web/css/a.css':'/* 한글 */'};
  assert.deepEqual(firstScreenCSS(p=>f[p]),{files:1,bytes:Buffer.byteLength(f['web/css/a.css'])});
});

test('퇴역 클래스 이름은 새 이름과 함께 쓰거나 CSS에 다시 넣을 수 없다',()=>{
  const retired={btn:'c-button'};
  assert.equal(retiredClassViolations(parseStylesheet('.btn,.c-button{}'),[],retired).length,1);
  assert.equal(retiredClassViolations([], [{file:'a.js',source:'h("button",{class:"btn c-button"})'}],retired).length,1);
  assert.equal(retiredClassViolations([], [{file:'a.html',source:'<button class="c-button">'}],retired).length,0);
});
