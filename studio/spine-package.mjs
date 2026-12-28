export function describeAtlas({pages,pma}){
  return pages.map(p=>[p.name,'size: '+p.width+','+p.height,'filter: Linear,Linear','pma: '+pma,
    ...p.regions.flatMap(r=>[r.name,'bounds: '+[r.x,r.y,r.width,r.height].join(',')])].join('\n')+'\n').join('\n');
}

// Unpacked export keeps the original per-region PNGs.
function atlasText(regions,mode){
  const filter=mode==='rig'?'Linear':'Nearest';
  return regions.map(({name,width,height})=>
    `images/${name}.png\nsize: ${width},${height}\nfilter: ${filter},${filter}\npma: false\n${name}\nbounds: 0,0,${width},${height}\n`
  ).join('\n');
}

// Spine 4.2 stores timeline times in float32. Never defer the change past its requested boundary.
export function keyTime(seconds){
  const time=new Float32Array([seconds]);
  if(time[0]>seconds)new Uint32Array(time.buffer)[0]--;
  return time[0];
}

export function spineHeader({width,height,fps}){
  return {spine:'4.2.22',images:'images/',fps,x:-width/2,y:-height/2,width,height};
}

export function packageFiles(data,regions,manifest){
  const {frames}=manifest;
  const last=frames.at(-1),duration=last.time+last.duration;
  let previous=-1,end=0;
  for(const f of frames){
    const t=keyTime(f.time);
    if(!Number.isFinite(t)||t<=previous||!Number.isFinite(f.duration)||f.duration<=0||Math.abs(f.time-end)>1e-9)
      throw Error('动画帧时间不连续或超出 Spine 单精度范围');
    end=f.time+f.duration;
    previous=t;
  }
  if(frames[0].time!==0||!Number.isFinite(duration)||Math.fround(duration)<=previous)throw Error('Spine 动画结束时刻无效');
  return {'skeleton.json':JSON.stringify(data),'skeleton.atlas':manifest.atlas?describeAtlas(manifest.atlas):atlasText(regions,manifest.mode),
    'manifest.json':JSON.stringify({...manifest,duration,audio:false},null,2)};
}

export function frameFiles(spec){
  const {width,height,fps,frames}=spec;
  if(!frames?.length||![width,height].every(n=>Number.isSafeInteger(n)&&n>0)||!(fps>0&&Number.isFinite(fps)))throw Error('需要有效画幅、帧率和动画帧');
  const attachments=Object.create(null),regions=[],keys=[];
  for(const {name,time} of frames){
    if(!/^frame-\d+$/.test(name)||Object.hasOwn(attachments,name))throw Error('逐帧附件名称无效或重复');
    attachments[name]={type:'region',width,height};
    regions.push({name,width,height});
    keys.push({time:keyTime(time),name});
  }
  // The final hold key gives even a one-frame animation its complete duration.
  const last=frames.at(-1);
  keys.push({time:last.time+last.duration,name:last.name});
  const data={skeleton:spineHeader(spec),bones:[{name:'root'}],
    slots:[{name:'frames',bone:'root',attachment:frames[0].name}],
    skins:[{name:'default',attachments:{frames:attachments}}],
    animations:{animation:{slots:{frames:{attachment:keys}}}}};
  return packageFiles(data,regions,{...spec,mode:'frames'});
}

export async function addSpineFiles(zip,files){
  for(const [name,text] of Object.entries(files))await zip.add(name,new Blob([text]));
}

if(typeof process!=='undefined'&&/[\\/]spine-package\.mjs$/.test(process.argv?.[1])){
  let input='';
  process.stdin.setEncoding('utf8');
  for await(const chunk of process.stdin)input+=chunk;
  process.stdout.write(JSON.stringify(frameFiles(JSON.parse(input))));
}
