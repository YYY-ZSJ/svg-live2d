import {dynamicMaskArea,rectArea,regionArea,sampleLocalMask} from './batch-mask-area.mjs';
import {maskBox} from './batch-mask-box.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {element} from './svg-dom.mjs';

function reference(svg,value,kind,targets){
  if(!value||value==='none')return null;
  const ref=value.match(/^url\(["']?#([^"')]+)["']?\)$/),node=ref&&svg.getElementById(decodeURIComponent(ref[1]));
  if(node?.localName!==kind)throw Error('需要 SVG 处理跨层 '+kind+' '+value);
  return fixedResource(node,targets);
}

function fixedResource(node,targets){
  if([node,...node.querySelectorAll('[id]')].some(n=>targets.has(n.id)))throw Error('裁剪资源内部有独立动画 '+node.id);
  return node;
}

function referenceBox(group,clip,mask){
  const ratio=clip?.getAttribute('clipPathUnits')==='objectBoundingBox';
  const area=mask?.getAttribute('maskUnits')!=='userSpaceOnUse';
  const content=mask?.getAttribute('maskContentUnits')==='objectBoundingBox';
  if(!ratio&&(!mask||!area&&!content))return;
  const box=group.getBBox();
  if(!box.width||!box.height)throw Error('裁剪包围框退化 '+group.id);
  return {box,local:mask&&area&&!content&&!ratio,mixed:!!mask&&(area!==content||!!clip&&ratio!==content)};
}

function clipBounds(group,clip){
  const proxy=element('g');
  if(clip.hasAttribute('transform'))proxy.setAttribute('transform',clip.getAttribute('transform'));
  for(const child of clip.children)proxy.append(child.cloneNode(true));
  const local=element('g');local.append(proxy);group.append(local);
  try{return local.getBBox();}
  finally{local.remove();}
}

function maskBounds(mask){
  return Object.fromEntries(['x','y','width','height'].map(k=>[k,mask[k].baseVal.value]));
}

// Render the actual SVG paint servers on opaque white in their authored frame.
// A moving child may reveal coverage outside its initial painted extent.
export async function sampleSourceMask({svg,group,clip,mask,mode,reference,layer},raster){
  const proxy=element('g');
  if(group!==svg)proxy.setAttribute('transform','matrix('+relativeSpace(svg,group).join(' ')+')');
  svg.append(proxy);
  try{
    if(layer.area)return await sampleLocalMask(mask,clipBounds(proxy,mask),()=>sampleRect(proxy,clip,mask,mode,null,raster));
    return await sampleRect(proxy,clip,mask,mode,reference,raster,layer.region);
  }
  finally{proxy.remove();}
}

async function sampleRect(group,clip,mask,mode,reference,raster,region){
  const box=region??reference?.box??(clip?clipBounds(group,clip):maskBounds(mask));
  if(!box.width||!box.height)return null;
  const pad=reference||region?0:1;
  const rect=element('rect',{x:box.x-pad,y:box.y-pad,width:box.width+2*pad,height:box.height+2*pad});
  // A stroke adds sampling support outside the object box without changing its dimensions.
  const style={fill:'white','fill-opacity':1,opacity:1,stroke:reference?'white':'none','stroke-width':2*Math.max(box.width,box.height),'stroke-opacity':1,'stroke-dasharray':'none',filter:'none',
    'clip-path':clip?'url("#'+clip.id+'")':'none',mask:mask?'url("#'+mask.id+'")':'none','mask-mode':mode};
  for(const [k,v] of Object.entries(style))rect.style.setProperty(k,v,'important');
  group.append(rect);
  return raster({target:group,nodes:[rect]});
}

function addLayer(svg,group,clip,mask,mode,records,masks,canClip=false){
  let owner,surface;
  for(let n=group;n&&n!==svg;n=n.parentElement){
    const r=records.get(n);
    if(r?.curve||r?.link||r?.skin?.mesh&&owner)
      throw Error('跨越多层变形的裁剪需要 SVG '+group.id);
    if(r?.skin?.mesh)surface=r;
    owner??=r;
  }
  const reference=referenceBox(group,clip,mask);
  const boxTransform=reference&&maskBox(svg,group,records,owner,reference.box);
  if(boxTransform&&surface)throw Error('随网格和动态包围框共同变形的裁剪需要 SVG '+group.id);
  if(boxTransform&&reference.mixed&&!reference.local)throw Error('动态包围框与局部坐标混用需要 SVG '+group.id);
  const layer={target:'@mask/'+masks.length,owner,boxTransform,surface};
  if(canClip&&!mask&&!surface&&!reference){
    const area=rectArea(svg,group,clip,owner);
    if(area){layer.area=area;layer.polygon=true;}
  }
  if(boxTransform&&reference.local){
    layer.area=dynamicMaskArea(svg,group,mask,reference.box,boxTransform);
    delete layer.boxTransform;
  }
  masks.push({svg,group,clip,mask,mode,reference,layer});
  return layer;
}

