import {mixProjection} from './bone-projection.mjs';
import {mixTint} from './slot-tint.mjs';
import {constraintRest,heldConstraint,limitConstraint} from './animated-constraints.mjs';
import {deformSkins,mixOffsets} from './deform-track.mjs';
import {sampleTrack,discreteValue} from './value-curve.mjs';
import {sampleFinal} from './final-pose.mjs';
import {activeLayers} from './motion-layers.mjs';
import {affineDefaults} from './skeleton-transform.mjs';

export const collections={projection:'bones',final:'bones',spring:'physics',path:'constraints',bounds:'attachments',constraint:'constraints',deform:'skins',bone:'bones',slot:'slots',tint:'slots',order:'orders'};
export const discreteActive=weight=>weight>=.5;
export const scale=c=>['scale','scaleX','scaleY'].includes(c);
export const rest=(b,c)=>c==='scale'?1:b[c]??affineDefaults[c];
const slope=x=>Math.tan(x*Math.PI/180),angle=x=>Math.atan(x)*180/Math.PI;
export const targetsFor=(rig,kind)=>kind==='deform'?deformSkins(rig):rig[collections[kind]]??[];
export const lookup=(m,r)=>targetsFor(m.rig,r.kind).find(o=>o.id===r.target);
const empty=()=>({bounds:Object.create(null),constraints:Object.create(null),deforms:Object.create(null),bones:Object.create(null),slots:Object.create(null),orders:Object.create(null)});

function keyRange(keys){
  let min=Infinity,max=-Infinity;
  for(const key of keys){min=Math.min(min,key[1]);max=Math.max(max,key[1]);}
  return {min,max};
}

// Numeric keys address authored bone locals. A scale layer mixes ratios, shear adds tangent coefficients.
// Discrete values begin at the first authored key; later layers win once their effective weight reaches half.
function accumulate(m,result,rows,t,weight=1,mode='override',mask) {
  for(const {track:r,reference,range} of rows){
    if(mask&&!mask.has(r.target))continue;
    if(t<r.keys[0][0]||weight<=0)continue;
    if(r.kind==='final'||r.kind==='spring'){
      const map=result[r.kind]??=Object.create(null);
      const value=r.kind==='final'?sampleFinal(r.keys,r.channel,t):sampleTrack(r.keys,t,'linear');
      (map[r.target]??=[]).push({channel:r.channel,value,mode,weight});
      continue;
    }
    if(r.kind==='projection'){
      const map=result.projection??=Object.create(null);
      mixProjection(map[r.target]??=Object.create(null),r.channel,sampleTrack(r.keys,t,'linear'),weight,mode);
      continue;
    }
    if(r.kind==='tint'){
      mixTint(result,lookup(m,r),r.channel,sampleTrack(r.keys,t,'linear'),weight,mode);
      continue;
    }
    if(r.kind==='path'){
      const c=result.constraints[r.target]??=Object.create(null);
      c.offsets=mixOffsets(c.offsets,r.keys,t,weight,mode);continue;
    }
    if(r.kind==='deform'||r.kind==='bounds'){
      const d=r.kind==='bounds'?result.bounds:result.deforms;
      d[r.target]=mixOffsets(d[r.target],r.keys,t,weight,mode);
      continue;
    }
    if(r.kind==='constraint'){
      const c=r.channel,out=result.constraints[r.target]??=Object.create(null);
      if(heldConstraint(c)){
        if(discreteActive(weight))out[c]=discreteValue(r.keys,t);
      }else{
        const ref=constraintRest(lookup(m,r),c),base=out[c]??ref,v=sampleTrack(r.keys,t,'linear');
        out[c]=limitConstraint(c,base+weight*(v-(mode==='add'?ref:base)));
      }
      continue;
    }
    if(r.kind!=='bone'){
      if(discreteActive(weight))result[collections[r.kind]][r.target]=discreteValue(r.keys,t);
      continue;
    }
    const c=r.channel,ref=reference??rest(lookup(m,r),c),out=result.bones[r.target]??=Object.create(null),a=out[c]??ref;
    let v=sampleTrack(r.keys,t,'linear');
    if(scale(c)||c==='shear'){
      const {min,max}=range??keyRange(r.keys);
      v=Math.max(min,Math.min(max,v));
    }
    if(mode==='override')out[c]=a+weight*(v-a);
    else if(scale(c))out[c]=a*(1+weight*(v/ref-1));
    else if(c==='shear')out[c]=angle(slope(a)+weight*(slope(v)-slope(ref)));
    else out[c]=a+weight*(v-ref);
  }
}
// Spine 4.2 compares the clock to float32 times. Preserve the authored decimal times for editing.
function samplingRows(owner,bones){
  return (owner.propertyTracks??[]).map(r=>{
    const track=r.timePrecision==='float32'?
      {...r,keys:r.keys.map(([t,...rest])=>[Math.fround(t),...rest])}:r;
    const bone=r.kind==='bone'&&bones?.get(r.target);
    if(!bone||!Object.isFrozen(r))return {track};
    const bounded=scale(r.channel)||r.channel==='shear';
    const range=bounded&&Object.isFrozen(r.keys)&&r.keys.every(Object.isFrozen)?keyRange(r.keys):undefined;
    return {track,reference:rest(bone,r.channel),range};
  });
}
export function propertySampler(model){
  // Only the SDK's immutable bones have stable rest values. Editor edits stay live.
  const a=model.animation,source=model.rig?.bones;
  const bones=source&&Object.isFrozen(model)&&Object.isFrozen(model.rig)&&Object.isFrozen(source)&&source.every(Object.isFrozen)?
    new Map(source.map(b=>[b.id,b])):null;
  const master=samplingRows(a,bones);
  const clips=new Map((a.clips??[]).filter(c=>c.propertyTracks?.length).map(c=>[c.id,samplingRows(c,bones)]));
  return (seconds,live)=>{
    const result=empty();
    const animated=Number.isFinite(seconds),t=animated?Math.max(0,Math.min(a.duration,seconds)):0;
    if(animated)accumulate(model,result,master,t);
    for(const p of animated?activeLayers(a,t,live):live??[]){
      const clip=clips.get(p.clip);
      if(clip)accumulate(model,result,clip,p.local,p.weight,p.mode,p.mask);
    }
    return result;
  };
}

export function propertiesAt(model,seconds){
  if(!Number.isFinite(seconds)||seconds<0||seconds>model.animation.duration)throw Error('请指定主轴范围内的秒数');
  return propertySampler(model)(seconds);
}

export function keyedBoneLocal(channel,base,keyed,bone){
  if(!keyed)return base;
  const value=keyed[channel],ref=rest(bone,channel);
  if(channel==='scaleX'||channel==='scaleY')return base*(value===undefined?1:value/ref)*(keyed.scale??1);
  if(value===undefined)return base;
  return channel==='shear'?angle(slope(base)+slope(value)-slope(ref)):base+value-ref;
}
