import {fields} from './ai-cues.mjs';
import {evaluateFrames} from './capture-timeline.mjs';

const maxTimes=24,maxChannels=16;
const components=['params','bones','x','y','angle','sliders'];
const groupFields=['times','diff',...components];
const shared=['digits','space','fps'];

function sampleGroup(model,request,where,fps){
  const {times,diff=false}=fields(request,groupFields,where);
  if(!Array.isArray(times)||!times.length||times.length>maxTimes||
    times.some(t=>!Number.isFinite(t)||t<0||(fps?(!Number.isSafeInteger(t)||t/fps>model.animation.duration):t>model.animation.duration)))
    throw Error('times 需要 1 到 24 个主轴内的'+(fps?'整数帧号':'秒数'));
  if(typeof diff!=='boolean'||diff&&times.length!==2)throw Error('diff 只比较两个时刻，请给布尔值');
  const cols=[];
  for(const type of components){
    const ids=request[type]===undefined?[]:request[type];
    if(!Array.isArray(ids))throw Error(type+' 需要 ID 数组');
    if(ids.length+cols.length>maxChannels)throw Error('请指定 1 到 16 条通道');
    for(const id of ids){
      if(typeof id!=='string'||!id)throw Error(type+' 的 ID 需要字符串');
      if(type==='params'){
        if(!Object.hasOwn(model.rig.parameters,id))throw Error('参数不存在 '+id);
      }else if(type==='sliders'){
        if(!model.rig.sliders?.some(s=>s.id===id))throw Error('滑块不存在 '+id);
      }else if(!model.rig.bones?.some(b=>b.id===id))throw Error('骨骼不存在 '+id);
      cols.push({type,id});
    }
  }
  if(!cols.length)throw Error('请指定 1 到 16 条通道');
  return {times,cols,diff};
}

function label({id,type},space){
  if(type==='params')return id;
  if(type==='sliders')return 'slider.'+id;
  return space+'.'+id+(type==='bones'?'':'.'+type);
}
const sliderFields=['value','local','fraction','weight'];
function read(frame,{id,type},space,output){
  if(type==='params')return output(frame.pose[id]);
  if(type==='sliders')return sliderFields.map(k=>output(frame.sliders[id][k]));
  const m=(space==='solved'?frame.skeleton.solvedWorld:frame.skeleton.world).get(id);
  if(type==='x'||type==='y')return output(m[type==='x'?4:5]);
  if(type==='angle')return m[0]===0&&m[1]===0?null:output(Math.atan2(m[1],m[0])*180/Math.PI);
  return m.map(output);
}

function table({times,cols,diff},lookup,{fps,space='world',digits}){
  const output=digits===undefined?v=>v:v=>+v.toFixed(digits);
  const values=times.map(t=>cols.map(c=>read(lookup.get(t),c,space,output)));
  const select=cols.map((c,i)=>i).filter(i=>!diff||JSON.stringify(values[0][i])!==JSON.stringify(values[1][i]));
  const columns=[fps?'frame':'seconds',...select.map(i=>label(cols[i],space))];
  const rows=times.map((t,j)=>[t,...select.map(i=>values[j][i])]);
  const result={columns,rows,...diff&&{compared:cols.length}};
  const sliders=select.map(i=>cols[i]).filter(c=>c.type==='sliders');
  if(sliders.length){
    result.sliderFields=[...sliderFields];
    result.sliderClips=Object.fromEntries(sliders.map(({id})=>[id,lookup.get(times[0]).sliders[id].clip]));
  }
  return result;
}

// Share one solver and evaluate duplicate times only once, even across groups.
export function sampleItems(model,request){
  const grouped=request?.groups!==undefined;
  const {space='world',digits,fps,groups,...single}=fields(request,[...shared,...grouped?['groups']:groupFields],'sample');
  if(digits!==undefined&&(!Number.isInteger(digits)||digits<0||digits>12))throw Error('digits 需要 0 至 12 的整数');
  if(fps!==undefined&&(!Number.isFinite(fps)||fps<=0||fps>240))throw Error('fps 需要不超过 240 的正帧率');
  if(!['world','solved'].includes(space))throw Error('space 需要 world 或 solved');
  if(grouped&&(!Array.isArray(groups)||!groups.length||groups.length>maxTimes))throw Error('groups 需要 1 到 24 个采样组');
  const specs=(grouped?groups:[single]).map((row,i)=>{
    const where=grouped?'sample.groups['+i+']':'sample';
    try{return sampleGroup(model,row,where,fps);}
    catch(error){error.at=where;throw error;}
  });
  const times=specs.flatMap(g=>g.times),cols=specs.flatMap(g=>g.cols);
  if(times.length>maxTimes)throw Error('各组合计最多 24 个时刻');
  if(new Set(cols.map(c=>c.type+'.'+c.id)).size>maxChannels)throw Error('各组合计最多 16 条不同通道');
  const frames=[...new Set(times)].map(t=>({time:fps?t/fps:t,t}));
  const bones=cols.filter(c=>c.type!=='params'&&c.type!=='sliders').map(c=>c.id);
  const sliders=[...new Set(cols.filter(c=>c.type==='sliders').map(c=>c.id))];
  const lookup=new Map();
  for(const frame of evaluateFrames(model,frames,{bones,sliders}))lookup.set(frame.t,frame);
  const results=specs.map(spec=>table(spec,lookup,{fps,space,digits}));
  return {revision:model.revision,...fps&&{fps},...grouped?{groups:results}:results[0]};
}
