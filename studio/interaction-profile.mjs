import {fields,poseValues} from './ai-cues.mjs';
import {indexTree} from './document-read.mjs';
import {defaultRoute,faceMapping} from './face-response.mjs';
import {checkOutfits} from './modeling-outfits.mjs';
import {audioClip} from './performance-wav.mjs';

function requireAt(ok,at,message){
  if(!ok)throw Object.assign(Error(message),{at});
}
const named=s=>typeof s==='string'&&s.trim().length>0;
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
const track=n=>Number.isSafeInteger(n)&&n>=0;
const playable=model=>(model.animation.clips??[]).filter(c=>!audioClip(c));
const targets=c=>[...new Set([...Object.keys(c.tracks??{}),...(c.propertyTracks??[]).map(p=>p.target)])];

export function interactionChoices(model){
  const {rig,source}=model;
  const list=type=>(rig.attachments??[]).filter(a=>a.kind===type).map(a=>a.id).slice(0,12);
  const svg=[...indexTree(source.svg)].filter(([,n])=>['g','path','circle','ellipse','rect','image','polygon','use'].includes(n[0]));
  function rank([id,n]){
    if(id.startsWith('native-'))return 3;
    if(/^(head|face|eyes?|mouth|body|hands?|ears?|helmet)([_.-]?[lr])?$|^(脸部|身体|手掌|马尾)|眼白|嘴角/i.test(id))return 0;
    return n[0]==='g'?1:2;
  }
  svg.sort((a,b)=>rank(a)-rank(b));
  return {face:faceMapping(rig.parameters),parameters:Object.keys(rig.parameters).slice(0,16),
    clips:playable(model).slice(0,8).map(c=>({id:c.id,mask:targets(c).slice(0,8),events:c.events?.map(e=>e.name).slice(0,6)})),
    outfits:rig.outfits?.slice(0,12).map(o=>o.id),bounds:list('bounds'),points:list('point'),
    svg:svg.slice(0,16).map(([id])=>'#'+id)};
}

function routes({view,rig:{parameters}},pointer){
  if(pointer===false||pointer===undefined)return;
  const p=pointer===true?{}:fields(pointer,['x','y','center','range'],'pointer');
  const [x,y,w,h]=view,center=p.center===undefined?[x+w/2,y+h/2]:p.center;
  const range=p.range===undefined?[w/2,h/2]:p.range;
  requireAt(pair(center),'pointer.center','中心需要两个坐标');
  requireAt(pair(range)&&range.every(v=>v>0),'pointer.range','半径需要两个正数');
  const {gazeX,gazeY,yaw,pitch}=faceMapping(parameters);
  const ids='x' in p||'y' in p?[p.x,p.y]:[gazeX??yaw,gazeY??pitch];
  const routes=[];
  ids.forEach((id,axis)=>{
    if(id===undefined)return;
    requireAt(named(id)&&Object.hasOwn(parameters,id)&&ids.indexOf(id)===axis,'pointer.'+'xy'[axis],'未知或重复指针目标 '+id);
    routes.push({axis,route:defaultRoute(parameters,axis?'gazeY':'gazeX',id)});
  });
  requireAt(routes.length,'pointer','没有匹配的视线或头部参数，请指定 x 或 y');
  return {center,range,routes};
}

function inputs(parameters,entries){
  if(entries===undefined)return {};
  requireAt(entries&&!Array.isArray(entries)&&typeof entries==='object','inputs','外部输入需要名称到参数的映射');
  const used=new Set();
  return Object.fromEntries(Object.entries(entries).map(([key,id])=>{
    requireAt(named(key)&&named(id)&&Object.hasOwn(parameters,id)&&!used.has(id),'inputs.'+key,'外部输入名称或目标无效、重复 '+id);
    used.add(id);
    const {min,max}=parameters[id];
    return [key,{target:id,min,max}];
  }));
}

