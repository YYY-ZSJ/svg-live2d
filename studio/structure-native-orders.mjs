import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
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
  if(cache.schema!==1||cache.basis!=='svg-rest-paint-removal'||cache.space!=='svg-rest-user'
    ||!hash(cache.sourceFingerprint)||!hash(cache.imageSha256)||!Number.isInteger(cache.sourceRevision)
    ||!Array.isArray(cache.view)||cache.view.length!==4||!cache.view.every(Number.isFinite)||cache.view[2]<=0||cache.view[3]<=0
    ||!Array.isArray(cache.pixelSize)||cache.pixelSize.length!==2||!cache.pixelSize.every(n=>Number.isInteger(n)&&n>0)
    ||![cache.candidates,cache.trials,cache.unsupported].every(Array.isArray))throw Error('原生局部测量格式无效');
  const seen=new Set();for(const c of cache.candidates)checkRegion(c,...cache.pixelSize,cache.view,index,seen);
}

export function planNativeOrders(model,index,cmd){
  if(!['structure.nativeImport','structure.nativeReview'].includes(cmd.op))return null;
  const source=sourceFingerprint(model),old=model.structure?.nativeOrders;
  if(cmd.op==='structure.nativeReview'){
    if(!old||old.sourceFingerprint!==source)throw Error('源几何、画幅或资源已变化，请重新测量局部遮挡');
    const i=old.candidates.findIndex(c=>c.id===cmd.id);
    if(i<0||!statuses.has(cmd.status))throw Error('请选择存在的局部关系与复核状态');
    const candidate={...old.candidates[i],status:cmd.status};
    if(cmd.status==='candidate')delete candidate.review;
    else candidate.review={source:'local-rest-review',note:String(cmd.note??''),sourceFingerprint:source,revision:model.revision};
    return [setValue(model,['structure','nativeOrders','candidates',i],candidate)];
  }
  const cache=structuredClone(cmd.value);if(!cache)throw Error('缺少原生局部测量');
  if(cache.sourceRevision!==model.revision||cache.sourceFingerprint!==source||JSON.stringify(cache.view)!==JSON.stringify(model.view))
    throw Error('测量依据与当前工程不同，请重新测量局部遮挡');
  checkNativeOrders(cache,index);
  const previous=new Map((old?.sourceFingerprint===source?old.candidates:[]).map(c=>[c.id,c]));
  for(const c of cache.candidates){
    c.status='candidate';delete c.review;
    const keep=previous.get(c.id);
    if(keep?.review&&keep.front===c.front&&keep.behind===c.behind&&JSON.stringify(keep.runs)===JSON.stringify(c.runs)){
      c.status=keep.status;c.review=structuredClone(keep.review);
    }
  }
  if(model.structure)return [setValue(model,['structure','nativeOrders'],cache)];
  return [setValue(model,['structure'],{...svgStructure(model),nativeOrders:cache})];
}
