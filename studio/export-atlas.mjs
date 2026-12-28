import {compileAtlas,maxMip} from './batch-atlas.mjs';
import {atlasFormat,atlasKey,pageDigest} from './atlas-reader.mjs';
import {border} from './atlas-layout.mjs';
import {encodeAtlas} from './atlas-pixels.mjs';
import {uvPreview} from './atlas-preview.mjs';
import {svgXml} from './document-read.mjs';
import {sequenceZip} from './export-zip.mjs';
import {loadModel} from './web-runtime.mjs';

export function resolutionTiers(values){
  if(!Array.isArray(values)||!values.length||values.some(x=>!Number.isFinite(x)||x<=0))
    throw Error('请填入正数倍率，例如 0.5, 1, 2');
  return [...new Set(values)].sort((a,b)=>a-b);
}

function savedLayer({target,region,page,origin,create,polygon,outline,split,ink}){
  if(polygon)return {target,polygon:true};
  if(outline)return {target,outline:true,...split&&{split:true}};
  if(create)return {target,eye:true};
  return region?{target,region,page,origin,...ink&&{ink}}:{target,empty:true};
}

function previewPart(layer,sheet,scale){
  const {name,target,region:r,uv,indices}=layer;
  const region={...r,name:scale+'× · '+(name+1)+' · '+(target||'背景')};
  const uvs=(layer.stamps?uv.slice(0,4):uv).flatMap(([u,v])=>[(u*sheet.width-r.x)/r.width,(v*sheet.height-r.y)/r.height]);
  return {region,mesh:{attachment:{uvs,triangles:layer.stamps?indices.slice(0,6):indices}}};
}

async function addTier(zip,preview,atlas,index,pma,signal){
  const {scale,bytes}=atlas,layers=[...atlas.layers,...atlas.stencils],pages=[];
  for(const [i,canvas] of atlas.pages.entries()){
    signal?.throwIfAborted();
    const name='images/tier-'+(index+1)+'-page-'+(i+1)+'.png';
    const {width,height}=canvas;
    const parts=layers.filter(l=>l.page===i&&!l.shared).map(l=>previewPart(l,canvas,scale));
    const regions=parts.map(p=>p.region);
    const png=await encodeAtlas(canvas,regions,pma);
    await zip.add(name,png);
    pages.push({name,width,height,sha256:await pageDigest(png)});
    preview.pages.push({name,width,height,regions});preview.parts.push(...parts);
    canvas.width=canvas.height=0;
  }
  return {scale,pages,layers:layers.map(savedLayer),bytesRGBAWithMipmaps:bytes};
}

export async function exportStudioAtlas(project,{scales=[1,2],atlasSize=4096,pma=false,signal},progress){
  if(typeof pma!=='boolean')throw Error('预乘透明度应为布尔值');
  const model=loadModel(project),zip=sequenceZip(),preview={pages:[],parts:[]},tiers=[];
  const sizes=resolutionTiers(scales);
  for(const [i,scale] of sizes.entries()){
    signal?.throwIfAborted();
    const atlas=await compileAtlas(model,scale,atlasSize);
    tiers.push(await addTier(zip,preview,atlas,i,pma,signal));
    progress(i+1,sizes.length);
  }
  signal?.throwIfAborted();
  const manifest={format:atlasFormat,version:1,sourceKey:atlasKey(model),pma,border,maxMip,atlasSize,tiers};
  const json=value=>new Blob([JSON.stringify(value)],{type:'application/json'});
  await zip.add('manifest.json',json(manifest));
  await zip.add('model.json',json(model));
  await zip.add('source.svg',new Blob([svgXml(model.source.svg)],{type:'image/svg+xml'}));
  await zip.add('uv-preview.html',uvPreview(preview.pages,preview.parts));
  return zip.finish();
}
