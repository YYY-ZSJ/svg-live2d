import fs from 'node:fs';
import {basename,dirname,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {adjacent,readAsset,sizeOf} from './interop-asset-file.mjs';
import {atlasRect,atlasEntry,checkAtlasBounds} from './interop-spine-textures.mjs';
import {tilePixels} from './interop-spine-pixels.mjs';
import {pngRgba} from './atlas-pixels.mjs';

const maxPixels=4096**2,maxTotal=4*maxPixels,maxPages=256,maxRegions=16384;
const maxPageBytes=64*1024**2;
function pageInfo(source,name){
  if(!/\.png$/i.test(name))throw Error('需要 PNG 分页');
  const path=adjacent(source,name);
  if(!/\.png$/i.test(path))throw Error('分页目标必须是 PNG');
  sizeOf(path,maxPageBytes);
  const fd=fs.openSync(path,'r'),head=Buffer.alloc(24);
  try{fs.readSync(fd,head);}finally{fs.closeSync(fd);}
  if(head.toString('hex',0,8)!=='89504e470d0a1a0a'||head.toString('ascii',12,16)!=='IHDR')throw Error('不是有效的 PNG');
  const width=head.readUInt32BE(16),height=head.readUInt32BE(20);
  if(!width||!height||width*height>maxPixels)throw Error('分页尺寸超限 '+width+'×'+height);
  return {path,width,height};
}

export function inspectAtlas(source,pages){
  if(pages.length>maxPages||pages.reduce((n,p)=>n+p.regions.length,0)>maxRegions)
    throw Error('图集超过 '+maxPages+' 页或 '+maxRegions+' 个区域');
  const issues=[],entry=atlasEntry(pages),seen=new Set(),result=[];
  let pagePixels=0,regionPixels=0;
  for(const {file,info,regions} of pages){
    const page={file,pma:info.pma==='true',tiles:[]};
    result.push(page);
    try{
      Object.assign(page,pageInfo(source,file));
      pagePixels+=page.width*page.height;
    }catch(e){issues.push(file+' · '+(e.code==='ENOENT'?'找不到分页':e.message));}
    for(const region of regions){
      try{
        const {key,identity}=entry(region.name,region.info),rect=atlasRect(region.info);
        if(seen.has(key))throw Error('图集中名称或序列编号重复 '+key);
        if(page.width)checkAtlasBounds(rect,page);
        if(rect.width*rect.height>maxPixels)throw Error('区域还原后尺寸超限');
        regionPixels+=rect.width*rect.height;
        page.tiles.push({key,identity,rect});seen.add(key);
      }catch(e){issues.push(file+' / '+region.name+' · '+e.message);}
    }
  }
  if(pagePixels>maxTotal||regionPixels>maxTotal)issues.push('图集分页或还原图像合计超过 '+maxTotal+' 像素');
  if(!seen.size)issues.push('没有可用的图集区域');
  return {pages:result,issues};
}

// Only decode a PNG here. Atlas transforms and PNG encoding remain shared
// with the Studio importer. No browser, running server or temporary images.
const decoder=String.raw`import io,sys
from PIL import Image
with Image.open(io.BytesIO(sys.stdin.buffer.read()), formats=['PNG']) as im:
    if im.size!=tuple(map(int,sys.argv[1:])): raise ValueError('PNG dimensions changed')
    sys.stdout.buffer.write(im.convert('RGBA').tobytes())`;
async function decodePage(page,textures){
  const {file,path,width,height}=page;
  const raw=spawnSync(process.env.PYTHON??'python',['-B','-c',decoder,String(width),String(height)],{
    input:fs.readFileSync(path),windowsHide:true,timeout:30000,maxBuffer:width*height*4+65536});
  if(raw.error||raw.status!==0||raw.stdout.length!==width*height*4)
    throw Error(file+' · 无法解码分页，请检查 PNG 及本机 Python/Pillow');
  for(const {key,identity,rect} of page.tiles){
    const layout={format:'RGBA',stride:4*width,offset:4*(rect.y*width+rect.x)};
    const pixels=tilePixels(raw.stdout,layout,rect,page.pma);
    const png=await pngRgba(pixels);
    textures[key]={...identity,width:rect.width,height:rect.height,data:Buffer.from(await png.arrayBuffer()).toString('base64')};
  }
}

export function atlasFor(file,options={}){
  if(options.atlas===false||options.textures)return;
  const stem=basename(file).replace(/\.json$/i,'');
  const names=options.atlas?[options.atlas]:[stem+'.atlas',stem+'.atlas.txt'].filter(n=>fs.existsSync(resolve(dirname(file),n)));
  if(!names.length)return;
  if(names.length>1)throw Error('同名图集不止一份，请在选项中指定 atlas');
  if(!/\.atlas(?:\.txt)?$/i.test(names[0]))throw Error('atlas 需要 .atlas 或 .atlas.txt 文件名');
  return adjacent(file,names[0]);
}

export async function atlasTextures(file){
  const {data}=await readAsset(file);
  const {pages,issues}=inspectAtlas(file,data);
  if(issues.length)throw Error(issues[0]+'，用 asset 图集路径 issues 查看共 '+issues.length+' 项');
  const textures=Object.create(null);
  for(const page of pages)await decodePage(page,textures);
  return textures;
}
