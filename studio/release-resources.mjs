// Resolve project-owned bytes only in the rendered DOM. Keep the source SVG's URI and stable IDs.
const cssUrl=/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^\s)'"(]+))\s*\)/gi;

export function sourceResourceUses(tree) {
  const uses=new Map();
  function remember(uri,id){if (!uses.has(uri))uses.set(uri,new Set());uses.get(uri).add(id);}
  function css(text,id){for (const m of text.matchAll(cssUrl))remember(m[1]??m[2]??m[3],id);}
  function visit(node) {
    if (!Array.isArray(node)) return;
    const [name,attrs,...children]=node, tag=name.split(':').at(-1), id=attrs.id??name;
    for (const [key,value] of Object.entries(attrs)) {
      if (['image','feImage'].includes(tag) && key.split(':').at(-1)==='href')remember(value,id);
      else if (typeof value==='string' && value.toLowerCase().includes('url('))css(value,id);
    }
    if (tag==='style')css(children.filter(c=>typeof c==='string').join(''),id);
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
    const uri=cacheUri(double??single??plain,resources);return uri ? `url("${uri}")` : match;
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
