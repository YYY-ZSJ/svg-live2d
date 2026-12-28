import {boundaries,neighbor64 as neighbor} from './bake-grid.mjs';
import {checkCaptureRange} from './capture-timeline.mjs';
import {outfitActivation} from './outfit-activation.mjs';
import {projectionRest} from './bone-projection.mjs';
import {sampleFinal} from './final-pose.mjs';
import {sampleTrack,trackSegment} from './value-curve.mjs';

function invalid(message,hint='请另建烘焙片段，或先将目标层改为单次、满权、无淡变的原速覆盖层'){
  throw Object.assign(Error(message),{at:'dynamics.bake.refresh',hint});
}

function placed(model,clip){
  const layers=model.animation.layers?.filter(l=>l.clip===clip.id)??[];
  const slider=model.rig.sliders?.find(s=>s.clip===clip.id);
  if(slider||layers.length!==1)invalid(clip.id+' 需要唯一挂层，当前 '+layers.length+' 层'+(slider?'，滑块 '+slider.id+' 也在引用':''));
  const [layer]=layers;
  if(!layer.enabled||layer.mode!=='override'||layer.weight!==1||layer.fadeIn||layer.fadeOut||
      layer.loop||layer.rate!==1||layer.offset!==0||layer.end-layer.start!==clip.duration)
    invalid(layer.id+' 需要原时长的单次满权覆盖层');
  return layer;
}

export function otherWriter(model,layer,takes,from,to){
  const {animation:a,rig}=model;
  function check(owner,id){
    const hit=owner.propertyTracks?.find(r=>r.kind==='final'&&takes.has(r.target)&&(owner!==a||r.keys[0][0]<=to));
    if(hit)invalid(hit.target+' 另有最终姿态写入 '+id+' / '+hit.id,'请先关闭重叠的最终姿态层，或缩小选骨与范围');
  }
  check(a,'主轴');
  for(const l of a.layers??[]){
    const overlaps=l.end>from&&(l.start<to||l.start===to&&to<layer.end);
    if(l!==layer&&l.enabled&&l.weight>0&&overlaps)check(a.clips.find(c=>c.id===l.clip),l.id);
  }
  for(const s of rig.sliders??[])if(s.mix!==0)check(a.clips.find(c=>c.id===s.clip),s.id);
}

function anchor(row,t,after){
  const {keys,kind,channel}=row;
  const [i,j]=trackSegment(keys,t,'linear');
  const curve=keys[i][2]??'linear';
  if(i!==j&&keys[i][0]!==t&&!['linear','step','inverseStep'].includes(curve))
    invalid(row.id+' 的曲线不能在片段 '+t+' 秒切分','请扩大范围避开该缓动段，或重烘整段所选骨');
  const value=kind==='final'?sampleFinal(keys,channel,t):sampleTrack(keys,t,'linear');
  return [t,value,after?curve:'linear'];
}

function spliceKeys(row,keys,{left,right,bridge}){
  const head=left===null?[]:row.keys.filter(k=>k[0]<left);
  const tail=right===null?[]:row.keys.filter(k=>k[0]>right);
  if(left!==null){
    const before=anchor(row,left,false);
    if(!bridge)before[2]='step';
    head.push(before);
  }
  if(right!==null){
    keys.at(-1)[2]=bridge?'linear':'step';
    tail.unshift(anchor(row,right,true));
  }
  return head.concat(keys,tail);
}

// Adjacent master doubles can coincide after subtracting the clip origin.
// Reject before reducing the take or building an ambiguous time lookup.
export function checkClipClock(frames,start){
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1].time,b=frames[i].time;
    if(a-start===b-start)throw Object.assign(Error('主轴 '+a+' 和 '+b+' 秒映到同一片段时刻 '+(a-start)),{
      at:'dynamics.bake',hint:'请调整 from 使片段从切换附近开始，或分段新建片段后再挂层'
    });
  }
}

// Adding (from - start) to a reduced key can shift a step by one ULP.
// Use its original master timestamp for either kind of correction.
export function clipKeyClock(frames,start){
  if(start!==frames[0].time)checkClipClock(frames,start);
  const times=new Map(frames.map(f=>[f.time-frames[0].time,f.time-start]));
  return ([t,value,curve])=>[times.get(t),value,curve??'linear'];
}

function changes(rows,clip,layer,span,take,frames){
  const onLayer=clipKeyClock(frames,layer.start);
  return rows.map(row=>{
    const part=take.propertyTracks.find(t=>t.target===row.target&&t.kind===row.kind&&t.channel===row.channel);
    const rest=projectionRest[row.channel];
    const keys=part?.keys??[[0,rest],[take.duration,rest]];
    const local=keys.map(onLayer);
    return {op:'property-set',clip:clip.id,id:row.id,value:{keys:spliceKeys(row,local,span)}};
  });
}

