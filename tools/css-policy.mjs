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
