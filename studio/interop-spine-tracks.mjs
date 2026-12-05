export const spineChannels={x:['translatex',1],y:['translatey',-1],angle:['rotate',-1]};
export function externalId(prefix,...names) {
  const encode=s=>[...s].map(c=>/[A-Za-z0-9_]/.test(c)?c:'-'+c.codePointAt(0).toString(16)+'-').join('');
  return [prefix,...names.map(encode)].join('.');
}
const spineCurveSegments=10;
function cubic(a,b,c,d,t) {
  const u=1-t;
  return u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d;
}
function cubicSamples(a,b,field,offset,sign) {
  const controls=Array.isArray(a.curve)?a.curve.slice(offset,offset+4):[];
  if(controls.length!==4||!controls.every(Number.isFinite))throw Error('不识别的曲线');
  const [cx1,cy1,cx2,cy2]=controls,t1=a.time??0,t2=b.time??0,v1=a[field]??0,v2=b[field]??0;
  const keys=[];let last=t1;
  // Match the ten linear intervals sampled by the pinned Spine 4.2 reader.
  for(let i=1;i<spineCurveSegments;i++){
    const u=i/spineCurveSegments,t=cubic(t1,cx1,cx2,t2,u);
    if(t<=last||t>=t2)throw Error('贝塞尔采样时间不递增');
    keys.push([t,sign*cubic(v1,cy1,cy2,v2,u),'linear']);last=t;
  }
  return keys;
}

function readChannel(frames,channel,field,offset) {
  if(!Array.isArray(frames) || !frames.length)throw Error('空轨道');
  let previous=-1;
  const keys=[],sign=spineChannels[channel][1];
  frames.forEach((frame,i)=>{
    const time=frame.time??0,val=frame[field]??0;
    if(!Number.isFinite(val) || !Number.isFinite(time) || time<=previous || time<0)throw Error('时间或数值无效');
    previous=time;
    keys.push([time,val*sign,frame.curve==='stepped'?'step':'linear']);
    if(frames[i+1] && frame.curve!=null && frame.curve!=='stepped')keys.push(...cubicSamples(frame,frames[i+1],field,offset,sign));
  });
  if(keys[0][0]>0)keys.unshift([0,0,'step']);
  return keys;
}
export function readBoneTracks(name,animation,byBone,limits,losses) {
  const tracks={};
  for(const [bone,timelines] of Object.entries(animation.bones??{})) {
    if(!byBone.has(bone)){losses.push(name+'/'+bone+' 未导入此骨骼的轨道');continue;}
    for(const [type,frames] of Object.entries(timelines)) {
      const channels=type==='translate'?[['x','x',0],['y','y',4]]:Object.entries(spineChannels).filter(([,v])=>v[0]===type).map(([ch])=>[ch,'value',0]);
      if(!channels.length){losses.push(name+'/'+bone+'/'+type+' 轨道暂不映射');continue;}
      for(const [ch,field,offset] of channels) {
        const p=externalId('Spine',bone,ch);
        try {
          if(Object.hasOwn(tracks,p))throw Error('重复控制同一轴');
          const keys=readChannel(frames,ch,field,offset);
          tracks[p]=keys;
          const bounds=limits.get(p)??{min:0,max:0,label:bone+' '+ch};
          for(const [,v] of keys){bounds.min=Math.min(bounds.min,v);bounds.max=Math.max(bounds.max,v);}
          limits.set(p,bounds);
          const b=byBone.get(bone);b.drivers??={};b.drivers[ch]=[{parameter:p,gain:1,rest:0}];
        }catch(e){losses.push(name+'/'+bone+'/'+type+' '+e.message);}
      }
    }
  }
  return tracks;
}

function spineKeys(keys,gain,rest) {
  const val=v=>(v-rest)*gain;
  return keys.map(([time,v,curve],i)=>{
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
  const bones={};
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
