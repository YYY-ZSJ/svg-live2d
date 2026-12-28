import {projectionRest} from './bone-projection.mjs';

const projectionChannels={scaleX:['scalex',1],scaleY:['scaley',1],shearX:['shearx',-1],shearY:['sheary',-1]};
const spineChannels={x:['translatex',1],y:['translatey',-1],angle:['rotate',-1]};
export function externalId(prefix,...names) {
  const encode=s=>[...s].map(c=>/[A-Za-z0-9_]/.test(c)?c:'-'+c.codePointAt(0).toString(16)+'-').join('');
  return [prefix,...names.map(encode)].join('.');
}
const spineCurveSegments=10;
function cubic(a,b,c,d,t) {
  const u=1-t;
  return u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d;
}
export function cubicSamples(a,b,field,offset,sign,rest=0,spans) {
  const controls=Array.isArray(a.curve)?a.curve.slice(offset,offset+4):[];
  if(controls.length!==4||!controls.every(Number.isFinite))throw Error('不识别的曲线');
  const [cx1,cy1,cx2,cy2]=controls,t1=a.time??0,t2=b.time??0,v1=a[field]??rest,v2=b[field]??rest;
  const keys=[];let last=t1;
  // Match the ten linear intervals sampled by the pinned Spine 4.2 reader.
  for(let i=1;i<spineCurveSegments;i++){
    const u=i/spineCurveSegments,t=cubic(t1,cx1,cx2,t2,u);
    if(t<=last||t>=t2)throw Error('贝塞尔采样时间不递增');
    keys.push([t,sign*cubic(v1,cy1,cy2,v2,u),'linear']);last=t;
  }
  spans?.push([t1,v1,cx1,cy1,cx2,cy2,t2,v2]);
  return keys;
}

export function readScalars(frames,field,offset,sign=1,rest=0,spans) {
  if(!Array.isArray(frames) || !frames.length)throw Error('空轨道');
  let previous=-1;
  const keys=[];
  frames.forEach((frame,i)=>{
    const time=frame.time??0,val=frame[field]??rest;
    if(!Number.isFinite(val) || !Number.isFinite(time) || time<=previous || time<0)throw Error('时间或数值无效');
    previous=time;
    keys.push([time,val*sign,frame.curve==='stepped'?'step':'linear']);
    if(frames[i+1] && frame.curve!=null && frame.curve!=='stepped')keys.push(...cubicSamples(frame,frames[i+1],field,offset,sign,rest,spans));
  });
  return keys;
}
function channelList(type){
  if(type==='translate')return [['x','x',0],['y','y',4]];
  if(type==='scale'||type==='shear')return [[type+'X','x',0],[type+'Y','y',4]];
  return Object.entries({...spineChannels,...projectionChannels}).filter(([,v])=>v[0]===type).map(([ch])=>[ch,'value',0]);
}
export function readBoneTracks(name,animation,byBone,limits,losses,properties,solveScale=false,curves) {
  const tracks={};
  for(const [bone,timelines] of Object.entries(animation.bones??{})) {
    if(!byBone.has(bone)){losses.push(name+'/'+bone+' 未导入此骨骼的轨道');continue;}
    for(const [type,frames] of Object.entries(timelines)) {
      const channels=channelList(type);
      if(!channels.length){losses.push(name+'/'+bone+'/'+type+' 轨道暂不映射');continue;}
      for(const [ch,field,offset] of channels) {
        const p=externalId('Spine',bone,ch);
        try {
          if(Object.hasOwn(tracks,p))throw Error('重复控制同一轴');
          const [axis,sign]=projectionChannels[ch]??spineChannels[ch];
          const packet=curves&&{bone,axis,spans:[]};
          const keys=readScalars(frames,field,offset,sign,projectionRest[ch]??0,packet?.spans);
          if(projectionChannels[ch]){
            if(properties.some(r=>r.id===p))throw Error('重复控制同一投影轴');
            const row={id:p,kind:'projection',target:bone,channel:ch,timePrecision:'float32',keys};
            // Non-collapsing scales must drive the constraint solver. A true flip stays visual.
            if(solveScale&&ch.startsWith('scale')){
              if(keys.every(([,v])=>v>0)){
                row.kind='bone';
                const setup=byBone.get(bone)[ch]??1;
                if(packet&&setup!==1)packet.setup=setup;
                row.keys=keys.map(([t,v,ease])=>[t,v*setup,ease]);
              }else losses.push(name+'/'+bone+'/'+ch+' 含翻面或零尺度，保留为约束后的投影');
            }
            properties.push(row);
          }else{
            if(keys[0][0]>0){
              if(packet)packet.late=keys[0][0];
              keys.unshift([0,0,'step']);
            }
            tracks[p]=keys;
            const bounds=limits.get(p)??{min:0,max:0,label:bone+' '+ch};
            for(const [,v] of keys){bounds.min=Math.min(bounds.min,v);bounds.max=Math.max(bounds.max,v);}
            limits.set(p,bounds);
            const b=byBone.get(bone);b.drivers??={};b.drivers[ch]=[{parameter:p,gain:1,rest:0}];
          }
          if(packet?.spans.length||packet?.late)curves.push(packet);
        }catch(e){losses.push(name+'/'+bone+'/'+type+' '+e.message);}
      }
    }
  }
  return tracks;
}

