import {audioClip} from './performance-wav.mjs';
import {setValue,removeValue,nodePath} from './change-data.mjs';
import {digestBase64} from './resource-digest.mjs';
import {sourceResourceUses} from './release-resources.mjs';

const verified=new WeakMap();
function checkUri(uri) {
  if (typeof uri!=='string' || !uri.trim() || uri.trim()!==uri || /[\u0000-\u001f]/.test(uri) || /^(?:#|data:|javascript:)/i.test(uri) || ['constructor','prototype','__proto__'].includes(uri)) throw Error('资源 URI 无效');
}
function resource(mime,data,expected) {
  if (typeof mime!=='string' || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(mime)) throw Error('资源 MIME 类型无效');
  const sha256=digestBase64(data);
  if(expected!==undefined && expected!==sha256)throw Error('资源 SHA-256 与实际字节不符');
  return {mime,data,sha256};
}
export function validateResources(model) {
  if(model.resources===undefined)return;
  if(!model.resources || typeof model.resources!=='object' || Array.isArray(model.resources))throw Error('工程资源表无效');
  for(const [uri,r] of Object.entries(model.resources)) {
    checkUri(uri);
    if (!r || typeof r!=='object' || typeof r.sha256!=='string')throw Error('缺少资源摘要 '+uri);
    const previous=verified.get(r);
    if(previous && previous.data===r.data && previous.sha256===r.sha256 && previous.mime===r.mime)continue;
    verified.set(r,resource(r.mime,r.data,r.sha256));
  }
}

function resourceUses(model) {
  const uses=sourceResourceUses(model.source.svg);
  for(const clip of model.animation?.clips??[]){
    if(!audioClip(clip))continue;
    const uri=clip.performance.uri;
    if(!uses.has(uri))uses.set(uri,new Set());
    uses.get(uri).add('动画片段 '+clip.id);
  }
  return uses;
}
export function resourceInfo(model,uri) {
  const table=model.resources??{},uses=resourceUses(model);
  const describe=name=>{
    if(!Object.hasOwn(table,name))throw Error('资源表中没有 '+name);
    const r=table[name],pad=r.data.endsWith('==')?2:r.data.endsWith('=')?1:0;
    return {uri:name,mime:r.mime,bytes:r.data.length/4*3-pad,sha256:r.sha256,references:[...(uses.get(name)??[])]};
  };
  return uri===undefined ? Object.keys(table).map(describe) : describe(uri);
}

export function planResources(model,index,cmd) {
  if(!['resource-set','resource-remove','resource-attach'].includes(cmd.op))return null;
  const table=model.resources??{},uri=cmd.uri;
  if (cmd.op!=='resource-attach' || uri!==null)checkUri(uri);
  if (cmd.op==='resource-set') {
    const r=resource(cmd.mime,cmd.data,cmd.sha256);
    return [model.resources ? setValue(model,['resources',uri],r) : setValue(model,['resources'],{[uri]:r})];
  }
  if (uri!==null && !Object.hasOwn(table,uri))throw Error('资源表中没有 '+uri);
  if (cmd.op==='resource-remove') {
    const owners=resourceUses(model).get(uri);
    if (owners?.size)throw Error('先替换或解除这些对象的资源引用 '+[...owners].join('、'));
    return [removeValue(model,['resources',uri])];
  }
  const node=index.get(cmd.id);
  if(!['image','feImage'].includes(node?.[0].split(':').at(-1)))throw Error('请选择 image 或 feImage SVG 对象');
  const attrs=node[1],keys=['href','xlink:href'].filter(key=>Object.hasOwn(attrs,key)),prefix=[...nodePath(model,cmd.id),1];
  if (uri===null) {
    if (!keys.length)throw Error('对象没有可解除的资源引用');
    return keys.map(key=>removeValue(model,[...prefix,key]));
  }
  return (keys.length?keys:['href']).map(key=>setValue(model,[...prefix,key],uri));
}
