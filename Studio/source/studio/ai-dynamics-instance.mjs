import {projectionRest} from './bone-projection.mjs';
import {clipPhase,layerPlacement} from './motion-layers.mjs';
import {checkHz} from './bake-grid.mjs';
import {clipKeyClock,refreshWindow} from './ai-dynamics-refresh.mjs';

function reject(message,hint='请用 instance 指定有效的原层 ID，from、to 为主轴上的起止秒数'){
  throw Object.assign(Error(message),{at:'dynamics.bake.instance',hint});
}

function sourceClock(layer,clip,[from,to]){
  // Inspect the boundary phases even when the layer is right-open at to.
  const active=t=>layerPlacement(layer,clip,t,layer.end)?.weight===1;
  if(layer.mode!=='override'||!active(from)||!active(to))
    reject(layer.id+' 在所选时段未满权覆盖','请启用该层，避开淡变，并确认权重为 1、模式为 override');
  const {rate,offset,start,loop}=layer,{duration}=clip;
  const phase=t=>offset+(t-start)*rate;
  const low=Math.min(phase(from),phase(to)),high=Math.max(phase(from),phase(to));
  const delta=(to-from)*rate;
  if(!(low<high)||!Number.isSafeInteger(Math.ceil(high/duration))||!Number.isSafeInteger(Math.floor(low/duration)))
    reject('所选时间在 '+layer.id+' 上无法分辨','请调整速率或缩短层的循环时长');
  const margin=8*Number.EPSILON*Math.max(1,duration);
  if(!loop&&(low< -margin||high>duration+margin))
    reject(layer.id+' 的选区进入了片段外的持帧','请结合 offset 和 rate 将选区缩到源片段内');
  const local=[clipPhase(layer,clip,from),clipPhase(layer,clip,to)];
  const wraps=loop?Math.abs(Math.round((delta+local[0]-local[1])/duration)):0;
  if(wraps>Math.ceil((to-from)*checkHz))
    reject(layer.id+' 在一个核验步内跨越多个周期','请降低循环速度后再返修');
  return {layer:layer.id,clip:clip.id,rate,loop,local,wraps,clock:'master',followsSource:false};
}

// Updating an existing patch never changes its footprint or any other
// reference. Only a separate, bone-only clip created for this layer qualifies.
function revision(model,spec,patch,bones){
  const {animation:a,rig}=model;
  const clip=a.clips.find(c=>c.id===spec.id);
  const layer=a.layers.find(l=>l.id===patch);
  if(!spec.refresh){
    if(clip||layer)reject('返修片段或层已存在 '+spec.id,'新建请改 id，更新原返修层请加 refresh:true');
    return {model,spec};
  }
  if(!clip?.baked||layer?.clip!==spec.id||!layer.enabled||layer.mode!=='override'||layer.weight!==1||
     layer.offset!==0||layer.rate!==1||layer.loop||layer.end-layer.start!==clip.duration||
     a.layers.some(l=>l!==layer&&l.clip===clip.id)||rig.sliders?.some(s=>s.clip===clip.id))
    reject(spec.id+' 不是可独立更新的原速返修层','请检查 id、instance、原返修层是否启用及复用情况');
  const rows=clip.propertyTracks??[],ids=new Set(bones);
  const final=rows.filter(r=>r.kind==='final').map(r=>r.target);
  if(clip.events?.length||clip.materials?.length||clip.performance||clip.mix||Object.keys(clip.tracks).length||
     rows.some(r=>r.timePrecision||!ids.has(r.target)||!['final','projection'].includes(r.kind))||
     final.length!==ids.size||new Set(final).size!==ids.size)
    reject(spec.id+' 已有额外内容或所选骨不同','请选择原返修的骨，保留其他内容时改用新片段');
  if(spec.from!==undefined&&spec.from!==layer.start||spec.to!==undefined&&spec.to!==layer.end)
    reject('更新不能改变原返修范围','省略 from、to 以沿用 '+layer.start+' 到 '+layer.end+' 秒');
  const n=Math.max(layer.fadeIn,layer.fadeOut)*(spec.fps??30);
  if(spec.bridgeFrames===undefined&&Math.abs(n-Math.round(n))>1e-7)
    reject('原衔接时长在当前帧率下不是整帧','请明确指定 bridgeFrames 或沿用原 fps');
  const animation={...a,layers:a.layers.filter(l=>l!==layer),clips:a.clips.filter(c=>c!==clip)};
  return {model:{...model,animation},spec:{from:layer.start,to:layer.end,bridgeFrames:Math.round(n),...spec}};
}

function patchCommands(id,patch,rows,span,take,frames){
  const [start,end]=span.range,duration=end-start;
  const fadeIn=span.from-start,fadeOut=end-span.to;
  let tracks=[...take.propertyTracks];
  // The original layer is still present. A released projection needs an
  // explicit neutral key if nothing below it supplies this axis.
  for(const r of rows)if(r.kind==='projection'&&!tracks.some(t=>t.kind===r.kind&&t.target===r.target&&t.channel===r.channel)){
    const {target,channel}=r;
    tracks.push({id:'projection-'+channel+'-'+target,kind:'projection',target,channel,keys:[[0,projectionRest[channel]]]});
  }
  if(fadeIn){
    const onLayer=clipKeyClock(frames,start);
    tracks=tracks.map(row=>({...row,keys:[[0,row.keys[0][1],'step'],...row.keys.map(onLayer)]}));
  }
  return [{op:'motion-clip',id,duration,baked:true,propertyTracks:tracks},
    {op:'motion-layer',id:patch,clip:id,start,end,fadeIn,fadeOut}];
}

export function instanceSource(input,request,bones){
  const layer=input.animation.layers?.find(l=>l.id===request.instance);
  if(!layer)reject('找不到原图层 '+request.instance);
  const clip=input.animation.clips.find(c=>c.id===layer.clip);
  if(!clip.baked||clip.id===request.id)reject('需要已有烘焙层和独立的返修片段名','instance 填原层 ID，id 填新的片段名称');
  const patch='fix.'+layer.id+'.'+request.id;
  const {model,spec}=revision(input,request,patch,bones);
  if(spec.refresh&&(spec.from<layer.start||spec.to>layer.end))
    reject('原层已不覆盖独立返修的主轴范围','返修层不会自动跟随。请移回原层或选用新片段与新范围');
  const {span,rows,trimmed,space,temporary}=refreshWindow(model,spec,bones,clip,layer);
  const {from,to,range,bridgeFrames,outside}=span;
  const instance=sourceClock(layer,clip,range);
  // Only the sampling copy redirects one placement. Published references,
  // draw order, audio and event provenance stay on their original layers.
  const a=model.animation,clips=[...a.clips,{...trimmed,id:temporary}];
  const layers=a.layers.map(l=>l===layer?{...l,clip:temporary}:l);
  const source={...model,animation:{...a,clips,layers}};
  return {source,layer:patch,space,from,to,outside,excludeEnd:to===range[1]&&to<a.duration,
    report:{range,bridgeFrames,tracks:rows.length,instance},
    edits:(take,frames)=>patchCommands(spec.id,patch,rows,span,take,frames)};
}