export function crossingMask(svg,group,rule,targets,records,masks,exclusive){
  const clip=rule.stencil&&fixedResource(svg.getElementById(rule.stencil),targets);
  const layer=addLayer(svg,group,clip,null,'alpha',records,masks);
  if(rule.region&&exclusive&&!layer.surface){
    layer.polygon=true;
    layer.area=regionArea(svg,group,layer.owner,rule.region);
  }else if(rule.region){
    const [x,y,width,height]=rule.region;
    layer.region={x,y,width,height};
  }
  if(!layer.polygon)layer.replays=1;
  return layer;
}

function applyStencil(rule,layer){
  if(layer.area&&(rule.attachment?.inverse||rule.attachment?.space==='bone'))throw Error('动态蒙版区域不支持反向或骨骼附件');
  if(layer.area)rule.area=layer.area;
  if(layer.polygon)return;
  if(layer.surface)rule.meshMask=layer;
  else rule.stencil=layer;
}

function bindClipLayers(svg,resources,targets,records,masks){
  const global=new Map();
  for(const [node,rules] of resources){
    const local=new Map(),style=getComputedStyle(node);
    for(const rule of rules){
      const a=rule.attachment,world=a.space==='root'||a.space==='bone',cache=world?global:local;
      const resource=fixedResource(svg.getElementById(a.resource),targets);
      const clip=resource.localName==='clipPath',property=clip&&!a.inverse?'clipPath':'maskImage';
      if(!world&&style[property]!=='none')throw Error('附件替换原有裁剪需要 SVG '+node.id);
      if(!cache.has(resource))cache.set(resource,
        addLayer(svg,world?svg:node,clip?resource:null,clip?null:resource,style.maskMode,records,masks));
      applyStencil(rule,cache.get(resource));
    }
  }
}

export function splitEffects(svg,runs,plan,{colors,rgb,targets},parts){
  const groups=new Set(),masks=[],isolated=[];
  let groupTint=false;
  for(const {nodes} of runs)for(let p=nodes[0].parentElement;p&&p!==svg;p=p.parentElement)groups.add(p);
  const records=new Map(plan.records.map(r=>[r.node,r]));
  bindClipLayers(svg,parts.resources,targets,records,masks);
  const alpha=new Set(plan.rig.forms?.filter(f=>f.keys.some(k=>(k.value.opacity??1)!==1)).map(f=>f.target));
  for(const group of groups){
    const style=getComputedStyle(group),id=group.id;
    if(style.filter!=='none')throw Error('跨层滤镜需要 SVG '+id);
    const clip=reference(svg,style.clipPath,'clipPath',targets),mask=reference(svg,style.maskImage,'mask',targets);
    const sourceAlpha=Number(style.opacity),opacityRecord=alpha.has(id)?records.get(group):null;
    const materialTarget=colors.has(id)?id:null;
    if(!clip&&!mask&&!opacityRecord&&!materialTarget&&sourceAlpha===1)continue;
    const extra={sourceAlpha,opacityRecord,materialTarget,groupTint:rgb.has(id)};
    groupTint||=extra.groupTint;
    if(opacityRecord)opacityRecord.isolateAlpha=true;
    if(clip||mask){
      if(plan.rig.outlines?.some(f=>group.contains(svg.getElementById(f.target)))&&referenceBox(group,clip,mask))
        throw Error('裁剪依赖动态轮廓包围框，请使用 SVG '+id);
      const layer=addLayer(svg,group,clip,mask,style.maskMode,records,masks,parts.canClip(group));
      applyStencil(extra,layer);
    }
    isolated.push(group);parts.include(group,extra);
  }
  // This offscreen tree exists only for the atlas build. Prevent the same effect
  // from being baked into every child before flattening the group.
  for(const group of isolated){
    for(const [k,v] of [['clip-path','none'],['mask','none'],['opacity',1]])group.style.setProperty(k,v,'important');
  }
  return {masks,groupTint};
}
