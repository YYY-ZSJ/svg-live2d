import {setValue} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

export const surfaceKinds=['hair','face','skin','clothing','accessory','body'];
const pair=(p,test)=>Array.isArray(p)&&p.length===2&&p.every(test);
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const keyFor=(fp,id,size,px)=>'paint-point/'+digestText(JSON.stringify([fp,id,size,px])).slice(0,24);
const cell=(xy,view,size)=>xy.map((v,i)=>Math.floor((v-view[i])*size[i]/view[i+2]));

function validRecord(r){
  return r&&hash(r.sourceFingerprint)&&hash(r.islandSha256)&&typeof r.target==='string'&&r.target&&
    pair(r.size,n=>Number.isInteger(n)&&n>0&&n<=2048)&&pair(r.pixel,Number.isInteger)&&
    r.pixel.every((v,i)=>v>=0&&v<r.size[i])&&pair(r.point,Number.isFinite)&&
    r.id===keyFor(r.sourceFingerprint,r.target,r.size,r.pixel)&&Number.isSafeInteger(r.supportPixels)&&
    r.supportPixels>0&&r.supportPixels<=r.size[0]*r.size[1]&&Number.isSafeInteger(r.revision)&&r.revision>=0&&
    [...surfaceKinds,'background'].includes(r.kind)&&typeof r.note==='string'&&r.note.trim()&&r.basis==='confirmed-visible-point';
}

export function checkPaintWitnesses(model,index){
  const rows=model.structure?.paintWitnesses;if(rows===undefined)return;
  if(!Array.isArray(rows))throw Error('局部材质标记需要列表');
  const seen=new Set(),fp=sourceFingerprint(model);
  for(const r of rows){
    if(!validRecord(r)||seen.has(r.id))throw Error('原画局部材质标记无效');
    if(r.sourceFingerprint===fp&&(!index.has(r.target)||cell(r.point,model.view,r.size).some((v,i)=>v!==r.pixel[i])))
      throw Error('局部标记与当前源件或采样位置不同');
    seen.add(r.id);
  }
}

export function witnessKinds(rows,fingerprint,svg){
  const result=new Map();
  for(const r of rows??[]){
    if(r.sourceFingerprint!==fingerprint)continue;
    if(!result.has(r.target))result.set(r.target,new Set());
    result.get(r.target).add(r.kind);
  }
  function collect(node){
    if(!Array.isArray(node))return;
    const id=node[1].id,kinds=new Set(result.get(id));
    for(const child of node.slice(2))for(const kind of collect(child)??[])kinds.add(kind);
    if(kinds.size&&id)result.set(id,kinds);
    return kinds;
  }
  if(result.size&&svg)collect(svg);
  return result;
}

export function paintConflict(kinds,part,expected=part.kind){
  if(!kinds?.size)return false;
  const kind=expected==='strand'?'hair':expected;
  return part.targets.some(id=>[...(kinds?.get(id)??[])].some(k=>k!==kind));
}

export function planPaintWitness(model,index,cmd){
  const old=model.structure?.paintWitnesses??[];
  let rows;
  if(cmd.kind===null){
    rows=old.filter(r=>r.id!==cmd.id);
    if(rows.length===old.length)throw Error('找不到要撤回的局部材质标记');
  }else{
    const report=cmd.value,fp=sourceFingerprint(model),sample=report?.samples?.[cmd.sample??0];
    if(report?.method!=='rest-svg-source-coverage-v1'||report.sourceFingerprint!==fp||report.sourceRevision!==model.revision||
      JSON.stringify(report.view)!==JSON.stringify(model.view))throw Error('原画或修订已改变，请重新拾取绘片');
    const island=report.islands?.[sample?.island];
    if(!sample?.target||!index.has(sample.target)||sample.state!=='paint-observed'||island?.target!==sample.target||
      !island.runs?.some(([y,x,right])=>y===sample.pixel[1]&&x<=sample.pixel[0]&&sample.pixel[0]<right))
      throw Error('请选择有原件覆盖、已测量可见范围的像素');
    const id=keyFor(fp,sample.target,report.size,sample.pixel);
    const record={id,target:sample.target,kind:cmd.kind,note:typeof cmd.note==='string'?cmd.note.trim():'',basis:'confirmed-visible-point',point:sample.point,
      pixel:sample.pixel,size:report.size,islandSha256:island.runsSha256,supportPixels:island.supportPixels,
      sourceFingerprint:fp,revision:model.revision};
    if(!validRecord(record))throw Error('请选择材质并填写局部判断依据');
    rows=[...old.filter(r=>r.id!==id),record];
  }
  return model.structure?[setValue(model,['structure','paintWitnesses'],rows)]:
    [setValue(model,['structure'],{...svgStructure(model),paintWitnesses:rows})];
}
