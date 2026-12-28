import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {depthBasis,materialInput,surfaceKinds,orderField} from './structure-material-input.mjs';
import {digestText} from './resource-digest.mjs';
import {planRig} from './rig-commands.mjs';
import {svgStructure} from './structure-svg.mjs';

const statuses=new Set(['candidate','confirmed','rejected']);
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function checkRegion(region,w,h,view,index,seen){
  const {id,front,behind,runs,bounds}=region;
  if(typeof id!=='string'||!id||seen.has(id)||!statuses.has(region.status)||!front||!behind||front===behind
    ||(index&&(!index.has(front)||!index.has(behind))))throw Error('局部遮挡候选引用无效');
  seen.add(id);
  if(!Array.isArray(runs)||!runs.length||!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite))throw Error('局部遮挡范围无效');
  let area=0,prevY=-1,prevRight=-1,left=w,top=h,right=0,bottom=0;
  for(const run of runs){
    if(!Array.isArray(run)||run.length!==3||!run.every(Number.isInteger))throw Error('局部遮挡像素行无效');
    const [y,x,end]=run;
    if(y<0||y>=h||x<0||x>=end||end>w||y<prevY||(y===prevY&&x<prevRight))throw Error('局部遮挡像素范围错位');
    area+=end-x;left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,end);bottom=Math.max(bottom,y+1);
    prevY=y;prevRight=end;
  }
  const mapped=[view[0]+left*view[2]/w,view[1]+top*view[3]/h,view[0]+right*view[2]/w,view[1]+bottom*view[3]/h];
  if(area!==region.supportPixels||mapped.some((v,i)=>Math.abs(v-bounds[i])>1e-7*Math.max(1,Math.abs(v))))throw Error('局部遮挡支持范围与像素不符');
}

export function checkNativeOrders(cache,index){
  const materials=orderField(cache.basis)!=='nativeOrders';
  if(cache.schema!==1||typeof cache.basis!=='string'||cache.space!=='svg-rest-user'
    ||!hash(cache.sourceFingerprint)||!hash(cache.imageSha256)||!Number.isInteger(cache.sourceRevision)
    ||!Array.isArray(cache.view)||cache.view.length!==4||!cache.view.every(Number.isFinite)||cache.view[2]<=0||cache.view[3]<=0
    ||!Array.isArray(cache.pixelSize)||cache.pixelSize.length!==2||!cache.pixelSize.every(n=>Number.isInteger(n)&&n>0)
    ||![cache.candidates,cache.trials,cache.unsupported].every(Array.isArray))throw Error('原生局部测量格式无效');
  const ids=materials?new Set(surfaceKinds):index,seen=new Set();
  if(materials){
    if(!Array.isArray(cache.owners)||cache.owners.some(r=>!Array.isArray(r)||r.length!==3||!surfaceKinds.includes(r[1])||!r.every(x=>typeof x==='string'&&x.length))
      ||new Set(cache.owners.map(r=>r[0])).size!==cache.owners.length||digestText(JSON.stringify(cache.owners))!==cache.materialFingerprint)
      throw Error('材质归属记录或其指纹无效');
    const targets=new Map(cache.owners.map(([id,kind])=>[id,kind]));
    for(const c of cache.candidates)for(const [list,kind] of [[c.frontSources,c.front],[c.visibleNeighbors,c.behind]]){
      if(!Array.isArray(list)||list.some(id=>targets.get(id)!==kind||(index&&!index.has(id))))throw Error('局部源材质引用无效');
    }
  }
  if(cache.basis===depthBasis){
    if(!hash(cache.depthWeightSha256))throw Error('估计深度缺少权重摘要');
    for(const t of cache.trials){
      if(!Array.isArray(t.materials)||t.materials.length!==2||t.materials[0]===t.materials[1]||
        !t.materials.every(k=>surfaceKinds.includes(k))||!Number.isInteger(t.radiusPixels)||t.radiusPixels<=0||!Array.isArray(t.windows))
        throw Error('局部深度观测缺少两种邻接材质或取样域');
      for(const w of t.windows){
        if(!Array.isArray(w.at)||w.at.length!==2||!w.at.every((v,i)=>Number.isInteger(v)&&v>=0&&v<cache.pixelSize[i]))throw Error('局部深度观测点越界');
        for(const [k,score] of [['depthFront','minDisparity'],['sourceFront','sourceVote']]){
          if(w[k]===null&&w[score]===null)continue;
          if(!t.materials.includes(w[k])||!Number.isFinite(w[score])||w[score]<0||w[score]>1)throw Error('局部前后方向与观测值不一致');
        }
      }
    }
  }
  for(const c of cache.candidates)checkRegion(c,...cache.pixelSize,cache.view,ids,seen);
}

