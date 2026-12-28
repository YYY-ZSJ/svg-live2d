import {restoreCurves} from './interop-spine-curves.mjs';
import {residuals} from './skin-influences.mjs';
import {direction,weightedCenter} from './interop-spine-mesh.mjs';
import {externalId,cubicSamples,forwardSteps} from './interop-spine-tracks.mjs';
import {topologyId} from './deform-track.mjs';
import {vertexWeights} from './skin-weights.mjs';
import {bonePoints} from './interop-spine-refinement.mjs';

function unpack(frame,length){
  const {vertices=[],offset=0}=frame;
  if(!Array.isArray(vertices)||!vertices.every(Number.isFinite)||!Number.isSafeInteger(offset)||offset<0||
      vertices.length+offset>length)throw Error('变形偏移或压缩长度超过影响骨布局');
  const raw=new Float64Array(length);
  raw.set(vertices,offset);return raw;
}

function decode(raw,{skin,rows,space}){
  let k=0;
  return rows.map((ids,i)=>{
    const vectors=ids.map(id=>direction(space(id).from,raw[k++],-raw[k++]));
    const delta=weightedCenter(ids,vectors,vertexWeights(skin,i));
    const extra=residuals(ids,vectors,delta);
    if(Object.keys(extra).length)delta.push(extra);
    return delta;
  });
}

function readTrack(frames,mesh,curves){
  if(!Array.isArray(frames)||!frames.length)throw Error('变形轨为空');
  const {skin,rows}=mesh,length=rows.reduce((n,list)=>n+list.length*2,0);
  const values=frames.map(f=>unpack(f,length)),keys=[],spans=[];
  for(const [i,f] of frames.entries()){
    const time=f.time??0,curve=f.curve;
    if(!Number.isFinite(time)||time<0||time<=(keys.at(-1)?.[0]??-1))throw Error('变形时间没有递增');
    keys.push([time,decode(values[i],mesh),curve==='stepped'?'step':'linear']);
    if(curve==null||curve==='stepped'||!frames[i+1])continue;
    const next={time:frames[i+1].time,value:1};
    for(const [t,u] of cubicSamples({time,curve,value:0},next,'value',0,1,0,spans)){
      const raw=values[i].map((x,j)=>x+(values[i+1][j]-x)*u);
      keys.push([t,decode(raw,mesh),'linear']);
    }
  }
  const id=externalId('SpineDeform',skin.id);
  if(spans.length)curves[id]=spans;
  return {id,kind:mesh.kind??'deform',target:skin.id,channel:'offsets',
    topology:topologyId(skin),timePrecision:'float32',keys};
}

export function readDeforms(label,attachments,meshes,losses,curves={}){
  const tracks=[];
  for(const [skinName,slots] of Object.entries(attachments??{})){
    for(const [slot,parts] of Object.entries(slots)){
      for(const [attachment,channels] of Object.entries(parts)){
        const path=[label,skinName,slot,attachment].join('/');
        for(const key of Object.keys(channels))if(key!=='deform')losses.push(path+' 未映射附件轨 '+key);
        if(!channels.deform)continue;
        const mesh=meshes.find(m=>m.skinName===skinName&&m.slot===slot&&m.attachment===attachment);
        if(!mesh){losses.push(path+' 缺少已导入的变形网格');continue;}
        if(mesh.link&&!mesh.link.ownDeform){losses.push(path+' 已继承主件动画，独立变形未启用');continue;}
        try{tracks.push(readTrack(channels.deform,mesh,curves));}
        catch(error){losses.push(path+' '+error.message);}
      }
    }
  }
  return tracks;
}

const changed=v=>Math.abs(v)>1e-10;
function writeFrame(mesh,[time,values,curve],next){
  const raw=[],out={time},point=bonePoints(mesh.refinements,values);
  for(const [i,ids] of mesh.rows.entries()){
    for(const id of ids){
      const [u,v]=direction(mesh.space(id).to,...point(mesh.order[i],id));
      raw.push(u,-v);
    }
  }
  const first=raw.findIndex(changed);
  if(first>=0){
    if(first>0)out.offset=first;
    out.vertices=raw.slice(first,raw.findLastIndex(changed)+1).map(v=>changed(v)?v:0);
  }
  if(next&&curve==='step')out.curve='stepped';
  else if(next&&curve!=null&&curve!=='linear'){
    const [a,b,c,d]=Array.isArray(curve)?curve:[1/3,0,2/3,1];
    const dt=next[0]-time;
    out.curve=[time+a*dt,b,time+c*dt,d];
  }
  return out;
}

// Compare the final per-bone stream, after projection, new influences,
// refinement and sparse packing. All vertices share one easing curve.
const transformRoundoff=32*Number.EPSILON;
const offsetAt=(key,i)=>key.vertices?.[i-(key.offset??0)]??0;
function deformValues(keys,samples,span){
  if(span[1]!==0||span[7]!==1)return;
  const a=keys[0],b=keys.at(-1);
  let start=Infinity,end=0;
  for(const key of keys)if(key.vertices){
    start=Math.min(start,key.offset??0);
    end=Math.max(end,(key.offset??0)+key.vertices.length);
  }
  for(let i=start;i<end;i++){
    const x=offsetAt(a,i),y=offsetAt(b,i),roundoff=transformRoundoff*Math.max(1,Math.abs(x),Math.abs(y));
    for(const [j,[,u]] of samples.entries()){
      const v=x+(y-x)*u,expected=changed(v)?v:0,actual=offsetAt(keys[j+1],i);
      if(Math.abs(expected-actual)>roundoff||Math.fround(actual)!==Math.fround(expected))return;
    }
  }
  return [a,b];
}

function curveKeys(keys,spans,report,label,mesh,precision){
  if(!Array.isArray(spans)||!spans.length)return keys;
  const result=precision==='float32'?restoreCurves(keys,spans,deformValues):{keys,count:0,firstEdit:spans[0]?.[0]};
  if(result.count)report.deformCurves=(report.deformCurves??0)+result.count;
  const fallback=spans.length-result.count;
  if(fallback){
    report.deformCurveEdits=(report.deformCurveEdits??0)+fallback;
    report.firstDeformEdit??=[label,mesh.skinName,mesh.slot,mesh.attachment].join(' / ')+
      (Number.isFinite(result.firstEdit)?' @ '+result.firstEdit+' s':'');
  }
  return result.keys;
}

export function writeDeforms(label,tracks,meshes,losses,curves,report={}){
  const out=Object.create(null);
  for(const row of tracks??[]){
    const mesh=meshes.get(row.target);
    if(!mesh||row.kind!==(mesh.kind??'deform')){
      losses.push(label+'/'+row.target+'/'+row.channel+' 的直接属性帧未映射到 Spine');continue;
    }
    const slots=out[mesh.skinName]??=Object.create(null),parts=slots[mesh.slot]??=Object.create(null);
    const keys=forwardSteps(row.keys);
    const frames=keys.map((key,i)=>writeFrame(mesh,key,keys[i+1]));
    // Detachment copies inherited keys to a new track. Use the recorded
    // parent only for its copied track, and still verify every output sample.
    const parent=mesh.detachedSource&&externalId('SpineDeform',mesh.detachedSource);
    const source=parent&&row.id?.startsWith(parent+'-'+mesh.skin.id)?parent:row.id;
    const spans=curves?.[source];
    parts[mesh.attachment]={deform:curveKeys(frames,spans,report,label,mesh,row.timePrecision)};
  }
  return out;
}
