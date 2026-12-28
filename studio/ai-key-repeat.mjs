import {fields} from './ai-cues.mjs';
import {keyRounder,rowAt,rowPath} from './ai-key-curves.mjs';

// Limit generated data before an accidental open-ended range can fill the heap.
const maxNewKeys=1_000_000;

function invalid(at,message){
  throw Object.assign(Error(at+' '+message),{at});
}

function windowFor(spec,i){
  const path='keys.repeat['+i+']';
  const {from=0,to,every,bones,params,add={},digits}=fields(spec,['from','to','every','bones','params','add','digits'],path);
  if(![from,to,every].every(Number.isSafeInteger)||from<0||every<1||to-from<=every)
    invalid(path,'帧号需要 0 ≤ from < from + every < to，to 不含');
  const kind=bones===undefined?'params':'bones',ids=spec[kind];
  if(bones!==undefined&&params!==undefined||!Array.isArray(ids)||!ids.length||
      ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)
    invalid(path,'请指定 bones 或 params 中的一种，名称非空且不重复');
  if(!add||typeof add!=='object'||Array.isArray(add))invalid(path+'.add','需要按通道名给出每轮增量');
  for(const [key,value] of Object.entries(add))if(!Number.isFinite(value))invalid(path+'.add.'+key,'需要有限增量');
  return {path,from,to,every,kind,ids,add,round:keyRounder(digits,path),used:new Set()};
}

// Take only the authored first period. Later authored values win at their
// timestamps; they do not become the source of subsequent cycles.
function extend(track,span,budget){
  const {path,from,to,every,add,used,round}=span,{at,key,rows,indices}=track;
  const items=new Map();
  let previous=-1;
  for(const [i,row] of rows.entries()){
    const where=rowPath(at,i,indices),[t]=rowAt(row,where);
    if(!Number.isSafeInteger(t)||t<=previous)invalid(where,'重复段源轨需要递增的非负整数帧号');
    items.set(t,{row,index:indices?.[i]??i});
    previous=t;
  }
  let found=false;
  const delta=Object.hasOwn(add,key)?add[key]:0;
  for(const [i,row] of rows.entries()){
    const [t,value,...curve]=row;
    if(t<from||t>=from+every)continue;
    if(!Number.isFinite(value))invalid(rowPath(at,i,indices),'重复拍点需要数值键');
    found=true;
    used.add(key);
    const count=Math.floor((to-1-t)/every);
    if(count>budget.remaining+items.size)invalid(path,'重复段过长，请缩短 to 或增大 every');
    for(let n=1;n<=count;n++){
      const frame=t+n*every;
      if(items.has(frame))continue;
      if(--budget.remaining<0)invalid(path,'重复生成的键过多，请拆成较短的段');
      const v=round(value+n*delta);
      if(!Number.isFinite(v))invalid(path+'.add.'+key,'累计值溢出');
      items.set(frame,{row:[frame,v,...curve],index:indices?.[i]??i});
    }
  }
  if(!found)return false;
  const ordered=[...items.values()].sort((a,b)=>a.row[0]-b.row[0]);
  track.rows=ordered.map(item=>item.row);
  track.indices=ordered.map(item=>item.index);
  return true;
}

export function repeatKeys(spec,fps,bones,params){
  if(spec===undefined)return;
  if(fps===undefined)invalid('keys.repeat','请用 keys.fps 指定拍点帧率');
  if(!Array.isArray(spec)||!spec.length)invalid('keys.repeat','需要非空段列表');
  const budget={remaining:maxNewKeys},spans={bones:new Map(),params:new Map()};
  for(const [i,item] of spec.entries()){
    const span=windowFor(item,i),{kind,ids,path,from,to}=span;
    for(const [j,id] of ids.entries()){
      const where=path+'.'+kind+'['+j+']',prior=spans[kind].get(id)??[];
      if(prior.some(other=>from<other.to&&other.from<to))invalid(where,id+' 的重复段重叠');
      prior.push(span);spans[kind].set(id,prior);
      let found=false;
      if(kind==='params'&&Object.hasOwn(params,id)){
        const track={key:id,at:'keys.params.'+id,rows:params[id]};
        found=extend(track,span,budget);
        params[id]=track.rows;
      }else if(kind==='bones'){
        for(const track of bones.get(id)?.values()??[])if(extend(track,span,budget))found=true;
      }
      if(!found)invalid(where,id+' 的首轮缺少同批直写键，请检查名称和时间范围');
    }
    for(const key of Object.keys(span.add))if(!span.used.has(key))invalid(path+'.add.'+key,'未命中首轮直写通道');
  }
}