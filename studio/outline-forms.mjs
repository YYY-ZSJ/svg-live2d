import {pathSegments,segmentText} from './path-data.mjs';
import {buildKeyform} from './keyforms.mjs';

// Use the actual control point layout. A shorthand S becomes C when its
// implicit handle is edited. That change does not invalidate the addresses.
const explicit={S:'C',T:'Q',H:'L',V:'L'};
export const outlineTopology=segments=>segments.map(s=>explicit[s.type]??s.type).join('');

export function checkOutlines(rig,index,checkForm){
  const singles=new Set();
  for(const form of rig.outlines??[]){
    const {target,refs,topology}=form;
    const path=index.get(target);
    if(path?.[0]!=='path')throw Error('轮廓关键形需要 SVG 路径 '+target);
    const segments=pathSegments(path[1].d);
    if(topology!==outlineTopology(segments))throw Error(target+' 轮廓段序改变，请先核对或移除 '+form.id);
    if(!Array.isArray(refs)||!refs.length)throw Error(target+' 缺少轮廓点');
    const used=new Set();
    for(const ref of refs){
      if(!Array.isArray(ref)||ref.length!==2)throw Error('轮廓点应为 [段号,角色]');
      const [i,role]=ref,s=segments[i];
      if(!Number.isSafeInteger(i)||!s||s.type==='Z'||!['end','c1','c2','q'].includes(role)||!s[role]||used.has(ref.join()))
        throw Error(target+' 轮廓点不存在或重复 '+ref);
      used.add(ref.join());
    }
    checkForm(form,rig,refs.length);
    if(form.axes.length===1){
      const id=JSON.stringify([target,form.axes[0].parameter]);
      if(singles.has(id))throw Error('同一绘片的单轴轮廓键重复 '+id);
      singles.add(id);
    }
    if(form.arc||form.pivot||form.keys.some(k=>!k.value.offsets||Object.keys(k.value).length!==1))
      throw Error(target+' 轮廓关键形只写局部点位移');
  }
}

// Keep untouched strokes in their original coordinate mode. A moving
// endpoint can affect the next relative command, including the one after Z.
// A moving handle can affect an implicit S or T even if the pen stays put.
function outlineWriter(segments,moving){
  const chunks=[],updates=[];
  let last=-1,start=-1,fixed=[];
  function flush(){
    if(fixed.length)chunks.push(fixed.join(' '));
    fixed=[];
  }
  for(const [i,s] of segments.entries()){
    if(s.type==='M')start=i;
    if(s.type!=='Z'&&(moving.has(i)||moving.has(last))){
      flush();
      updates.push({slot:chunks.length,s,pen:segments[last]?.end??[0,0],previous:segments[i-1]});
      chunks.push('');
    }else fixed.push(s.raw);
    last=s.type==='Z'?start:i;
  }
  flush();
  return ()=>{
    for(const {slot,s,pen,previous} of updates)chunks[slot]=segmentText(s,pen,previous,true);
    return chunks.join(' ');
  };
}

// Compile once per target. Controls that coincide in the drawing can move
// independently, while multiple axes on the same control add their offsets.
export function outlineControls(d,forms){
  const segments=pathSegments(d,{sourceCommands:true}),points=new Map(),cache=new Map();
  const moving=new Set();
  function point([i,role]){
    const address=i+','+role;
    if(!points.has(address)){
      moving.add(i);
      const start=segments[i][role],value=[...start];
      segments[i][role]=value;
      points.set(address,{start,value});
    }
    return points.get(address).value;
  }
  const channels=forms.map(f=>({sample:buildKeyform(f,cache),values:f.refs.map(point)}));
  // Replacing an editable end point detaches the subsequent pen. Reconnect
  // it and closing edges, keeping implicit controls independently editable.
  let start;
  for(let i=0;i<segments.length;i++){
    const s=segments[i];
    if(i)s.from=segments[i-1].end;
    if(s.type==='M')start=s.end;
    if(s.type==='Z')s.end=start;
  }
  const controls=[...points.values()];
  function apply(pose){
    for(const {value,start} of controls){value[0]=start[0];value[1]=start[1];}
    for(const {sample,values} of channels)sample(pose,values);
    for(const {value,start} of controls)if(value[0]!==start[0]||value[1]!==start[1])return true;
    return false;
  }
  return {apply,segments,controls,moving};
}

export function bindOutline(d,forms){
  const {segments,moving,apply}=outlineControls(d,forms),draw=outlineWriter(segments,moving);
  return pose=>apply(pose)?draw():d;
}

export function mountOutlines(rig,get){
  if(!rig.outlines?.length)return;
  const groups=new Map();
  for(const form of rig.outlines){
    if(!groups.has(form.target))groups.set(form.target,[]);
    groups.get(form.target).push(form);
  }
  const draws=Array.from(groups,([id,forms])=>{
    const node=get(id);
    return {node,draw:bindOutline(node.getAttribute('d'),forms)};
  });
  return pose=>{
    for(const {node,draw} of draws){
      const d=draw(pose);
      if(node.getAttribute('d')!==d)node.setAttribute('d',d);
    }
  };
}
