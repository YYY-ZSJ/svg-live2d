import {linkedMesh} from './interop-spine-links.mjs';
import {mul,rotate,invert,unit} from './geometry.mjs';
import {parseTransform} from './vector-transform.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {externalId} from './interop-spine-tracks.mjs';

export function textureFor(textures,name){
  if(Object.hasOwn(textures,name))return name;
  const short=name.split('/').at(-1);
  const matches=Object.keys(textures).filter(k=>k.split('/').at(-1)===short);
  return matches.length===1?matches[0]:null;
}

function placement(r,bone,texture){
  const width=r.width||texture.width,height=r.height||texture.height;
  if(![width,height].every(n=>n>0&&Number.isFinite(n)))throw Error('附件缺少有效宽高');
  let frame=bone;
  if(r.type!=='mesh'&&!linkedMesh(r)){
    const local=mul(rotate([0,0],-(r.rotation??0)),[r.scaleX??1,0,0,r.scaleY??1,0,0]);
    local[4]=r.x??0;local[5]=-(r.y??0);
    frame=mul(frame,local);
  }
  if(!frame.every(Number.isFinite))throw Error('附件定位数值无效');
  return {x:String(-width/2),y:String(-height/2),width:String(width),height:String(height),
    transform:'matrix('+frame.join(' ')+')',preserveAspectRatio:'none'};
}

// Build the source used for the dry run without mutating the document. Only accepted images are committed.
export function planImages(model,index,data,bones,opts,losses){
  if(!opts.textures)return {model,index,options:opts,commands:()=>[]};
  const {textures}=opts,base=opts.skin??'default';
  if(Object.values(textures).some(t=>t.canvasReadback))losses.push('当前浏览器使用画布读取图集，低透明度像素可能有颜色偏差');
  const options={...opts,attachments:structuredClone(opts.attachments??{}),
    skinAttachments:structuredClone(opts.skinAttachments??{}),meshBounds:{...opts.meshBounds}};
  const svg=[...model.source.svg],expanded=new Map(index),images=[],{world}=restBoneFrames([...bones.values()]);
  const root=svg[1].transform?invert(parseTransform(svg[1].transform)):unit;
  for(const slot of data.slots??[]){
    if(!world.has(slot.bone))continue;
    const frame=mul(root,world.get(slot.bone));
    for(const skin of data.skins??[]){
      const map=skin.name===base?options.attachments:
        ownRecord(options.skinAttachments,skin.name);
      for(const [key,part] of Object.entries(skin.attachments?.[slot.name]??{})){
        if(!['mesh','region'].includes(part.type??'region')&&!linkedMesh(part))continue;
        const entry=ownRecord(map,slot.name);
        if(Object.hasOwn(entry,key))continue;
        const path=part.path??part.name??key,name=textureFor(textures,path);
        if(!name){losses.push([skin.name,slot.name,key].join('/')+' 缺贴图 '+path);continue;}
        const texture=textures[name],attrs=placement(part,frame,texture);
        const id=externalId('SpineArt',skin.name,slot.name,key);
        if(expanded.has(id))throw Error('贴图部件 ID 冲突 '+id);
        const uri=externalId('spine',name)+'.png';
        if(model.resources?.[uri]&&model.resources[uri].data!==texture.data)throw Error('工程内存在不同的同名贴图 '+uri);
        const node=['image',{id,...attrs}];
        svg.push(node);expanded.set(id,node);images.push({id,uri,attrs,texture});
        Object.defineProperty(entry,key,{value:id,enumerable:true,configurable:true});
        options.meshBounds[id]=[+attrs.x,+attrs.y,+attrs.width,+attrs.height];
      }
    }
  }
  function commands(regions){
    const used=new Set(regions.map(r=>r.target)),saved=new Set(),result=[];
    for(const {id,uri,attrs,texture} of images){
      if(!used.has(id))continue;
      if(!saved.has(uri)&&!model.resources?.[uri]){
        result.push({op:'resource-set',uri,mime:'image/png',data:texture.data});saved.add(uri);
      }
      result.push({op:'create',id,tag:'image',attrs},{op:'resource-attach',uri,id});
    }
    return result;
  }
  return {model:{...model,source:{...model.source,svg}},index:expanded,options,commands};
}
function ownRecord(parent,key){
  if(!Object.hasOwn(parent,key))Object.defineProperty(parent,key,{value:Object.create(null),enumerable:true,configurable:true});
  return parent[key];
}
