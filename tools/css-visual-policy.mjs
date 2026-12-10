// Gate properties that determine visible layout/paint. Behavioural and internal
// computed values (including custom properties) are reported, not gated.
const exact=new Set(['display','visibility','opacity','position','top','right','bottom','left','width','height','float','clear','order','content','color','color-scheme','direction','writing-mode','unicode-bidi','zoom','isolation','contain','content-visibility','aspect-ratio','box-sizing','box-shadow','filter','backdrop-filter','fill','fill-opacity','stroke','stroke-width','stroke-opacity','paint-order','clip','clip-path','perspective','perspective-origin','transform','transform-origin','transform-style','translate','rotate','scale','object-fit','object-position','white-space','word-break','overflow-wrap','hyphens','vertical-align','letter-spacing','word-spacing','line-height','text-shadow','appearance','accent-color','z-index','gap','row-gap','column-gap','resize']);
const prefix=/^(?:min-|max-)?(?:block-size|inline-size|width|height)$|^(?:background|border|margin|padding|inset|outline|font|text|list-style|flex|grid|align|justify|place|overflow|mask|shape|column|scrollbar|stroke|fill|transform|offset|mix-blend|table-layout|border-collapse|border-spacing|box-decoration|image-rendering|ruby|caption-side|empty-cells|break|widows|orphans)(?:-|$)/;
export function visualProperty(name){
  if(name.startsWith('--'))return false;
  // Vendor aliases can affect paint; nonvisual vendor interaction attributes do not.
  const normalized=name.replace(/^-(?:webkit|moz)-/,'');
  return exact.has(normalized)||prefix.test(normalized);
}
export function compareComputedRows(before,after){
  const expand=data=>Array.isArray(data)?data:data.rows.map(row=>({...row,css:data.dictionary[row.css],pseudos:row.pseudos.map(([p,i])=>[p,data.dictionary[i]])}));
  const a=new Map(expand(before).map(row=>[row.key,row])),b=new Map(expand(after).map(row=>[row.key,row]));
  const visual=new Map(),reported=new Map(),visualNodes=new Set();
  function record(key,name,old,next,gated){
    if(old===next||(Array.isArray(old)&&Array.isArray(next)&&JSON.stringify(old)===JSON.stringify(next)))return;
    const store=gated?visual:reported,id=JSON.stringify([name,old,next]);
    let entry=store.get(id);if(!entry){entry={property:name,before:old??null,after:next??null,count:0,examples:[]};store.set(id,entry);}
    entry.count++;if(entry.examples.length<5)entry.examples.push(key);if(gated)visualNodes.add(key);
  }
  function properties(key,old,next,visible){
    const x=new Map(old??[]),y=new Map(next??[]);
    for(const name of new Set([...x.keys(),...y.keys()]))record(key,name,x.get(name),y.get(name),visible&&visualProperty(name));
  }
  for(const key of new Set([...a.keys(),...b.keys()])){
    const x=a.get(key),y=b.get(key),visible=Boolean(x?.visible||y?.visible);
    if(!x||!y){record(key,'element',x?.tag,y?.tag,visible);continue;}
    record(key,'class',x.class,y.class,false);record(key,'id',x.id,y.id,false);
    record(key,'visible',x.visible,y.visible,visible);record(key,'geometry',x.rect,y.rect,visible);
    properties(key,x.css,y.css,visible);
    const xp=new Map(x.pseudos??[]),yp=new Map(y.pseudos??[]);
    for(const pseudo of new Set([...xp.keys(),...yp.keys()])){
      record(key+pseudo,'pseudo',xp.has(pseudo),yp.has(pseudo),visible);
      properties(key+pseudo,xp.get(pseudo),yp.get(pseudo),visible);
    }
  }
  return {styleNodes:visualNodes.size,visualDifferences:[...visual.values()],reportedDifferences:[...reported.values()]};
}