// Spine compares non-negative key times as float32. Insert the jump one tick
// after the anchor, so evaluating exactly on the anchor keeps its own value.
export function neighbor32(t,delta){
  const f=new Float32Array([t===0?0:t]);
  new Uint32Array(f.buffer)[0]+=delta;
  return f[0];
}
export function forwardSteps(keys){
  if(!keys.some(k=>k[2]==='inverseStep'))return keys;
  return keys.flatMap(([t,v,curve],i)=>{
    if(curve!=='inverseStep')return [keys[i]];
    const next=keys[i+1],at=neighbor32(t,1);
    const out=[[t,v,'step']];
    if(next&&at<Math.fround(next[0]))out.push([at,next[1],'step']);
    return out;
  });
}

export function spineKeys(keys,gain,rest,defaultCurve='smooth') {
  keys=forwardSteps(keys);
  const val=v=>(v-rest)*gain;
  return keys.map(([time,v,curve=defaultCurve],i)=>{
    const out={time,value:val(v)},next=keys[i+1];
    if(!next || curve==='linear')return out;
    if(curve==='step'){out.curve='stepped';return out;}
    const [x1,y1,x2,y2]=Array.isArray(curve)?curve:[1/3,0,2/3,1];
    const dt=next[0]-time,dv=val(next[1])-out.value;
    out.curve=[time+dt*x1,out.value+dv*y1,time+dt*x2,out.value+dv*y2];
    return out;
  });
}
export function writeBoneTracks(rig,tracks,preset,losses,consumed) {
  const bones=Object.create(null);
  for(const b of rig.bones??[]) {
    const timelines={};
    for(const [ch,[name,sign]] of Object.entries(spineChannels)){
      const ds=b.drivers?.[ch]??[];
      if(!ds.length)continue;
      if(ds.length!==1){losses.push(b.id+'/'+ch+' 多参数合成轨道需先烘焙');continue;}
      const [d]=ds,p=rig.parameters[d.parameter];
      const rest=d.rest??p.default??0,keys=tracks[d.parameter];
      if(keys) {timelines[name]=spineKeys(keys,d.gain*sign,rest);consumed.add(d.parameter);}
      else if(preset[d.parameter]!==undefined && preset[d.parameter]!==rest) {
        timelines[name]=[{time:0,value:(preset[d.parameter]-rest)*d.gain*sign}];
      }
    }
    if(Object.keys(timelines).length)bones[b.id]=timelines;
  }
  return bones;
}

function directChannels(row,bone){
  const c=row.channel;
  if(row.kind==='projection')return [[...projectionChannels[c],0]];
  if(spineChannels[c])return [[...spineChannels[c],bone[c]]];
  if(c==='scale')return [['scalex',1,0],['scaley',1,0]];
  if(c==='scaleX'||c==='scaleY')return [[projectionChannels[c][0],1/(bone[c]??1),0]];
  return [];
}

export function writeDirectBones(rig,timelines,rows,losses){
  for(const r of rows){
    const b=rig.bones.find(b=>b.id===r.target);
    const fields=directChannels(r,b),target=timelines[r.target]??{};
    const name=r.target+'/'+r.channel;
    if(!fields.length){
      losses.push(name+' 需先烘焙该骨骼的非线性变换');continue;
    }
    if(fields.some(([field])=>target[field])){
      losses.push(name+' 含多组驱动，需先烘焙重叠通道');continue;
    }
    for(const [field,gain,rest] of fields)target[field]=spineKeys(r.keys,gain,rest,'linear');
    timelines[r.target]=target;
  }
}
