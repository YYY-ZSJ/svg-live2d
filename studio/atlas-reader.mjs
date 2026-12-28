import {storedPackage} from './stored-package.mjs';
import {digestText,resourceDigest} from './resource-digest.mjs';
import {border} from './atlas-layout.mjs';

export const atlasFormat='svg-live2d.atlas';
export function atlasKey({view,source,rig,resources}){
  const images=Object.entries(resources??{}).filter(([,v])=>v.mime?.startsWith('image/'));
  return digestText(JSON.stringify([view,source.svg,rig,images]));
}

export async function pageDigest(blob){
  return resourceDigest(new Uint8Array(await blob.arrayBuffer()));
}

// A custom host can keep the pages separately and supply read(name) -> Blob.
export async function openAtlas(input){
  const read=input instanceof Blob?await storedPackage(input):input;
  if(typeof read!=='function')throw Error('请选择图集 ZIP 或提供文件读取函数');
  const manifest=JSON.parse(await (await read('manifest.json')).text());
  const {format,version,tiers,pma}=manifest;
  if(format!==atlasFormat||version!==1||typeof pma!=='boolean'||!Array.isArray(tiers)||!tiers.length||
      tiers.some(t=>!Number.isFinite(t?.scale)||t.scale<=0||!Array.isArray(t.pages)||!Array.isArray(t.layers)))
    throw Error('不支持的 Studio 图集或分辨率档位');
  return {manifest,read};
}

export function selectTier({manifest},model,scale,limit){
  if(manifest.sourceKey!==atlasKey(model))throw Error('图集与当前画稿或绑定不匹配，请重新构建');
  const fits=value=>Number.isInteger(value)&&value>0&&value<=limit;
  const tiers=manifest.tiers.filter(t=>t.pages.every(p=>fits(p.width)&&fits(p.height))).sort((a,b)=>a.scale-b.scale);
  if(!tiers.length)throw Error('所有图集页都超出设备纹理上限');
  return tiers.find(t=>t.scale>=scale)??tiers.at(-1);
}

export function checkedLayer(entry,target,pages,eye,polygon=false,outline=false){
  if(!entry||entry.target!==target||!!entry.eye!==!!eye||!!entry.outline!==!!outline)throw Error('图集与绘制顺序不符 '+target);
  if(entry.split!==undefined&&(!outline||entry.split!==true))throw Error('图集轮廓分片标记无效 '+target);
  if(entry.polygon&&!polygon)throw Error('图集几何裁剪与当前画稿不符 '+target);
  if(eye||outline||entry.empty||entry.polygon)return;
  const {region:r,origin,page}=entry,sheet=pages[page];
  if(!Number.isInteger(page)||!sheet||!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite)||
    !r||![r.x,r.y,r.width,r.height].every(Number.isInteger)||r.width<1||r.height<1||
    r.x<border||r.y<border||r.x+r.width+border>sheet.width||r.y+r.height+border>sheet.height)
    throw Error('图集部件越界 '+target);
  if(entry.ink!==undefined){
    const a=entry.ink;
    if(!Array.isArray(a)||a.length!==4||!a.every(Number.isSafeInteger)||
      a[0]<0||a[1]<0||a[0]>=a[2]||a[1]>=a[3]||a[2]>r.width||a[3]>r.height)
      throw Error('图集着墨范围无效 '+target);
  }
  return entry;
}

export async function decodePages({read,manifest},tier){
  const images=[];
  try{
    for(const {name,width,height,sha256} of tier.pages){
      if(!/^images\/tier-\d+-page-\d+\.png$/.test(name))throw Error('图集路径无效');
      const blob=await read(name);
      if(await pageDigest(blob)!==sha256)throw Error('纹理校验失败 '+name);
      const header=new DataView(await blob.slice(0,24).arrayBuffer());
      if(header.byteLength<24||header.getUint32(0)!==0x89504e47||header.getUint32(16)!==width||header.getUint32(20)!==height)
        throw Error('纹理尺寸与索引不符 '+name);
      // WebGL ignores UNPACK_PREMULTIPLY_ALPHA_WEBGL for an ImageBitmap.
      const image=await createImageBitmap(blob,{premultiplyAlpha:manifest.pma?'none':'premultiply',colorSpaceConversion:'none'});
      images.push(image);
      if(image.width!==width||image.height!==height)throw Error('解码尺寸不符 '+name);
    }
    return images;
  }catch(error){images.forEach(p=>p.close());throw error;}
}
