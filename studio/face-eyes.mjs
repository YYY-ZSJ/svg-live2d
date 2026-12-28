import {fields} from './ai-cues.mjs';
import {walk} from './document-read.mjs';
import {fitEye} from './eye-fit.mjs';
import {gazeCommands,gazeTravel} from './gaze-panel.mjs';
import {measureFace} from './face-layout.mjs';
import {makeLash} from './face-lash.mjs';

const members={
  white:/^(white|eyewhite|眼白)$/,iris:/^(iris|pupil|瞳孔|虹膜)$/,
  light:/^(light|highlight|eyelight|高光|眼光)$/,upper:/^(upper|upperlash|上睫毛|上眼睑)$/,
  lower:/^(lower|lowerlash|下睫毛|下眼睑)$/,brow:/^(brow|eyebrow|眉|眉毛)$/
};
const roles=Object.keys(members);

export function eyeCandidates(rows){
  const pairs={};
  for(const {target,label} of rows){
    const name=label.split(' · ')[0].replace(/[ ._-]/g,'').toLowerCase();
    const pair=name.match(/^(?:(left|right|左|右)(.+)|(.+?)(left|right|左|右|l|r))$/);
    if(!pair)continue;
    const side=pair[1]??pair[4],token=pair[2]??pair[3];
    const role=roles.find(k=>members[k].test(token));
    if(!role)continue;
    const key=['left','左','l'].includes(side)?'L':'R';
    const row=pairs[key]??={};
    (row[role]??=[]).push(target);
  }
  return Object.fromEntries(Object.entries(pairs).filter(([,v])=>v.white||v.iris));
}

function eyeDefinitions(surface,spec,index){
  fields(spec,[...roles,'blink','closedFraction','rim','lash'],'eyes.'+surface);
  const members=Object.fromEntries(roles.map(k=>[k,Array.isArray(spec[k])?spec[k]:spec[k]?[spec[k]]:[]]));
  if(!surface.trim()||!members.white.length||!members.iris.length)
    throw Error('每眼需要眼白和至少一个瞳孔图层，white 的首项是眼窗轮廓');
  const targets=new Set(Object.values(members).flat());
  if(spec.rim!==undefined){
    if(typeof spec.rim!=='string'||!spec.rim.trim()||targets.has(spec.rim))throw Error('rim 需要独立的外框 ID');
    targets.add(spec.rim);
  }
  for(const id of targets){
    const object=index.get(id);
    if(!object)throw Error('找不到眼部图层 '+id);
    walk(object,node=>{
      if(node!==object&&targets.has(node[1].id))throw Error('眼部图层嵌套，请只绑定一层 '+id);
    });
  }
  const settings={parameter:spec.blink??'blink',closedFraction:spec.closedFraction};
  const result=[fitEye(index,{...settings,surface,members,aperture:members.white[0]})];
  if(spec.rim){
    const aperture=spec.rim;
    result.push(fitEye(index,{...settings,surface:aperture,aperture,
      members:{white:[aperture],iris:[],light:[],upper:[],lower:[],brow:[]}}));
  }
  return result;
}

function gazeOptions(spec){
  if(spec===true)return {};
  const options=Array.isArray(spec)?{travel:spec}:fields(spec,['x','y','travel'],'gaze');
  if(!Array.isArray(spec)&&![options.x,options.y].every(id=>typeof id==='string'&&id.trim()))
    throw Error('自定义视线轴需要 x 和 y 两个参数名');
  const {travel}=options;
  if(!Array.isArray(travel)||travel.length!==2||!travel.every(v=>Number.isFinite(v)&&v>=0)||!travel.some(v=>v>0))
    throw Error('视线需要非负局部行程 [x,y]，至少一个大于零');
  return options;
}

export function planEyes(model,index,{eyes,gaze},candidates,planned=[]){
  const {rig}=model,parameters={...rig.parameters},commands=[],selected=[...rig.eyes];
  const owned=new Set(selected.flatMap(eye=>Object.values(eye.members).flat()));
  function emit(command){
    if(command.op==='param.set')parameters[command.id]=command.value;
    commands.push(command);
  }
  function add(eye){
    if(selected.some(e=>e.surface===eye.surface))throw Error('此眼已有绑定，调整行程请单独指定 gaze');
    for(const id of Object.values(eye.members).flat()){
      if(owned.has(id))throw Error('眼部图层重复 '+id);
      owned.add(id);
    }
    if(!Object.hasOwn(parameters,eye.parameter))
      emit({op:'param.set',id:eye.parameter,value:{min:0,max:1,default:0}});
    emit({op:'binding.set',kind:'eye',value:eye});selected.push(eye);
  }
  if(eyes!==undefined&&!(eyes===true&&selected.length)){
    const spec=eyes===true?candidates:eyes;
    if(!spec||typeof spec!=='object'||Array.isArray(spec)||!Object.keys(spec).length)
      throw Error('未识别眼白与瞳孔，请用 eyes 指定每只眼的 white 和 iris');
    for(const [surface,parts] of Object.entries(spec)){
      try{
        const definitions=eyeDefinitions(surface,parts,index);
        definitions.forEach(add);
        if(parts.lash!==undefined){
          if(commands.some(c=>c.op==='create'&&c.id===parts.lash?.id))throw Error('两眼需要不同的 lash.id');
          makeLash(model,index,definitions[0],parts.lash,[...planned,...commands]).forEach(emit);
        }
      }catch(error){error.at='eyes.'+surface;throw error;}
    }
  }
  if(gaze===undefined)return commands;
  const pupils=selected.filter(e=>e.members.iris.length);
  if(!pupils.length)throw Error('请先建立 eyes 绑定，至少包含一只瞳孔');
  let options;
  try{options=gazeOptions(gaze);}catch(error){error.at='gaze';throw error;}
  const pending=gaze===true?pupils.filter(e=>!rig.gazes?.some(g=>g.surface===e.surface)):pupils;
  const sizes=gaze===true&&pending.length?measureFace(model,pending.map(e=>e.aperture)):null;
  for(const eye of pending){
    const existing=rig.gazes?.find(g=>g.surface===eye.surface);
    const travel=sizes?gazeTravel(...sizes.get(eye.aperture).size):options.travel;
    if(existing&&!options.x)emit({op:'binding.set',kind:'gaze',value:{...existing,travel}});
    else gazeCommands(parameters,eye,{x:options.x??'gazeX',y:options.y??'gazeY',travel}).forEach(emit);
  }
  return commands;
}
