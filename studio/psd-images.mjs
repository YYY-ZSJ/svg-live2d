import {colorModes} from './part-blend.mjs';
import {psdShape} from './psd-shape.mjs';

function png(width,height,rgba){
  const surface=document.createElement('canvas');
  surface.width=width;surface.height=height;
  try{
    const ctx=surface.getContext('2d');
    if(!ctx)throw Error('图层超出本机画布容量');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.length),width,height),0,0);
    const url=surface.toDataURL();
    if(!url.startsWith('data:image/png;base64,'))throw Error('无法生成图层 PNG');
    return url.split(',')[1];
  }finally{surface.width=surface.height=0;}
}

function maskValue(mask,layer){
  const offset=mask.positionRelativeToLayer;
  const x=(mask.left??0)+(offset?layer.left??0:0),y=(mask.top??0)+(offset?layer.top??0:0);
  const {width,height,data}=mask.imageData??{},density=mask.userMaskDensity??1;
  return (u,v)=>{
    const i=u-x,j=v-y;
    const level=i>=0&&j>=0&&i<width&&j<height?data[4*(i+j*width)]:mask.defaultColor??255;
    return 1-density*(1-level/255);
  };
}

function texture(layer,encode){
  const {width,height,data}=layer.imageData,x=layer.left??0,y=layer.top??0;
  if(data.length!==4*width*height)throw Error('图层不是 RGBA 像素 '+layer.name);
  const mask=layer.mask,rgba=mask&&!mask.disabled?data.slice():data;
  if(rgba!==data){
    const alpha=maskValue(mask,layer);
    for(let j=0,k=3;j<height;j++)for(let i=0;i<width;i++,k+=4)rgba[k]=Math.round(rgba[k]*alpha(x+i,y+j));
  }
  return {x,y,width,height,data:encode(width,height,rgba)};
}

function groupMask(layer,id,doc,encode){
  const alpha=maskValue(layer.mask,layer),{width,height}=doc,rgba=new Uint8ClampedArray(width*height*4);
  for(let y=0,k=3;y<height;y++)for(let x=0;x<width;x++,k+=4)rgba[k]=Math.round(255*(1-alpha(x,y)));
  return {id:'cut-'+id,name:layer.name+' · 组蒙版',mode:'normal',alphaMode:'out',alpha:1,
    image:{x:0,y:0,width,height,data:encode(width,height,rgba)}};
}

function appearance(layer,warn){
  const mode=(layer.blendMode??'normal').replaceAll(' ','-');
  const alpha=(layer.opacity??1)*(layer.fillOpacity??1);
  if(mode==='pass-through')return {alpha,mode:'normal',passThrough:true};
  if(mode==='linear-dodge')return {alpha,mode:'add'};
  if(Object.hasOwn(colorModes,mode))return {alpha,mode};
  warn('无法对应的混合方式 '+mode+'，按正常叠放处理');return {alpha,mode:'normal'};
}

// Clipping layers affect only the immediately preceding base. Isolate the
// chain so alpha-atop never adopts coverage from the entire illustration.
function clipped(layers){
  const result=[];
  for(let i=0;i<layers.length;){
    const base=layers[i++];
    if(base.clip)throw Error('剪贴层找不到底层 '+base.name);
    if(!layers[i]?.clip){result.push(base);continue;}
    const group={id:'clip-'+base.id,name:base.name+' · 剪贴组',mode:base.mode,alpha:base.alpha,
      hidden:base.hidden,children:[{...base,mode:'normal',alpha:1,hidden:false}]};
    while(layers[i]?.clip)group.children.push({...layers[i++],alphaMode:'atop'});
    result.push(group);
  }
  return result;
}

export function psdImages(doc,encode=png){
  if(!doc.children?.length)throw Error('请提供保留图层的 PSD');
  const warnings=[],seen=new Set();
  function read(layer,parent){
    const name=layer.name?.trim()||'未命名图层',warn=s=>warnings.push(name+' · '+s);
    const stable=Number.isSafeInteger(layer.id)&&layer.id>0;
    const id=stable?'psd-'+layer.id:parent+'-name-'+encodeURIComponent(name).replace(/[()']/g,ch=>'%'+ch.charCodeAt(0).toString(16));
    if(seen.has(id))throw Error('PSD 图层编号重复或缺少编号且同组重名 '+name);
    seen.add(id);
    if(!stable)warn('没有稳定编号，暂按父组和名称匹配');
    if(layer.effects)warn('图层效果未合成，请在原稿中栅格化效果');
    if(layer.text||layer.placedLayer)warn('只取已保存的外观，不包含文字或智能对象编辑结构');
    const shape=psdShape(layer);
    if(!shape&&(layer.vectorMask||layer.realMask||layer.mask?.userMaskFeather))warn('复杂矢量、复合或羽化蒙版需核对外观');
    const node={id,name,hidden:!!layer.hidden,clip:!!layer.clipping,...appearance(layer,warn)};
    if(layer.children){
      node.children=clipped(layer.children.map(c=>read(c,id)));
      if(layer.mask&&!layer.mask.disabled)node.children.push(groupMask(layer,id,doc,encode));
      if(node.passThrough&&(node.alpha!==1||node.children.some(c=>c.alphaMode)))warn('穿透组含透明度或蒙版，将隔离后合成');
    }else if(shape){
      node.shape=shape;
    }else if(!layer.adjustment&&layer.imageData?.width&&layer.imageData?.height){
      node.image=texture(layer,encode);
      if(layer.mask&&!layer.mask.disabled)warn('像素蒙版已合入此部件透明度');
    }else{
      node.children=[];warn('调整层、空层或缺少像素，保留空组占位');
    }
    return node;
  }
  const layers=clipped(doc.children.map(c=>read(c,'psd')));
  return {width:doc.width,height:doc.height,layers,warnings};
}

export async function readPsdLayers(file,decoder){
  const buffer=await file.arrayBuffer(),header=new DataView(buffer);
  if(buffer.byteLength<26||header.getUint32(0)!==0x38425053||header.getUint16(4)!==1)
    throw Error('请选择 Photoshop PSD 分层文档，暂不支持 PSB');
  if(header.getUint16(22)!==8||header.getUint16(24)!==3)throw Error('请先将副本转换为每通道 8 位的 RGB 文档');
  const doc=decoder.readPsd(buffer,{useImageData:true,skipCompositeImageData:true,skipThumbnail:true,skipLinkedFilesData:true});
  return psdImages(doc);
}
