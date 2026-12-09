/* Small VM harness for wireframe state transitions; not browser E2E or core-engine tests. */
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const source = readFileSync(resolve(__dirname, '../prototypes/phase-0/wireframe.js'), 'utf8');
function fixture() {
  const nodes = new Map(); const handlers = {}; let exportedBlob;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {id, value:'', checked:false, open:false, innerHTML:'', textContent:'',
      focus(){}, addEventListener(){}, showModal(){this.open=true;}, close(){this.open=false;}});
    return nodes.get(id);
  };
  const document = {getElementById:node, querySelectorAll:()=>[], querySelector:()=>node('focus-target'),
    body:{classList:{toggle(){}}}, addEventListener:(type,callback)=>{handlers[type]=callback;},
    createElement:()=>({click(){}})};
  const context = vm.createContext({document, location:{hash:''}, window:{addEventListener(){}},
    confirm:()=>true, Blob, URL:{createObjectURL(blob){exportedBlob=blob;return 'blob:fixture';},revokeObjectURL(){}}, setTimeout:fn=>fn()});
  vm.runInContext(source, context);
  return {node, run:code=>vm.runInContext(code,context), blob:()=>exportedBlob,
    click:(action,data={})=>handlers.click({target:{closest:()=>({dataset:{action,...data},disabled:false})}}),
    change:(id,value)=>{node(id).value=value;handlers.change({target:node(id)});}};
}
test('all 14 screens and 9 review states render with explicit wireframe scope',()=>{
  const f=fixture();
  assert.equal(f.run('Object.keys(SCREENS).length'),14);
  for(const screen of f.run('Object.keys(SCREENS)')) {
    for(const status of ['Success','Initial','Empty','Loading','Partial Data','Error','Unsupported','Offline','Timeout']) {
      f.run(`state.screen=${JSON.stringify(screen)}; state.reviewState=${JSON.stringify(status)}; render();`);
      assert.match(f.node('workspace').innerHTML,/Phase 0 Wireframe/);
      if(status!=='Success') assert.match(f.node('workspace').innerHTML,/상태 예시/);
    }
  }
});
test('selection, removal and restore preserve locked components',()=>{
  const f=fixture();f.click('add',{id:'fixture-0-0'});f.click('save');f.click('lock',{category:'CPU'});
  f.click('add',{id:'fixture-0-1'});f.click('remove',{category:'CPU'});
  assert.equal(f.run('active().parts.CPU'),'fixture-0-0');
  f.click('lock',{category:'CPU'});f.click('add',{id:'fixture-0-1'});f.click('lock',{category:'CPU'});
  f.click('restore',{id:'R1'});
  assert.equal(f.run('active().parts.CPU'),'fixture-0-1');
  assert.match(f.node('announcement').textContent,/잠긴 부품/);
});
test('branches isolate source, fork base, alternative and saved revisions',()=>{
  const f=fixture();f.click('add',{id:'fixture-0-0'});f.click('branch');f.click('add',{id:'fixture-1-0'});
  assert.equal(f.run('state.branches.main.parts.GPU'),undefined);
  f.run("state.active='main'");f.click('add',{id:'fixture-0-1'});
  assert.equal(f.run("state.branches['experiment-1'].base.CPU"),'fixture-0-0');
  assert.equal(f.run("state.branches['experiment-1'].parts.CPU"),'fixture-0-0');
  assert.equal(f.run('state.revisions[0].parts.CPU'),'fixture-0-0');
  f.click('restore',{id:'R1'});
  assert.equal(f.run('state.revisions.length'),2);
  assert.equal(f.run('active().parts.CPU'),'fixture-0-0');
});
test('selector search, maker and illustrative socket filters can show empty results',()=>{
  const f=fixture();f.click('add',{id:'fixture-0-0'});f.run("openSelector('Motherboard')");
  f.node('compatible-filter').checked=true;f.run('renderSelector()');
  assert.match(f.node('selector-results').innerHTML,/Demo Motherboard A/);
  assert.doesNotMatch(f.node('selector-results').innerHTML,/Demo Motherboard B/);
  f.node('maker-filter').value='Example Labs';f.run('renderSelector()');
  assert.match(f.node('selector-results').innerHTML,/Empty/);
  f.node('compatible-filter').checked=false;f.node('part-search').value='nonexistent';f.run('renderSelector()');
  assert.match(f.node('selector-results').innerHTML,/Empty/);
});
test('budget rejects invalid input; user names are escaped',()=>{
  const f=fixture();for(const invalid of ['-1','0','2.5','NaN','1000000001']) f.change('budget',invalid);
  assert.equal(f.run('state.budget'),1000000);f.change('budget','500000');assert.equal(f.run('state.budget'),500000);
  f.change('build-name','<img src=x onerror=alert(1)>');f.run("state.screen='builder';render()");
  assert.doesNotMatch(f.node('workspace').innerHTML,/<img/);assert.match(f.node('workspace').innerHTML,/&lt;img/);
});
test('comparison only accepts one category, permits deselect, and limits at three',()=>{
  const f=fixture();f.click('compare',{id:'fixture-0-0'});f.click('compare',{id:'fixture-1-0'});
  assert.equal(f.run('state.compare.length'),1);f.click('compare',{id:'fixture-0-1'});
  assert.equal(f.run('state.compare.length'),2);f.click('compare',{id:'fixture-0-0'});
  assert.equal(f.run('state.compare.length'),1);f.click('clear-compare');assert.equal(f.run('state.compare.length'),0);
  f.run("PARTS.push({...PARTS[0],id:'fixture-cpu-c'},{...PARTS[0],id:'fixture-cpu-d'})");
  for(const id of ['fixture-0-0','fixture-0-1','fixture-cpu-c','fixture-cpu-d']) f.click('compare',{id});
  assert.equal(f.run('state.compare.length'),3);
  assert.match(f.node('announcement').textContent,/최대 3개/);
});
test('export is marked fixture and does not claim product schema or performance results',async()=>{
  const f=fixture();f.click('add',{id:'fixture-0-0'});f.click('export');
  const result=JSON.parse(await f.blob().text());assert.equal(result.dataClass,'fixture');
  assert.equal(result.schemaVersion,'wireframe-demo-1');assert.equal(result.branch.parts.CPU,'fixture-0-0');
  assert.equal(result.performance,undefined);
});
