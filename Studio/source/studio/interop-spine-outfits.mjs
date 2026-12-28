import {externalId} from './interop-spine-tracks.mjs';

export function skinLayers(data,options,losses){
  const skins=data.skins??[],base=options.skin??'default';
  if(new Set(skins.map(s=>s.name)).size!==skins.length)throw Error('Spine 皮肤名称重复');
  const first=skins.find(s=>s.name===base);
  if(!first&&skins.length&&(options.skin!=null||!options.skinAttachments&&!options.textures&&skins.some(s=>Object.keys(s.attachments??{}).length)))throw Error('请指定存在的 Spine 皮肤');
  const layers=[{skin:first??{name:base}}];
  for(const skin of skins){
    if(skin===first)continue;
    const selected=options.textures||Object.hasOwn(options.skinAttachments??{},skin.name);
    if(!selected&&Object.keys(skin.attachments??{}).length){losses.push('未选用皮肤 '+skin.name);continue;}
    layers.push({skin,outfit:{name:skin.name,id:externalId('SpineOutfit',skin.name),matchBase:true,choices:Object.create(null)}});
  }
  return layers;
}

// Bone membership can be shared. The active child brings its entire ancestry with it.
export function selectBones(data,layers,losses){
  const byName=new Map(data.bones.map(b=>[b.name,b])),owners=new Set(),constant=new Set();
  const declared=new Set(layers.flatMap(({skin})=>skin.bones??[]));
  for(const {skin,outfit} of layers){
    const owned=new Set();
    for(const name of skin.bones??[]){
      let b=byName.get(name);
      if(!b){losses.push(skin.name+' 中的骨骼不存在 '+name);continue;}
      if(!b.skin)losses.push(skin.name+'/'+name+' 缺少条件标记，保留为常驻骨');
      while(b&&!owned.has(b.name)){
        owned.add(b.name);
        if(b.skin)(outfit?owners:constant).add(b.name);
        b=byName.get(b.parent);
      }
    }
    if(outfit){
      const implicit=[...owned].filter(id=>!declared.has(id));
      outfit.bones=[...new Set([...skin.bones??[],...implicit])].filter(id=>owners.has(id)&&!constant.has(id));
    }
    if(skin.constraints?.length)losses.push(skin.name+' 专属 constraints 约束未映射');
  }
  for(const id of constant)losses.push(id+' 在基础皮肤中，按常驻骨处理');
  return new Set([...owners,...constant]);
}

export function bindOutfits(layers,byBone,options,losses){
  for(const layer of layers){
    const {skin,outfit}=layer;
    layer.map=outfit?options.skinAttachments?.[skin.name]:options.attachments;
    if(!outfit)continue;
    outfit.bones=outfit.bones.filter(id=>{
      if(byBone.has(id))return true;
      losses.push(skin.name+'/'+id+' 专属骨未导入');return false;
    });
    if(!outfit.bones.length)delete outfit.bones;
  }
}

export function writeSkins(rig,metadata,attachments,losses,rules){
  const skins=attachments.size?[{name:metadata?.baseSkin??'default',attachments:Object.fromEntries(attachments)}]:[];
  for(const variant of metadata?.variants??[]){
    const outfit=rig.outfits?.find(o=>o.id===variant.id),out=Object.create(null);
    for(const [id,choices] of Object.entries(variant.choices))for(const [key,choice] of Object.entries(choices)){
      const parts=attachments.get(id),region=parts?.[choice];
      if(region)delete parts[choice];
      if(!region||outfit?.choices[id]?.[key]!==choice){
        losses.push(variant.name+'/'+id+'/'+key+' 附件已删除或替换关系改变');continue;
      }
      (out[id]??=Object.create(null))[key]=region;
    }
    if(!outfit)continue;
    for(const [id,rule] of Object.entries(outfit.choices)){
      if(!rule||typeof rule==='string'||Object.keys(rule).some(k=>!Object.hasOwn(variant.choices[id]??{},k)))
        losses.push(variant.name+'/'+id+' 的新增替换规则未映射');
    }
    const skin={name:variant.name,attachments:out};
    if(outfit.bones?.length)skin.bones=[...outfit.bones];
    let hasRule=false;
    for(const id of outfit.constraints??[]){
      const r=rules.get(id);
      if(!r){losses.push(variant.name+' 的专属约束未导出 '+id);continue;}
      r.entry.skin=true;(skin[r.section]??=[]).push(r.name);hasRule=true;
    }
    if(Object.keys(out).length||skin.bones||hasRule)skins.push(skin);
  }
  for(const [id,objects] of Object.entries(skins[0]?.attachments??{}))
    if(!Object.keys(objects).length)delete skins[0].attachments[id];
  return skins;
}
