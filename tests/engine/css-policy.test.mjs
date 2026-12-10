import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStylesheet,readRules} from '../../tools/css-rules.mjs';
import {MEDIA_WIDTHS,mediaWidthViolations} from '../../tools/css-policy.mjs';
test('미디어 화면 폭은 고정 허용 목록만 사용한다',()=>{
  assert.deepEqual(MEDIA_WIDTHS,[360,369,390,420,460,600,640,641,650,800,900,901,960,1100,1360,1500]);
  assert.deepEqual(mediaWidthViolations(readRules()),[]);
  for(const condition of ['(max-width:640px)','(390px <= width <= 640px)','(width >= 901px)','(max-height:760px)','(prefers-reduced-motion: reduce)'])assert.deepEqual(mediaWidthViolations(parseStylesheet(`@media ${condition}{.x{display:block}}`)),[]);
  for(const condition of ['(max-width:641.5px)','(min-width:40em)','(width > 700px)','(390px <= width <= 700px)','(device-width:640px)','(min-width:calc(640px + 1px))'])assert.ok(mediaWidthViolations(parseStylesheet(`@media ${condition}{.x{display:block}}`)).length,condition);
});

import {specificity} from '../../tools/css-rules.mjs';
import {LAYER_ORDER,layeredRuleViolations} from '../../tools/css-policy.mjs';
import {readFileSync} from 'node:fs';
test('재작성된 공통 레이어는 처음부터 새 정책을 지킨다',()=>{
  assert.ok(readFileSync('web/css/tokens.css','utf8').includes(LAYER_ORDER));
  assert.deepEqual(layeredRuleViolations(readRules(),specificity),[]);
  for(const source of ['@layer base{#x{color:red}}','@layer base{.a.b.c.d{display:block}}','@layer base{.a .b .c .d{display:block}}','@layer base{.x{color:red}}','@layer base{.x{margin:12px}}','@layer base{.x{color:red!important}}','@layer base{.x{color:var(--undefined)}}','@layer tokens{:root{--cpu-only:red}}'])assert.ok(layeredRuleViolations(parseStylesheet(source,source.startsWith('@layer tokens')?'tokens.css':'base.css'),specificity).length,source);
});
