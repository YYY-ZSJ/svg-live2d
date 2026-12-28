const urlPattern=/url\(\s*(["']?)#([^()'"\s]+)\1\s*\)/gi;
const idrefs=new Set(['aria-labelledby','aria-describedby','aria-controls','aria-owns','aria-flowto','aria-details','aria-errormessage']);
const regexEscape=s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
function visit(node,fn) {
  if (!Array.isArray(node)) return;
  fn(node);
  for(let i=2;i<node.length;i++) visit(node[i],fn);
}
export function validNewId(index,id) {
  if(typeof id!=='string' || !/^[^\s"'<>#()]+$/u.test(id) || index.has(id)) throw Error('对象 ID 为空、包含不支持字符或已存在 '+id);
  return id;
}
export function copyId(index,id) {
  let next=id+'-copy',n=2;
  while(index.has(next)) next=id+'-copy-'+n++;
  return next;
}
function rewriteUrls(s,map) {
  return s.replace(urlPattern,(whole,q,id)=>map.has(id)?'url('+q+'#'+map.get(id)+q+')':whole);
}
function updateAttr(key,value,map) {
  if ((key==='href' || key==='xlink:href') && value.startsWith('#') && map.has(value.slice(1))) return '#'+map.get(value.slice(1));
  if (idrefs.has(key)) return value.replace(/\S+/g,id=>map.get(id)??id);
  if (key==='begin' || key==='end') return value.split(';').map(t=>t.replace(/^(\s*)([^.\s]+)\./,(_,ws,id)=>ws+(map.get(id)??id)+'.')).join(';');
  return rewriteUrls(value,map);
}
function remapSelector(selector,map) {
  // Use original lexical tokens in literal attribute selectors and comments. Re-map ID selector tokens only.
  return selector.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#([-\w\u0080-\uFFFF]+)/g,(all,id)=>map.has(id)?'#'+map.get(id):all);
}
export function sheetBlocks(css,replaceRule,statement=s=>s) {
  let out='',at=0,open=-1,depth=0,nested=0,quote='',comment=false;
  for(let i=0;i<css.length;i++){
    const c=css[i],n=css[i+1];
    if(comment){if(c==='*' && n==='/'){comment=false;i++;}continue;}
    if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
    if(c==='/' && n==='*'){comment=true;i++;continue;}
    if(c==='"' || c==="'"){quote=c;continue;}
    if(!depth){
      if(c==='('||c==='[')nested++;
      if(c===')'||c===']')nested--;
      if(c===';'&&!nested){out+=statement(css.slice(at,i+1));at=i+1;continue;}
    }
    if(c==='{' && depth++===0)open=i;
    if(c==='}' && --depth===0) {
      out+=replaceRule(css.slice(at,open),css.slice(open+1,i));at=i+1;
    }
  }
  if(depth || quote || comment || nested)throw Error('样式表分隔符不完整');
  return out+css.slice(at);
}
function remapSheet(css,map,external=false) {
  return sheetBlocks(css,(selector,body)=>{
    if(/^\s*@(media|supports|layer|container|scope)\b/i.test(selector))return selector+'{'+remapSheet(body,map,external)+'}';
    if(/^\s*@/.test(selector))return selector+'{'+body+'}';
    const mapped=remapSelector(selector,map);
    if(external) return selector+'{'+body+'}'+(mapped===selector?'':mapped+'{'+rewriteUrls(body,map)+'}');
    return mapped+'{'+rewriteUrls(body,map)+'}';
  });
}
export function copiedTree(index,source,newId) {
  validNewId(index,newId);
  const names=new Set(index.keys()), map=new Map([[source[1].id,newId]]);
  names.add(newId);
  visit(source,n=>{
    const id=n[1].id;
    if(id && !map.has(id)){const next=copyId(names,id);map.set(id,next);names.add(next);}
  });
  const result=structuredClone(source);
  visit(result,n=>{
    const attrs=n[1];
    for(const [k,v] of Object.entries(attrs)) attrs[k]=k==='id'?map.get(v):updateAttr(k,v,map);
    if(n[0]==='style')for(let i=2;i<n.length;i++)if(typeof n[i]==='string')n[i]=remapSheet(n[i],map);
  });
  return {result,map};
}
export function externalCopyStyles(root,original,map) {
  const edits=[];
  function search(node,path) {
    if(!Array.isArray(node) || node===original)return;
    if(node[0]==='style') {
      for(let i=2;i<node.length;i++) {
        const css=node[i];
        if(typeof css!=='string')continue;
        const value=remapSheet(css,map,true);
        if(value!==css)edits.push({path:[...path,i],value});
      }
    } else for(let i=2;i<node.length;i++)search(node[i],[...path,i]);
  }
  search(root,['source','svg']);return edits;
}
export function assertCanRemove(model,source,keepChildren=false) {
  const ids=new Set();
  if(keepChildren)ids.add(source[1].id);
  else visit(source,n=>{if(n[1].id)ids.add(n[1].id);});
  function inspectRig(value) {
    if(typeof value==='string' && ids.has(value)) throw Error('对象仍有关联绑定，请先解绑 '+value);
    if(value && typeof value==='object')for(const v of Object.values(value))inspectRig(v);
  }
  inspectRig(model.rig);inspectRig(model.structure);
  const token=ids.size>0 && new RegExp('(?:^|;)\\s*(?:'+[...ids].map(regexEscape).join('|')+')\\.');
  function search(n) {
    if(!Array.isArray(n) || (n===source && !keepChildren))return;
    const attrs=n[1];
    const values=[...Object.entries(attrs)];
    if(n[0]==='style')values.push(['sheet',n.slice(2).join('')]);
    for(const [key,v] of values) {
      if(typeof v!=='string')continue;
      const reference=(key==='href' || key==='xlink:href') && v.startsWith('#') && ids.has(v.slice(1));
      if(reference || [...v.matchAll(urlPattern)].some(m=>ids.has(m[2])) ||
          (idrefs.has(key) && v.split(/\s+/).some(id=>ids.has(id))) || ((key==='begin'||key==='end') && token && token.test(v)))
        throw Error('对象仍被 SVG 引用，请先解除 '+(attrs.id??n[0]));
    }
    for(let i=2;i<n.length;i++)search(n[i]);
  }
  search(model.source.svg);
}
