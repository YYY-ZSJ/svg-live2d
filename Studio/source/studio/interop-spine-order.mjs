import {clipTargets,orderedClip} from './drawing-order.mjs';
import {externalId,forwardSteps} from './interop-spine-tracks.mjs';

const targets=(slot,empty)=>Object.entries(slot.choices).filter(([choice])=>choice!==empty).map(([,id])=>id);

function parentOfGroup(svg,ids){
  const wanted=new Set(ids);
  function find(node){
    const children=node.slice(2).filter(Array.isArray);
    const group=children.map(c=>c[1]?.id).filter(id=>wanted.has(id));
    if(group.length===ids.length)return {parent:node[1]?.id,group};
    if(group.length)return;
    for(const child of children){
      const match=find(child);
      if(match)return match;
    }
  }
  return find(svg);
}

// Offsets are relative to the original slot indices. Unlisted slots fill the holes in order.
export function orderedSlots(names,offsets=[]){
  if(!Array.isArray(offsets))throw Error('绘序偏移需要数组');
  const order=new Array(names.length),moved=new Set(),positions=new Map(names.map((slot,i)=>[slot,i]));
  let last=-1;
  for(const {slot,offset} of offsets){
    const i=positions.get(slot)??-1,to=i+offset;
    if(i<=last||!Number.isInteger(offset)||to<0||to>=order.length||order[to]!=null)
      throw Error('槽位重复、逆序或目标位置无效 '+slot);
    order[to]=slot;moved.add(slot);last=i;
  }
  const rest=names.filter(n=>!moved.has(n));
  for(let i=0,k=0;i<order.length;i++)if(order[i]==null)order[i]=rest[k++];
  return order;
}

export function readOrder(model,data,{native,regions},losses){
  const enabled=Object.values(data.animations??{}).some(a=>a.drawOrder?.length);
  const groups=new Map(native.map(({record,empty})=>[record.id,targets(record,empty)]));
  const markers=regions.filter(r=>r.geometryId||r.pathId||r.placeholder).map(r=>['g',{id:r.target}]);
  const sequence=[...groups.values()].flat(),parent=sequence.length>1&&parentOfGroup([...model.source.svg,...markers],sequence);
  const names=(data.slots??[]).map(s=>s.name);
  if(groups.size<2||!parent?.parent||model.rig.orders?.some(r=>r.parent===parent.parent)){
    if(enabled)losses.push('drawOrder 需要至少两个已映射槽位共享一个没有既存绘序规则的绘制父级');
    return {};
  }
  const setup=sequence.some((id,i)=>parent.group[i]!==id);
  if(!enabled&&!setup)return {};
  const id=externalId('SpineOrder',parent.parent);
  const rule={id,parent:parent.parent,targets:sequence,setup:true};
  function track(label,frames,properties){
    if(!frames?.length)return;
    try{
      let last=-1;
      const keys=frames.map(({time=0,offsets})=>{
        if(!Number.isFinite(time)||time<0||time<=last)throw Error('时间无效');
        last=time;
        const order=orderedSlots(names,offsets);
        return [time,offsets?.length?order.flatMap(s=>groups.get(s)??[]):null,'step'];
      });
      properties.push({id,kind:'order',target:id,channel:'sequence',timePrecision:'float32',keys});
    }catch(e){losses.push(label+'/drawOrder 未映射，'+e.message);}
  }
  return {rule,track};
}

// A native fixed cut keeps the same targets as drawings move through it.
// Spine always follows the current slot order, even with no clip timeline.
function fixedCuts(rig,geometry,rule){
  if(!rule)return [];
  const cuts=(rig.attachments??[]).filter(a=>a.kind==='clip'&&geometry.has(a.id)&&!a.order);
  return cuts.map(a=>({id:a.id,fixed:new Set(clipTargets(rig,a)),
    draw:orderedClip(rig,{...a,order:rule.id})}));
}

function changedCut(cuts,rule,sequence){
  for(const {id,fixed,draw} of cuts){
    // All alternatives of a slot are adjacent by this point.
    const moved=draw({}, {},{[rule.id]:sequence});
    if(moved.length!==fixed.size||moved.some(target=>!fixed.has(target)))return id;
  }
}

export function writeOrder(rig,supported,losses,geometry=new Set()){
  const names=[...supported.keys()],owner=new Map();
  for(const [id,{slot,empty}] of supported)for(const target of targets(slot,empty))owner.set(target,id);
  const covers=rule=>rule.targets.length===owner.size&&rule.targets.every(id=>owner.has(id));
  const rule=rig.orders?.find(covers),cuts=fixedCuts(rig,geometry,rule);
  for(const r of rig.orders??[])if(r!==rule||r.parameter)losses.push('原生 orders（参数或部分绘序）未映射 '+r.id);
  return (label,rows,required=false)=>{
    function failed(message,hint='请核对导出槽位和绘序覆盖范围，同一槽位的所有备选附件需要相邻'){
      if(required)throw Object.assign(Error(message),{at:'asset.options.bake.orders',hint});
      losses.push(message);
    }
    const row=rows.find(r=>r.target===rule?.id);
    for(const r of rows)if(r!==row)failed(label+'/'+r.target+' 绘序未覆盖导出槽位');
    if(!row){if(required)failed(label+' 缺少指定的绘序');return;}
    let frames,change;
    try{
      frames=forwardSteps(row.keys).map(([time,sequence])=>{
        if(!sequence&&rule.setup)sequence=rule.targets;
        if(!sequence)return {time};
        const order=[];
        for(const id of sequence){
          const slot=owner.get(id);
          if(order.at(-1)!==slot)order.push(slot);
        }
        if(order.length!==names.length)throw Error(time+' 秒的同槽位备选附件被其他槽分隔');
        if(cuts.length&&!change){
          const id=changedCut(cuts,rule,sequence);
          if(id)change=label+' 在 '+time+' 秒的固定裁剪 '+id+' 导出后会随绘序改变范围';
        }
        const position=new Map(order.map((slot,i)=>[slot,i]));
        const offsets=names.map((slot,i)=>({slot,offset:position.get(slot)-i})).filter(x=>x.offset);
        return offsets.length?{time,offsets}:{time};
      });
    }catch(e){return failed(label+'/drawOrder 未导出，'+e.message);}
    if(change)failed(change,'请确认是否允许裁剪跟随绘序 '+rule.id+'，或将换序限制在固定裁剪范围内');
    return frames;
  };
}
