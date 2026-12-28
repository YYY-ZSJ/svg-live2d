import {componentFrames} from './interop-spine-components.mjs';
import {neutralTint} from './slot-tint.mjs';
import {sampleTrack} from './value-curve.mjs';
import {externalId,readScalars,spineKeys,forwardSteps} from './interop-spine-tracks.mjs';

const rgb=['lightR','lightG','lightB'],rgba=[...rgb,'alpha'],dark=['darkR','darkG','darkB'];
const channels={alpha:['alpha'],rgb,rgba,rgb2:[...rgb,...dark],rgba2:[...rgba,...dark]};
const clamp=x=>Math.max(0,Math.min(1,x));
export const spineColor=values=>values.map(v=>Math.round(clamp(v)*255).toString(16).padStart(2,'0')).join('');
const encode=(color,names)=>spineColor(names.map(c=>color[c]));
function decode(hex,keys){
  if(typeof hex!=='string'||hex.length!==keys.length*2||!/^[0-9a-f]+$/i.test(hex))throw Error('需要 '+keys.length*2+' 位十六进制颜色');
  return Object.fromEntries(keys.map((c,i)=>[c,parseInt(hex.slice(2*i,2*i+2),16)/255]));
}

export function readSlotTint(source,record,losses){
  if(source.color==null&&source.dark==null)return;
  try{
    record.tint={...source.color&&decode(source.color,rgba),...source.dark&&decode(source.dark,dark)};
  }catch(e){losses.push(source.name+' 初始颜色未映射，'+e.message);}
}
export function writeSlotTint(slot,out){
  const value={...neutralTint,...slot.tint};
  if(rgba.some(c=>slot.tint?.[c]!=null))out.color=encode(value,rgba);
  if(dark.some(c=>slot.tint?.[c]!=null))out.dark=encode(value,dark);
}

function components(f,type){
  if(type==='alpha')return {...f,alpha:f.value??0};
  const light=type.startsWith('rgba')?rgba:rgb;
  if(type.endsWith('2'))return {...f,...decode(f.light,light),...decode(f.dark,dark)};
  return {...f,...decode(f.color,light)};
}

export function readSlotTints(label,target,type,frames,rows,losses){
  try{
    if(!Object.hasOwn(channels,type))throw Error('槽位轨道未映射');
    const values=frames.map(f=>components(f,type));
    const extra=channels[type].map((channel,i)=>{
      if(rows.some(r=>r.kind==='tint'&&r.target===target&&r.channel===channel))throw Error('明暗色通道重复 '+channel);
      const keys=readScalars(values,channel,4*i);
      if(keys.some(k=>Math.abs(k[1]-clamp(k[1]))>1e-8))losses.push(label+'/'+target+'/'+channel+' 色值越界，已限制在 0 到 1');
      for(const k of keys)k[1]=clamp(k[1]);
      return {id:externalId('SpineTint',target,channel),kind:'tint',target,channel,timePrecision:'float32',keys};
    });
    rows.push(...extra);
  }catch(e){losses.push(label+'/'+target+'/'+type+' '+e.message);}
}

function colorKeys(slot,tracks,two){
  const value={...neutralTint,...slot.tint};
  function frame(time){
    const tint={...value};
    for(const {channel,keys} of tracks)if(time>=keys[0][0])tint[channel]=sampleTrack(keys,time,'linear');
    const color=encode(tint,rgb);
    return two?{time,light:color,dark:encode(tint,dark)}:{time,color};
  }
  return componentFrames(tracks,frame);
}

export function tintsDiffer(a={},b={}){
  for(const id of new Set([...Object.keys(a),...Object.keys(b)]))
    for(const type of ['rgb','rgb2','alpha'])
      if(JSON.stringify(a[id]?.[type])!==JSON.stringify(b[id]?.[type]))return true;
  return false;
}

export function writeSlotTints(slots,supported,tracks,out,losses){
  const groups=new Map();
  for(const row of tracks){
    if(!supported.has(row.target)){losses.push(row.target+' 色键没有已导出的槽位');continue;}
    if(!groups.has(row.target))groups.set(row.target,[]);
    groups.get(row.target).push({...row,keys:forwardSteps(row.keys)});
  }
  for(const [id,rows] of groups){
    const colors=rows.filter(r=>r.channel!=='alpha'),alpha=rows.find(r=>r.channel==='alpha');
    const keys=Object.hasOwn(out,id)?out[id]:{};
    if(alpha)keys.alpha=spineKeys(alpha.keys,1,0,'linear');
    if(colors.length){
      const slot=slots.find(s=>s.name===id),two=colors.some(r=>dark.includes(r.channel));
      if(two)slot.dark??='000000';
      keys[two?'rgb2':'rgb']=colorKeys(supported.get(id).slot,colors,two);
    }
    Object.defineProperty(out,id,{value:keys,enumerable:true,configurable:true});
  }
}