function clipAction(action,clip,at){
  const {track:t=1,mix=.08,weight=1,queue=false,mask}=action;
  requireAt(clip,at+'.clip','需要可播放动作 '+action.clip);
  requireAt(track(t),at+'.track','动作层需要非负整数');
  requireAt(Number.isFinite(mix)&&mix>=0,at+'.mix','过渡秒数需要非负数');
  requireAt(Number.isFinite(weight)&&weight>=0&&weight<=1,at+'.weight','叠加权重范围为 0 到 1');
  requireAt(typeof queue==='boolean',at+'.queue','排队开关需要布尔值');
  if(mask!==undefined){
    const available=targets(clip);
    requireAt(Array.isArray(mask)&&mask.length&&mask.every(id=>available.includes(id)),at+'.mask','可用遮罩 '+available.slice(0,12).join(' '));
  }
  return {clip:clip.id,track:t,mix,weight,queue,mask};
}

function compileActions(model,actions=[]){
  requireAt(Array.isArray(actions),'actions','互动动作需要数组');
  const names=new Set(),hits=new Set(),svg=indexTree(model.source.svg);
  const bounds=new Set(model.rig.attachments?.filter(a=>a.kind==='bounds').map(a=>a.id));
  const clips=new Map(playable(model).map(c=>[c.id,c]));
  return actions.map((action,i)=>{
    const at='actions['+i+']';
    try{
      const keys=['name','hit','face','values','hold','wear','clear','clip'];
      if(action?.clip!==undefined)keys.push('track','mix','weight','queue','mask');
      const {name,hit,wear,clear,clip,hold=.24}=fields(action,keys,at);
      requireAt(named(name)&&!names.has(name),at+'.name','动作名称缺失或重复');
      names.add(name);
      const out={name};
      if(hit!==undefined){
        out.hit=Array.isArray(hit)?hit:[hit];
        requireAt(out.hit.length,at+'.hit','请指定碰撞区或 #图层');
        for(const id of out.hit){
          const valid=named(id)&&(id.startsWith('#')?svg.has(id.slice(1)):bounds.has(id));
          requireAt(valid&&!hits.has(id),at+'.hit','未知或重复命中部位 '+id);
          hits.add(id);
        }
      }
      if(wear!==undefined){
        requireAt(Array.isArray(wear),at+'.wear','穿戴需要套装列表');
        checkOutfits({...model.rig,outfitStack:wear});out.wear=wear;
      }
      if(clear!==undefined){
        requireAt(track(clear)&&clip===undefined,at+'.clear','清空动作层需要非负整数，与播放分开设置');
        out.clear=clear;
      }
      if(clip!==undefined)Object.assign(out,clipAction(action,clips.get(clip),at));
      const values=poseValues(model,action);
      if(Object.keys(values).length){
        requireAt(Number.isFinite(hold)&&hold>0,at+'.hold','保持秒数需要正数');
        Object.assign(out,{values,hold});
      }else requireAt(action.hold===undefined,at+'.hold','保持秒数需配合 face 或 values');
      requireAt(out.wear||out.clip||out.values||clear!==undefined,at,'动作需要 clip、wear、face、values 或 clear');
      return out;
    }catch(error){error.at??=at;throw error;}
  });
}

export function interactionProfile(model,spec){
  const {point,compare=false,hint}=fields(spec,['actions','inputs','pointer','compare','point','probe','hint'],'interact');
  if(hint!==undefined)requireAt(named(hint),'hint','操作提示需要文本');
  requireAt(typeof compare==='boolean','compare','对照开关需要布尔值');
  if(point!==undefined)requireAt(model.rig.attachments?.some(a=>a.kind==='point'&&a.id===point),'point','未知挂点 '+point);
  const actions=compileActions(model,spec.actions),pointer=routes(model,spec.pointer);
  const bindings=inputs(model.rig.parameters,spec.inputs);
  requireAt(actions.length||pointer||Object.keys(bindings).length||point||compare,'interact','请至少指定一项互动');
  return {actions,pointer,inputs:bindings,point,compare,hint};
}
