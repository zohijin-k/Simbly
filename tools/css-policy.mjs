// CSS policy shared by static checks. Widths are the exact finite set observed
// at the pinned baseline; adding a new breakpoint requires an explicit change.
export const MEDIA_WIDTHS = Object.freeze([360,369,390,420,460,600,640,641,650,800,900,901,960,1100,1360,1500]);
const widthSet=new Set(MEDIA_WIDTHS);
export function mediaWidthViolations(rules){
  const violations=[];
  for(const rule of rules)for(const condition of rule.context.filter(x=>x.startsWith('@media '))){
    for(const match of condition.matchAll(/\(([^()]*(?:\b(?:min-|max-|device-)?width\b)[^()]*)\)/gi)){
      const expr=match[1].trim();
      const val='(\\d+)px',op='(?:<=|>=|<|>|=)';
      const valid=new RegExp(`^(?:(?:min-|max-)?width\\s*:\\s*${val}|width\\s*${op}\\s*${val}|${val}\\s*${op}\\s*width(?:\\s*${op}\\s*${val})?)$`,'i');
      const parsed=expr.match(valid);
      if(!parsed||parsed.slice(1).filter(Boolean).some(n=>!widthSet.has(+n)))violations.push({file:rule.file,line:rule.line,condition,expression:expr});
    }
    // Reject nested/function expressions and device-width rather than silently
    // ignoring a width token not covered by a flat feature expression.
    const features=condition.match(/\b(?:min-|max-|device-)?width\b/gi)??[];
    const consumed=[...condition.matchAll(/\(([^()]*(?:\b(?:min-|max-|device-)?width\b)[^()]*)\)/gi)].length;
    if(features.length>consumed)violations.push({file:rule.file,line:rule.line,condition,expression:'지원하지 않는 width 조건'});
  }
  return violations;
}

// During the ordered rewrite, new layered rules are strict from their first
// commit. Legacy rules remain explicitly isolated until replaced.
export const LAYER_ORDER='@layer tokens, base, layout, components, legacy, screens, research;';
function combinators(selector){
  const clean=selector.replace(/\[[^\]]*\]/g,'[]').replace(/\s*([>+~])\s*/g,'$1').replace(/\s*([,(])\s*/g,'$1').replace(/\s*\)/g,')');
  return (clean.match(/[>+~]|\s+/g)??[]).length;
}
export function layeredRuleViolations(rules,specificity){
  const violations=[];
  const defined=new Set(rules.flatMap(r=>r.declarations.filter(d=>d.property.startsWith('--')).map(d=>d.property)));
  for(const rule of rules){
    const layers=rule.context.filter(x=>x.startsWith('@layer '));
    if(!layers.length){violations.push([rule.file,rule.line,'unlayered']);continue;}
    const layer=layers[0].slice(7).trim();
    if(layer==='legacy'&&layers.length===1&&!['tokens.css','base.css'].includes(rule.file))continue;
    const expected=['tokens','base','layout','components','research'].includes(rule.file.replace('.css',''))?rule.file.replace('.css',''):'screens';
    if(layers.length!==1||layer!==expected)violations.push([rule.file,rule.line,'layer']);
    for(const selector of rule.selectors){
      const [id,classes,types]=specificity(selector);
      if(id||classes>3||types>1||combinators(selector)>2||/(?:#[\w-]+|\[\s*id\s*[~|^$*]?=)/i.test(selector))violations.push([rule.file,rule.line,'selector',selector]);
    }
    for(const decl of rule.declarations){
      for(const match of decl.value.matchAll(/var\(\s*(--[\w-]+)/g)){
        const name=match[1],screen=/^--(memory|cpu|gpu|storage|home|my-specs|compare)-/.exec(name)?.[1];
        if(!defined.has(name)&&!['--memory-reload-top'].includes(name))violations.push([rule.file,rule.line,'undefined-variable',name]);
        if(screen&&rule.file!==screen+'.css')violations.push([rule.file,rule.line,'screen-variable-reference',name]);
      }
      if(layer==='tokens'&&/^--(?:memory|cpu|gpu|storage|home|my-specs|compare)-/.test(decl.property))violations.push([rule.file,rule.line,'screen-variable-in-shared',decl.property]);
      if(decl.important&&(!rule.context.includes('@media (prefers-reduced-motion: reduce)')||! /^(?:animation|transition|scroll-behavior|transform)/.test(decl.property)))violations.push([rule.file,rule.line,'important',decl.property]);
      if(decl.property.startsWith('--')){
        if(layer==='screens'){
          const screen=rule.file.replace('.css','');
          if(!decl.property.startsWith(`--${screen}-`)&&!(decl.property==='--workbench-scene-height'&&decl.value.startsWith(`var(--${screen}-`)))violations.push([rule.file,rule.line,'screen-variable',decl.property]);
        }
        continue;
      }
      if(layer==='tokens')continue;
      if(/^(?:color|(?:background|border|outline|box-shadow|text-shadow|fill|stroke|accent-color)|(?:margin|padding|gap|row-gap|column-gap)|font|line-height|letter-spacing|word-spacing)/.test(decl.property)){
        const stripped=decl.value.replace(/var\([^()]+\)/g,'').replace(/url\([^()]*\)/g,'');
        const namedColor=/^(?:color|[\w-]+-color|fill|stroke)$/.test(decl.property)&&/^[a-z-]+$/i.test(stripped.trim())&&!/^(?:transparent|currentcolor|inherit|initial|unset|revert|revert-layer|none|auto)$/i.test(stripped.trim());
        if(namedColor||/#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch|color-mix)\(|(?:^|[\s,(])-?(?:\d*\.)?[1-9]\d*(?:px|rem|em|pt)\b/i.test(stripped)&&!/^1px solid\s*$/.test(stripped.trim()))violations.push([rule.file,rule.line,'literal',decl.property,decl.value]);
      }
    }
  }
  return violations;
}
