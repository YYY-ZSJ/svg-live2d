// Changes carry both sides so saved history can be replayed without re-running inference.
function container(model,path) {
  if (!Array.isArray(path) || !path.length) throw Error('文档路径为空');
  let object=model;
  for (const key of path) {
    if (!(typeof key==='string' || Number.isSafeInteger(key)) || ['__proto__','prototype','constructor'].includes(String(key))) throw Error('无效文档路径');
  }
  for (const key of path.slice(0,-1)) {
    if (!object || !Object.hasOwn(object,key)) throw Error('文档容器不存在 '+path.join('/'));
    object=object[key];
  }
  if (!object || typeof object!=='object') throw Error('无效文档容器');
  return [object,path.at(-1)];
}
const present=value=>({exists:true,value:structuredClone(value)});
function property(model,path,after) {
  const [object,key]=container(model,path);
  const before=Object.hasOwn(object,key)?present(object[key]):{exists:false};
  if(before.exists&&!after.exists&&!Array.isArray(object)){
    const keys=Object.keys(object),next=keys[keys.indexOf(String(key))+1];
    if(next!==undefined)before.insertBefore=next;
  }
  return {scope:'value',path:[...path],before,after};
}
export function setValue(model,path,value) {return property(model,path,present(value));}
export function removeValue(model,path) {return property(model,path,{exists:false});}
export function listSplice(model,path,index,deleteCount,items=[]) {
  const [object,key]=container(model,path), list=object[key];
  if (!Array.isArray(list) || !Array.isArray(items) || !Number.isSafeInteger(index) || !Number.isSafeInteger(deleteCount) || index<0 || deleteCount<0 || index+deleteCount>list.length) throw Error('列表编辑超出范围');
  return {scope:'splice',path:[...path],index,before:structuredClone(list.slice(index,index+deleteCount)),after:structuredClone(items)};
}
export function applyDataChange(model,delta,side) {
  if (delta.scope!=='value' && delta.scope!=='splice') return false;
  const [object,key]=container(model,delta.path), value=delta[side];
  if (delta.scope==='splice') {
    const other=side==='before'?'after':'before';
    object[key].splice(delta.index,delta[other].length,...structuredClone(value));
  } else if (value.exists) {
    const insert=!Object.hasOwn(object,key)&&value.insertBefore!==undefined?Object.keys(object).indexOf(value.insertBefore):-1;
    object[key]=structuredClone(value.value);
    if(insert>=0){
      // Parameters and resources are shown in authored order. Restore a removed key in its old slot.
      for(const name of Object.keys(object).slice(insert)){
        if(name===String(key))continue;
        const descriptor=Object.getOwnPropertyDescriptor(object,name);
        delete object[name];Object.defineProperty(object,name,descriptor);
      }
    }
  }
  else delete object[key];
  return true;
}
export function nodePath(model,id) {
  const path=['source','svg'];
  function visit(node) {
    if (!Array.isArray(node)) return false;
    if (node[1].id===id) return true;
    for (let i=2;i<node.length;i++) {
      path.push(i);
      if (visit(node[i])) return true;
      path.pop();
    }
    return false;
  }
  if (!visit(model.source.svg)) throw Error('找不到 SVG 对象 '+id);
  return path;
}
