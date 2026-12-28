import {reduceFrames} from './key-reduction.mjs';
import {contactOffset} from './contact-pin.mjs';
import {contactError} from './ai-contact-spec.mjs';

export function drawingSamples(model,options,ticks,read,original){
  if(!options.drawing)return;
  if(!read)throw contactError('drawing','绘片取点需要渲染，请在本机 CLI 运行 ai 工程 contact 或 do');
  const samples=read(model,options,ticks);
  for(const t of ticks){
    if(t<options.from||t>options.to)continue;
    const point=samples.get(t)?.b,prior=original?.get(t)?.b;
    if(!point)throw contactError('drawing','缺少 '+t+' 秒的绘片目标');
    // A correction that also moved its own target is not an independent pin.
    if(prior&&Math.hypot(point[0]-prior[0],point[1]-prior[1])>1e-6)
      throw contactError('move','移动骨同时带动了目标绘片，首次发现于 '+t+' 秒','请选择不影响目标绘片的移动骨');
  }
  return samples;
}

// Keep the two world channels on one set of times. The bound is Euclidean in
// the requested axes. Validate again after native constraints and key clocks.
export function drawingTracks(model,id,frames,{axis,maxError}){
  const kept=reduceFrames(frames,maxError,(i,j,k)=>{
    const a=frames[i],b=frames[j],p=frames[k];
    const u=(p.time-a.time)/(b.time-a.time);
    const line=a.anchor.map((v,n)=>v+(b.anchor[n]-v)*u);
    return Math.hypot(...contactOffset(p.anchor,line,axis));
  },frames);
  const tracks=[],taken=new Set(model.animation.propertyTracks?.map(row=>row.id));
  for(const [n,name] of ['x','y'].entries()){
    if(!axis.includes(name)||kept.every(f=>f.anchor[n]===kept[0].anchor[n]))continue;
    const channel=n?'targetY':'targetX',base=id+'.'+channel;
    let key=base;
    for(let i=2;taken.has(key);i++)key=base+'-'+i;
    const keys=kept.map(f=>[f.time,f.anchor[n],'linear']);
    tracks.push({op:'property-set',id:key,value:{kind:'constraint',target:id,channel,keys}});
  }
  return tracks;
}