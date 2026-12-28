import {at} from './geometry.mjs';
import {mountDrawing} from './runtime.mjs';

// PSD planes can span the canvas even for a single painted eyelash.
// Inspect unscaled alpha, in strips, before choosing a thumbnail crop.
function inkExtent(image){
  const w=image.naturalWidth,h=image.naturalHeight;
  const strip=document.createElement('canvas');
  strip.width=w;
  strip.height=Math.min(64,h);
  const ctx=strip.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('浏览器无法按原尺寸核对图层');
  let left=w,top=h,right=0,bottom=0,opaque=true;
  for(let y=0;y<h;y+=strip.height){
    const rows=Math.min(strip.height,h-y);
    ctx.clearRect(0,0,w,rows);
    ctx.drawImage(image,0,y,w,rows,0,0,w,rows);
    const {data}=ctx.getImageData(0,0,w,rows);
    for(let j=0,k=3;j<rows;j++)for(let x=0;x<w;x++,k+=4){
      if(data[k]!==255)opaque=false;
      if(!data[k])continue;
      left=Math.min(left,x);right=Math.max(right,x+1);
      top=Math.min(top,y+j);bottom=y+j+1;
    }
  }
  strip.width=strip.height=0;
  return {crop:right?[left,top,right-left,bottom-top]:null,opaque};
}

function rootBox({node:[,attrs],matrix},image,[x,y,w,h]){
  if(!matrix||attrs.preserveAspectRatio!=='none')return null;
  const scaleX=attrs.width/image.naturalWidth,scaleY=attrs.height/image.naturalHeight;
  const world=(i,j)=>at(matrix,[Number(attrs.x??0)+i*scaleX,Number(attrs.y??0)+j*scaleY]);
  const points=[world(x,y),world(x+w,y),world(x,y+h),world(x+w,y+h)];
  if(points.some(p=>!p.every(Number.isFinite)))return null;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

function tile(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;canvas.className='grid';
  return canvas;
}

function fit(ctx,[x,y,w,h]){
  const {width,height}=ctx.canvas,scale=Math.min((width-16)/w,(height-16)/h);
  ctx.translate(width/2,height/2);ctx.scale(scale,scale);ctx.translate(-x-w/2,-y-h/2);
}

export async function psdSample(model,item,preview){
  const [tag,a]=item.node,card=preview?tile(180,128):null,ctx=card?.getContext('2d');
  if(tag==='path'){
    if(ctx&&item.bounds){
      const [x,y,u,v]=item.bounds;
      fit(ctx,[x,y,u-x,v-y]);ctx.transform(...item.matrix);
      ctx.fillStyle=a.fill;ctx.fill(new Path2D(a.d),a['fill-rule']??'nonzero');
    }
    return {card,type:'path',bounds:item.bounds};
  }
  const resource=model.resources?.[a.href];
  if(resource?.mime!=='image/png')throw Error('PSD 图层缺少原 PNG 资源 '+a.id);
  const image=new Image();
  image.src='data:image/png;base64,'+resource.data;
  await image.decode();
  const {crop,opaque}=inkExtent(image);
  if(!crop)return {card,type:'empty',bounds:null};
  if(ctx){
    fit(ctx,crop);ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,...crop,...crop);
  }
  const bounds=rootBox(item,image,crop);
  return {card,type:opaque?'solid':'alpha',bounds:bounds??item.bounds,approximate:!bounds};
}

function node(tag,host,caption,style){
  const el=document.createElement(tag);
  if(caption!=null)el.textContent=caption;
  if(style)el.className=style;
  host.append(el);
  return el;
}

function location(host,[x,y,w,h],bounds){
  if(!bounds)return;
  const [l,t,r,b]=bounds,s=Math.min(44/w,34/h);
  const frame=node('div',host,null,'map');
  frame.style.cssText=`width:${w*s}px;height:${h*s}px`;
  const mark=node('div',frame);
  mark.style.cssText=`position:absolute;left:${(l-x)*s}px;top:${(t-y)*s}px;width:${Math.max(2,(r-l)*s)}px;height:${Math.max(2,(b-t)*s)}px;background:#cf5923`;
}

function composite(host,model,caption,region){
  const box=node('section',host);
  node('h3',box,caption);
  const surface=node('div',box,null,'stage grid');
  const scene=mountDrawing(surface.attachShadow({mode:'open'}),{...model,view:region??model.view});
  scene.draw(model.pose);
}

export async function psdSheet(model,before,region,tiles){
  document.body.replaceChildren();
  const host=node('div',document.body);
  host.id='psd-sheet';
  host.style.cssText='position:absolute;top:0;left:0;width:848px;background:#f2f4f7;color:#182635';
  const root=host.attachShadow({mode:'open'});
  node('style',root,`
    :host{font:14px/1.45 system-ui,sans-serif}
    main{display:flex;gap:12px;padding:16px}
    section{flex:1;min-width:0}
    h3{padding:0 0 8px;margin:0;font-size:15px}
    .stage{height:320px}
    .grid{background:repeating-conic-gradient(#e2e6ea 0 25%,white 0 50%) 0/18px 18px}
    h4{margin:0 16px 10px}
    article{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:0 16px 16px}
    aside{position:relative;min-width:0;padding:8px;background:white;border:1px solid #d5dce3;border-radius:6px}
    canvas{display:block;width:100%;margin:6px auto}
    b,p{display:block;margin:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    b{color:#165887}p,small{margin-right:50px}small{display:block;color:#4b5d71;overflow-wrap:anywhere}
    .map{position:absolute;right:8px;bottom:10px;overflow:hidden;background:#edf1f4;outline:1px solid #95a6b5}
  `);
  const top=node('main',root);
  if(before)composite(top,before,'更新前',region);
  composite(top,model,before?'试放新稿':'静止合成',region);
  node('h4',root,'图层原料 · 独立放大，不含父组蒙版、剪贴或叠色。橙色表示原画中的位置。');
  const grid=node('article',root);
  for(const {card,number,id,label,flags,owner,box:bounds} of tiles){
    const box=node('aside',grid);
    node('b',box,`#${number}  ${id}`);
    box.append(card);
    node('p',box,label);
    node('small',box,[owner,...flags].join(' · '));
    location(box,model.view,bounds);
  }
  await document.fonts.ready;
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
}
