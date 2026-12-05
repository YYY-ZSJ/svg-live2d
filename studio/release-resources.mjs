// Resolve project-owned bytes only in the rendered DOM. Keep the source SVG's URI and stable IDs.
// A literal URL written in a CSS comment or string does not load a resource.
const cssUrl=/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?<![\w-])url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^\s)'"(]+))\s*\)/gi;

export function sourceResourceUses(tree,located) {
  const uses=new Map();
  function remember(uri,node){if (!uses.has(uri))uses.set(uri,new Set());uses.get(uri).add(node[1].id??node[0]);located?.(uri,node);}
  function css(text,node){for (const m of text.matchAll(cssUrl)){const uri=m[1]??m[2]??m[3];if(uri!==undefined)remember(uri,node);}}
  function visit(node) {
    if (!Array.isArray(node)) return;
    const [name,attrs,...children]=node, tag=name.split(':').at(-1);
    for (const [key,value] of Object.entries(attrs)) {
      if (['image','feImage'].includes(tag) && key.split(':').at(-1)==='href')remember(value,node);
      else if (typeof value==='string' && value.toLowerCase().includes('url('))css(value,node);
    }
    if (tag==='style')css(children.filter(c=>typeof c==='string').join(''),node);
    children.forEach(visit);
  }
  visit(tree);return uses;
}

function cacheUri(value,resources) {
  if (!Object.hasOwn(resources,value)) return null;
  const {mime,data}=resources[value];
  if (typeof mime!=='string' || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(mime) || typeof data!=='string') throw Error('工程资源格式无效 '+value);
  return `data:${mime};base64,${data}`;
}

function cssResources(css,resources) {
  return css.replace(cssUrl,(match,double,single,plain)=>{
    const value=double??single??plain;
    if(value===undefined)return match;
    const uri=cacheUri(value,resources);return uri ? `url("${uri}")` : match;
  });
}

export function materializeResources(svg,resources) {
  if (!resources || Object.keys(resources).length===0) return;
  for (const el of [svg,...svg.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const value=attr.value;
      let result=null;
      if (attr.localName==='href' && ['image','feImage'].includes(el.localName)) result=cacheUri(value,resources);
      else if (value.toLowerCase().includes('url(')) result=cssResources(value,resources);
      if (result!==null && result!==value) el.setAttributeNS(attr.namespaceURI,attr.name,result);
    }
    if (el.localName==='style') el.textContent=cssResources(el.textContent,resources);
  }
}
