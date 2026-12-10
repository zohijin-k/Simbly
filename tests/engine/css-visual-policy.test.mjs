import test from 'node:test';
import assert from 'node:assert/strict';
import {compareComputedRows,visualProperty} from '../../tools/css-visual-policy.mjs';
const row=(overrides={})=>({key:'html/body/div',tag:'div',class:'old',id:'',visible:true,rect:[0,0,100,20],css:[['color','rgb(0, 0, 0)'],['--palette','red'],['cursor','pointer']],pseudos:[],...overrides});
test('보이는 요소의 색과 기하만 실패하며 이름·토큰·숨겨진 값은 보고한다',()=>{
  const hidden=row({key:'html/body/aside',visible:false});
  const changed=row({class:'new',css:[['color','rgb(0, 0, 0)'],['--palette','green'],['cursor','default']]});
  const result=compareComputedRows([row(),hidden],[changed,{...hidden,css:[['color','red']]}]);
  assert.equal(result.styleNodes,0);assert.ok(result.reportedDifferences.some(d=>d.property==='--palette'));assert.ok(result.reportedDifferences.some(d=>d.property==='color'));
  assert.equal(compareComputedRows([row()],[{...changed,rect:[0,0,101,20]}]).styleNodes,1);
  assert.equal(compareComputedRows([row()],[{...changed,css:[['color','red']]}]).styleNodes,1);
  assert.equal(compareComputedRows([hidden],[{...hidden,visible:true}]).styleNodes,1);
  assert.ok(visualProperty('background-color'));assert.ok(visualProperty('-webkit-text-stroke-color'));assert.equal(visualProperty('--color'),false);assert.equal(visualProperty('cursor'),false);
});
