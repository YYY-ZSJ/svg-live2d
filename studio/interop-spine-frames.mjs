import {textureFor} from './interop-spine-images.mjs';
import {linkedMesh,linkTexture} from './interop-spine-links.mjs';
import {expandSequenceTimelines} from './interop-spine-sequence.mjs';

function indexedTextures(textures){
  const lookup=new Map();
  for(const t of Object.values(textures??{})){
    if(t.atlasIndex==null)continue;
    if(!lookup.has(t.atlasName))lookup.set(t.atlasName,new Map());
    lookup.get(t.atlasName).set(t.atlasIndex,t);
  }
  return lookup;
}

const maxFrameDigits=255;
function frameList(key,part,slot,skin,{options,index,indexed}){
  const {count,start=1,digits=0,setup=0}=part.sequence;
  if(![count,start,digits,setup,start+count].every(Number.isSafeInteger)||count<1||start<0||setup<0||
     setup>=count||digits<0||digits>maxFrameDigits)throw Error('序列帧数量、编号或位数无效');
  const source=part.path??part.name??key,frames=[];
  const targets=skin===(options.skin??'default')?options.attachments:options.skinAttachments?.[skin];
  const textures=options.textures??{};
  for(let i=0;i<count;i++){
    const number=String(start+i).padStart(digits,'0');
    const name=i===setup?key:key+number,path=source+number;
    const target=targets?.[slot]?.[name]??name;
    const texture=indexed.get(source)?.get(start+i);
    if(!index.has(target)&&!texture&&!textureFor(textures,path))throw Error('序列缺少贴图或 SVG 映射 '+path);
    frames.push({name,path,texture});
  }
  return frames;
}

function copyDeform(data,skin,slot,source,target){
  for(const animation of Object.values(data.animations??{})){
    const rows=animation.attachments?.[skin]?.[slot];
    if(rows?.[source]?.deform)rows[target]={deform:rows[source].deform};
  }
}

function expandPart(data,layer,slot,key,context){
  const parts=layer.attachments[slot],part=parts[key];
  if(!['mesh','linkedmesh','region'].includes(part.type??'region'))throw Error('只可展开图像与网格序列');
  const frames=frameList(key,part,slot,layer.name,context);
  for(const {name,path,texture} of frames){
    if(data.skins.some(s=>!(name===key&&s===layer)&&Object.hasOwn(s.attachments?.[slot]??{},name)))
      throw Error('其他附件或皮肤共用序列帧名称 '+name);
    if(texture&&Object.hasOwn(context.options.textures,path)&&context.options.textures[path]!==texture)
      throw Error('编号图集与分件贴图重名 '+path);
  }
  // Keep the setup key as the single mesh owner. Other frames share its
  // topology, weights and deform timeline using ordinary editable links.
  const setup={...part};delete setup.sequence;
  for(const {name,path,texture} of frames){
    if(texture)context.options.textures[path]=texture;
    let frame={...setup,path};
    if(key!==name){
      if(setup.type==='mesh'&&!linkedMesh(setup))
        frame={...linkTexture(frame),type:'linkedmesh',parent:key,skin:layer.name};
      delete frame.name;
      if(linkedMesh(setup)&&setup.timelines===false)copyDeform(data,layer.name,slot,key,name);
    }
    parts[name]=frame;
  }
  return {key,skin:layer.name,frames:frames.map(f=>f.name)};
}

export function sequenceAttachments(input,index,opts,losses,durationOf){
  const hasFrames=(input.skins??[]).some(s=>Object.values(s.attachments??{}).some(parts=>Object.values(parts).some(p=>p.sequence)));
  if(!hasFrames)return {data:input,options:opts};
  const data=structuredClone(input),options={...opts};
  if(opts.textures)options.textures=Object.assign(Object.create(null),opts.textures);
  const context={options,index,indexed:indexedTextures(options.textures)};
  const durations=new Map(Object.values(data.animations??{}).map(a=>[a,durationOf(a)||1]));
  const report={attachments:0,frames:0,keys:0,conversion:'展开为插槽选项和切换键，回写使用独立附件与链接网格'};
  for(const slot of data.slots??[]){
    const records=[];
    for(const skin of data.skins??[]){
      for(const [key,part] of Object.entries(skin.attachments?.[slot.name]??{})){
        if(!part.sequence)continue;
        try{
          const record=expandPart(data,skin,slot.name,key,context);
          records.push(record);report.attachments++;report.frames+=record.frames.length;
        }catch(e){losses.push([skin.name,slot.name,key].join('/')+' '+e.message);}
      }
    }
    if(!records.length)continue;
    for(const [name,animation] of Object.entries(data.animations??{})){
      try{report.keys+=expandSequenceTimelines(animation,slot,records,durations.get(animation));}
      catch(e){losses.push(name+'/'+slot.name+' '+e.message);}
    }
  }
  return {data,options,report};
}
