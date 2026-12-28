import {element} from './svg-dom.mjs';

export const referenceColors={hair:'#176aaa',face:'#b84f16',skin:'#008557',clothing:'#be167c',accessory:'#ab6600',background:'#6f49bd'};

// Reference artwork is kept outside the model, history and recognition inputs.
export async function referenceArtwork(ref,picture,sourceSha256) {
  if(!sourceSha256||ref?.sourceSha256!==sourceSha256)throw Error('参考记录与当前工程原稿 SHA-256 不同');
  if(!Array.isArray(ref.rasterSize)||ref.rasterSize.length!==2||!ref.samples||typeof ref.rgbSha256!=='string')
    throw Error('需要包含画幅、材料点和 RGB 摘要的参考记录');
  const [w,h]=ref.rasterSize,bitmap=await createImageBitmap(picture);
  let rgb;
  try{
    if(bitmap.width!==w||bitmap.height!==h)throw Error('PNG 与参考相机尺寸不同');
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,0,0);
    const rgba=ctx.getImageData(0,0,w,h).data;rgb=new Uint8Array(w*h*3);
    for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}
  }finally{bitmap.close();}
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',rgb)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==ref.rgbSha256)throw Error('PNG 像素与预登记 RGB 摘要不同');
  const image=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(picture);
  });
  function position(p){
    if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>=w||p[1]<0||p[1]>=h)
      throw Error('参考点超出登记画幅');
    return p;
  }
  const svg=element('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h});
  svg.append(element('image',{href:image,width:w,height:h}));
  const dot=(g,p,r,color,caption)=>{
    const [x,y]=position(p),n=element('circle',{cx:x,cy:y,r,fill:color,stroke:'white','stroke-width':1});
    const title=element('title');title.textContent=caption+' ('+x+', '+y+')';n.append(title);g.append(n);
  };
  for(const [kind,points] of Object.entries(ref.samples)){
    if(!Object.hasOwn(referenceColors,kind)||!Array.isArray(points))throw Error('未知的参考材质或点列表');
    const g=element('g',{'data-review-layer':kind});svg.append(g);
    for(const p of points)dot(g,p,3,referenceColors[kind],kind);
  }
  const motion=element('g',{'data-review-layer':'motion'});svg.append(motion);
  if(ref.motion){
    const [x1,y1]=position(ref.motion.root),[x2,y2]=position(ref.motion.tip),[l,t,r,b]=ref.motion.roi??[];
    if(![l,t,r,b].every(Number.isFinite)||l<0||t<0||r>w||b>h||r<=l||b<=t)throw Error('动作框超出登记画幅');
    motion.append(element('rect',{x:l,y:t,width:r-l,height:b-t,fill:'none',stroke:'#e43155','stroke-dasharray':'5 3'}),
      element('line',{x1,y1,x2,y2,stroke:'#e43155','stroke-width':2}));
    dot(motion,[x1,y1],4,'#e43155','动作根');dot(motion,[x2,y2],3,'#f28035','动作端');
  }
  const unknown=element('g',{'data-review-layer':'unknown'});svg.append(unknown);
  for(const p of ref.excludedAmbiguousPoints??[])dot(unknown,p,4,'#454545','歧义，未评分');
  return svg;
}

export function mountReferenceView(host,assessment,model,saveAs,notify) {
  const box=document.createElement('details');
  box.innerHTML='<summary>原画参考点复核</summary><button data-import>打开参考 JSON 与原图 PNG</button><input type="file" accept=".json,.png" multiple hidden><label>显示范围<select></select></label><button data-export disabled>导出当前标注 SVG</button><div data-image></div><output></output>';
  host.append(box);
  const f=s=>box.querySelector(s),input=f('input'),select=f('select'),save=f('[data-export]'),area=f('[data-image]'),status=f('output');
  const names={all:'全部标注',hair:'头发',face:'脸',skin:'裸露皮肤',clothing:'衣物',accessory:'饰品',background:'背景',motion:'动作',unknown:'歧义'};
  let openSource;
  function filter(){for(const g of area.querySelectorAll('[data-review-layer]'))g.style.display=select.value==='all'||g.dataset.reviewLayer===select.value?'':'none';}
  f('[data-import]').onclick=()=>input.click();
  input.onchange=async()=>{
    try{
      const files=Array.from(input.files),ref=files.find(f=>f.name.endsWith('.json')),png=files.find(f=>f.name.endsWith('.png'));
      if(!ref||!png||files.length!==2)throw Error('请同时选择 reference.json 和对应的 original.png');
      const data=JSON.parse(await ref.text()),svg=await assessment.referenceView(data,png);
      if(data.sourceSha256!==model().source.sha256)throw Error('已切换工程，请重新选择当前原稿的记录');
      openSource=data.sourceSha256;
      area.replaceChildren(svg);svg.style.maxWidth='100%';svg.style.height='auto';
      select.replaceChildren(...['all',...Object.keys(data.samples),'motion','unknown'].map(k=>new Option(names[k],k)));
      status.textContent=Object.values(data.samples).reduce((n,pts)=>n+pts.length,0)+' 个原画参考点';save.disabled=false;filter();
    }catch(e){notify(e.message);}finally{input.value='';}
  };
  select.onchange=filter;
  save.onclick=()=>{
    const artwork=area.firstElementChild.cloneNode(true);artwork.removeAttribute('style');
    saveAs('reference-'+select.value+'.svg',new XMLSerializer().serializeToString(artwork),'image/svg+xml');
  };
  return ()=>{
    if(openSource&&openSource!==model().source.sha256){
      openSource=null;area.replaceChildren();select.replaceChildren();status.textContent='';save.disabled=true;
    }
  };
}
