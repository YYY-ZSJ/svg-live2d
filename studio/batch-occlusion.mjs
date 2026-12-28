import {resolvedStrands} from './batch-projection.mjs';
import {at,invert,mul,strandMatrix} from './geometry.mjs';
import {occlusionWeight} from './local-occlusion.mjs';

function patch(rule,target,plan,strand,projection){
  const record=plan.records.find(r=>r.id===target);
  if(!record)throw Error('找不到投影遮挡的区域表面 '+target);
  const [x,y,w,h]=rule.region;
  const corners=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  // The matte belongs to the surface wrapper, before its child's local keyforms.
  const area=(states,pose)=>{
    let base=states.get(record).base;
    if(strand)base=mul(base,invert(strandMatrix(strand,pose[projection.yaw],pose[projection.pitch])));
    const m=mul(base,record.rootInverse);
    return {points:corners.map(p=>at(m,p))};
  };
  return {rule,area};
}

export function bindMattes(svg,model,plan,layers,parts){
  const {rig}=model,hair=resolvedStrands(model);
  const surfaces=new Map(rig.surfaces.map(s=>[s.id,s.targets])),groups=new Map();
  const prefix=id=>parts.path(svg.getElementById(id).parentElement);
  for(const rule of rig.occlusion){
    const source=layers.filter(l=>l.groups.includes(rule.foreground));
    const depth=prefix(rule.foreground).length;
    if(!source.length)throw Error('找不到前景绘片 '+rule.foreground);
    for(const target of surfaces.get(rule.regionSurface)){
      if(!groups.has(target))groups.set(target,{prefix:prefix(target),patches:[]});
      const group=groups.get(target);
      const strand=hair.find(s=>s.target===target);
      for(const layer of source){
        if(layer.crossing||layer.create)throw Error('遮挡前景包含交叉区或动态材质，请使用 SVG '+rule.foreground);
        layer.replays=(layer.replays??0)+1;
        for(const effect of layer.parts?.slice(depth)??[])if(effect.meshMask)
          effect.meshMask.replays=(effect.meshMask.replays??0)+1;
      }
      group.patches.push({...patch(rule,target,plan,strand,rig.projection),depth,source:new Set(source)});
    }
  }
  for(const layer of layers){
    const ids=layer.groups.filter(id=>groups.has(id));
    if(!ids.length)continue;
    if(ids.length>1||layer.crossing||layer.replays)throw Error('投影遮挡与前景或交换区嵌套需要 SVG '+layer.target);
    layer.matte=groups.get(ids[0]);
  }
}

export function paintMatte(layers,start,pose,draw){
  const group=layers[start].matte,depth=group.prefix.length;
  let end=start+1;
  while(layers[end]?.matte===group)end++;
  const patches=group.patches.map(p=>({...p,alpha:occlusionWeight(p.rule,pose)})).filter(p=>p.alpha>0);
  if(!patches.length){
    for(let i=start;i<end;i++)draw(layers[i]);
    return end;
  }
  const stack=[...group.prefix,{mode:'normal'}];
  for(let i=start;i<end;i++){
    const layer=layers[i];
    draw(layer,[...stack,...(layer.parts?.slice(depth)??[])]);
  }
  for(const {source,area,alpha,depth} of patches){
    const mask=[...stack,{area,alpha,alphaMode:'destination-out'}];
    for(const layer of layers)if(source.has(layer))draw(layer,[...mask,...(layer.parts?.slice(depth)??[])]);
  }
  return end;
}