export function windowOf(model,spec,layer){
  const {start,end}=layer;
  const {from=start,to=end,fps=30,bridgeFrames=0}=spec;
  checkCaptureRange(model,from,to,fps);
  if(from<start||to>end||spec.layer===false)
    invalid('刷新范围须在已挂层 '+layer.id+' 的 '+start+' 到 '+end+' 秒内','省略 from、to、layer 可沿用原层');
  if(!Number.isSafeInteger(bridgeFrames)||bridgeFrames<0)invalid('bridgeFrames 需要非负整数','填选区内两端各预留的帧数，0 为硬切');
  const bridge=bridgeFrames/fps;
  const a=from>start?from+bridge:from,b=to<end?to-bridge:to;
  if(!(a<b))invalid('衔接帧占满了重烘区间','请减少 bridgeFrames 或扩大 from、to');
  const left=from===start?null:bridge?from-start:neighbor(from-start,-1);
  const right=to===end?null:bridge?to-start:neighbor(to-start,1);
  const outside=[];
  if(spec.instance){
    if(from>0)outside.push(Math.max(0,from-1/fps),neighbor(from,-1));
    if(to<model.animation.duration)outside.push(to,Math.min(model.animation.duration,to+1/fps));
  }else{
    if(left!==null)outside.push(start,neighbor(from,-1));
    if(right!==null)outside.push(neighbor(to,1),end);
  }
  return {from:a,to:b,range:[from,to],bridgeFrames,bridge,left,right,outside};
}

export function refreshWindow(model,spec,bones,clip,layer){
  const span=windowOf(model,spec,layer),[from,to]=span.range;
  const takes=new Set(bones),active=outfitActivation(model.rig).bones;
  const excluded=spec.instance&&to<model.animation.duration;
  otherWriter(model,layer,takes,from,excluded?neighbor(to,-1):to);
  const selected=r=>takes.has(r.target)&&(r.kind==='final'||r.kind==='projection');
  const rows=clip.propertyTracks?.filter(selected)??[],final=rows.filter(r=>r.kind==='final');
  const space=spec.space??final[0]?.channel;
  for(const id of bones){
    if(!active.has(id))invalid(id+' 在当前套装中未启用','先检查套装及骨骼开关');
    const targets=final.filter(t=>t.target===id);
    if(targets.length!==1||targets[0].channel!==space)invalid(id+' 需要唯一的 '+(space??'原空间')+' 最终姿态轨','检查 bones、片段 id 和 space，分空间重烘');
  }
  const special=rows.find(r=>r.timePrecision||r.keys[0][0]!==0);
  if(special)invalid(special.id+' 需要从零开始的原生双精度轨');
  const trimmed={...clip,propertyTracks:clip.propertyTracks.filter(r=>!selected(r))};
  return {span,trimmed,rows,space,temporary:temporaryId(model,spec.id)};
}

export function temporaryId(model,id){
  let name=id+'.refresh';
  while(model.animation.clips.some(c=>c.id===name))name+='-';
  return name;
}

// The edited slider can move a very short accent away from its old
// master time. Check the replaced keys without copying them into the take.
export function previousPoseTimes(model,layerId,{from,to,bones}){
  const {animation:a,rig}=model,layer=a.layers.find(l=>l.id===layerId);
  const clip=a.clips.find(c=>c.id===layer.clip),selected=new Set(bones);
  const propertyTracks=clip.propertyTracks.filter(t=>selected.has(t.target)&&['final','projection'].includes(t.kind));
  const old={...clip,tracks:{},mix:undefined,propertyTracks};
  const times=new Set();
  boundaries({rig,animation:{tracks:{},layers:[layer],clips:[old]}},from,to,(time,cut)=>{
    times.add(time);
    if(cut&&time>from)times.add(neighbor(time,-1));
    if(cut&&time<to)times.add(neighbor(time,1));
  });
  return [...times].filter(t=>t>from&&t<to).sort((a,b)=>a-b);
}

export function refreshSource(model,spec,bones){
  const {id}=spec;
  const clip=model.animation.clips?.find(c=>c.id===id);
  if(!clip?.baked)invalid('找不到已有烘焙片段 '+id,'刷新时 id 填原烘焙片段 ID，首次烘焙请省略 refresh');
  const layer=placed(model,clip);
  const {span,trimmed,rows,space,temporary}=refreshWindow(model,spec,bones,clip,layer);
  const clips=model.animation.clips.map(c=>c===clip?trimmed:c);
  const source={...model,animation:{...model.animation,clips}};
  const {from,to,range,bridgeFrames,outside}=span;
  return {source,layer:layer.id,temporary,space,from,to,outside,
    report:{range,bridgeFrames,tracks:rows.length},
    edits:(take,frames)=>changes(rows,clip,layer,span,take,frames)};
}