function reviewedCrossing(model,index,cache,cmd,source){
  const observed=cache?.candidates.find(c=>c.id===cmd.id);
  if(!observed||observed.status!=='confirmed'||!observed.review)throw Error('请先复核并确认静止原画的局部关系');
  const value=structuredClone(cmd.value??{});
  const contains=(tree,id)=>Array.isArray(tree)&&(tree[1].id===id||tree.slice(2).some(c=>contains(c,id)));
  const raw=orderField(cache.basis)==='nativeOrders';
  const front=raw?[observed.front]:observed.frontSources,behind=raw?[observed.behind]:observed.visibleNeighbors;
  if(!front.some(id=>contains(index.get(value.upper),id))||!behind.some(id=>contains(index.get(value.lower),id)))
    throw Error('请指定原稿中同父的前后绘片，或显式选择各自包含观测源的父组');
  value.evidence={basis:cache.basis,candidate:observed.id,sourceFingerprint:source,reviewNote:observed.review.note};
  return planRig(model,index,{op:'binding.set',kind:'crossing',value});
}

export function planNativeOrders(model,index,cmd){
  if(!['structure.nativeImport','structure.nativeReview','structure.bindOrder'].includes(cmd.op))return null;
  const category=cmd.op==='structure.nativeImport'?cmd.value?.basis:cmd.basis;
  const key=orderField(category),source=sourceFingerprint(model),old=model.structure?.[key];
  const identity=key==='nativeOrders'?null:materialInput(model).materialFingerprint;
  if(cmd.op!=='structure.nativeImport'){
    if(old&&identity&&old.materialFingerprint!==identity)throw Error('材质归属已经变化，请重新测量');
    if(!old||old.sourceFingerprint!==source)throw Error('源几何、画幅或资源已变化，请重新测量局部遮挡');
    if(cmd.op==='structure.bindOrder')return reviewedCrossing(model,index,old,cmd,source);
    const i=old.candidates.findIndex(c=>c.id===cmd.id);
    if(i<0||!statuses.has(cmd.status))throw Error('请选择存在的局部关系与复核状态');
    const candidate={...old.candidates[i],status:cmd.status};
    if(cmd.status==='candidate')delete candidate.review;
    else candidate.review={source:'local-rest-review',note:String(cmd.note??''),sourceFingerprint:source,revision:model.revision};
    return [setValue(model,['structure',key,'candidates',i],candidate)];
  }
  const cache=structuredClone(cmd.value);if(!cache)throw Error('缺少原生局部测量');
  if(cache.sourceRevision!==model.revision||cache.sourceFingerprint!==source||JSON.stringify(cache.view)!==JSON.stringify(model.view))
    throw Error('测量依据与当前工程不同，请重新测量局部遮挡');
  checkNativeOrders(cache,index);
  if(identity&&cache.materialFingerprint!==identity)throw Error('测量采用了不同的源部件归属，请重新测量');
  const previous=new Map((old?.sourceFingerprint===source&&(!identity||identity===old.materialFingerprint)?old.candidates:[]).map(c=>[c.id,c]));
  for(const c of cache.candidates){
    c.status='candidate';delete c.review;
    const keep=previous.get(c.id);
    if(keep?.review&&keep.front===c.front&&keep.behind===c.behind&&JSON.stringify(keep.runs)===JSON.stringify(c.runs)){
      c.status=keep.status;c.review=structuredClone(keep.review);
    }
  }
  if(model.structure)return [setValue(model,['structure',key],cache)];
  return [setValue(model,['structure'],{...svgStructure(model),[key]:cache})];
}
