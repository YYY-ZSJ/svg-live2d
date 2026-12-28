import {readBase64File} from './import-browser.mjs';
import {pageFrame,readTile} from './interop-spine-pixels.mjs';

export function readAtlas(text){
  const pages=[];
  let page,current;
  for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const line=raw.trim();
    if(!line){current=page=null;continue;}
    const colon=line.indexOf(':');
    if(colon>0){
      if(current)current[line.slice(0,colon).trim()]=line.slice(colon+1).trim();
    }else if(!page){
      page={file:line,regions:[],info:Object.create(null)};
      current=page.info;pages.push(page);
    }else{
      current=Object.create(null);
      page.regions.push({name:line,info:current});
    }
  }
  if(!pages.length)throw Error('图集没有页面');
  return pages;
}

export function atlasRect(info){
  const list=text=>text?.split(',').map(Number)??[];
  const bounds=list(info.bounds??[info.xy,info.size].join(','));
  const [x,y,w,h]=bounds;
  const [left,bottom,width,height]=info.offsets?list(info.offsets):
    [...list(info.offset??'0,0'),...list(info.orig??[w,h].join(','))];
  const angle=info.rotate==='true'?90:info.rotate==='false'?0:Number(info.rotate??0);
  if(![x,y,w,h,left,bottom,width,height].every(n=>Number.isInteger(n)&&n>=0)||!w||!h||
     left+w>width||bottom+h>height||![0,90,180,270].includes(angle))throw Error('图集边界、裁边或旋转值无效');
  return {x,y,w,h,angle,left,top:height-bottom-h,width,height};
}
export function checkAtlasBounds({x,y,w,h,angle},{width,height}){
  const [a,b]=angle%180?[h,w]:[w,h];
  if(x+a>width||y+b>height)throw Error('裁切区域超出贴图页');
  return [a,b];
}

async function decodeRegion(bitmap,frame,info,pma){
  const region=atlasRect(info),{x,y,w,h,angle,left,top,width,height}=region;
  const [a,b]=checkAtlasBounds(region,bitmap);
  if(frame)return readTile(frame,{x,y,width:a,height:b},region,pma);
  const surface=document.createElement('canvas');
  surface.width=width;surface.height=height;
  const ctx=surface.getContext('2d',{willReadFrequently:pma});
  ctx.imageSmoothingEnabled=false;ctx.translate(left+w/2,top+h/2);ctx.rotate(angle*Math.PI/180);
  ctx.drawImage(bitmap,x,y,a,b,-a/2,-b/2,a,b);
  if(pma){
    const rgba=ctx.getImageData(0,0,width,height),data=rgba.data;
    for(let i=0;i<data.length;i+=4){
      const alpha=data[i+3];
      if(alpha>0&&alpha<255)for(let j=i;j<i+3;j++)data[j]=Math.round(data[j]*255/alpha);
    }
    ctx.putImageData(rgba,0,0);
  }
  const url=surface.toDataURL('image/png');
  surface.width=surface.height=0;
  if(!url.startsWith('data:image/png;base64,'))throw Error('纹理尺寸超过浏览器画布限制');
  return {width,height,data:url.slice(url.indexOf(',')+1),canvasReadback:true};
}

export function atlasEntry(pages){
  const names=new Map();
  for(const {regions} of pages)for(const {name} of regions??[])names.set(name,(names.get(name)??0)+1);
  return (name,info)=>{
    const index=Number(info.index??-1);
    if(!Number.isSafeInteger(index)||index< -1)throw Error('图集序列编号无效');
    const key=index>=0&&names.get(name)>1?name+'#'+index:name;
    return {key,identity:index>=0?{atlasName:name,atlasIndex:index}:{}};
  };
}

export async function readSpineTextures(files){
  const entries=Array.from(files),atlases=entries.filter(f=>/\.atlas(?:\.txt)?$/i.test(f.name));
  const images=entries.filter(f=>/\.png$/i.test(f.name));
  if(atlases.length>1)throw Error('请一次选择一个图集及其全部分页');
  const textures=Object.create(null);
  function assign(name,image){
    if(Object.hasOwn(textures,name))throw Error('贴图名称重复 '+name);
    textures[name]=image;
  }
  const pages=atlases.length?readAtlas(await atlases[0].text()):images.map(f=>({file:f.name}));
  const entry=atlasEntry(pages);
  for(const page of pages){
    const sources=images.filter(f=>f.name===page.file.split('/').at(-1));
    if(sources.length!==1)throw Error('需要对应的一张 PNG 分页 '+page.file);
    const file=sources[0],bitmap=await createImageBitmap(file,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
    let frame;
    try{
      if(page.regions)frame=pageFrame(bitmap);
      if(!page.regions){
        assign(page.file.replace(/\.png$/i,''),{width:bitmap.width,height:bitmap.height,data:await readBase64File(file)});
      }else for(const {name,info} of page.regions){
        try{
          const item=await decodeRegion(bitmap,frame,info,page.info.pma==='true');
          const {key,identity}=entry(name,info);
          assign(key,{...item,...identity});
        }
        catch(error){throw Error(name+' · '+error.message);}
      }
    }finally{frame?.close();bitmap.close();}
  }
  if(!Object.keys(textures).length)throw Error('请选择分件 PNG，或 atlas 描述及对应 PNG 图集分页');
  return textures;
}
