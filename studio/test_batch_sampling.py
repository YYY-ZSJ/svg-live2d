"""实测图集块边缘的采样越界。目标为红色，周围是不同图块的纯绿色。"""
import argparse
import json
import tempfile
from pathlib import Path
from benchmark_batch import build_sdk, FLAGS, sync_playwright

PROBE="""async()=>{
  const {webglBatch}=await import('studio/batch-webgl.mjs');
  const {border}=await import('studio/atlas-layout.mjs');
  const {maxMip}=await import('studio/batch-atlas.mjs');
  const {neutralColor}=await import('studio/material-sampler.mjs');
  const canvas=document.createElement('canvas'),size=160,sheetSize=192;
  canvas.width=canvas.height=size;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
  const margin=1<<maxMip,gap=margin+border*2;
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=sheetSize;
  const ctx=sheet.getContext('2d'),pixels=new Uint8Array(size*size*4);
  const positions=[[-48,-48],[48,-48],[48,48],[-48,48]];
  const results=[];
  for(const sampling of ['nearest','linear','mipmap']){
    let visible=0,worst=0,frames=0,first;
    for(let i=0;i<margin;i++){
      const x=48+i,y=48+(i*3)%margin;
      ctx.fillStyle='#00ff00';ctx.fillRect(0,0,sheetSize,sheetSize);
      ctx.clearRect(x-gap,y-gap,96+2*gap,96+2*gap);
      ctx.fillStyle='#ff0000';ctx.fillRect(x+margin,y+margin,96-2*margin,96-2*margin);
      const uv=positions.map(([u,v])=>[(u+48+x)/sheetSize,(v+48+y)/sheetSize]);
      const layer={page:0,positions,uv,indices:[0,1,2,0,2,3]};
      const gpu=webglBatch(gl,{pages:[sheet],layers:[layer],tinted:false,bytes:sheetSize**2*4},sampling);
      for(const span of [1,1.8,2.2,2.6,3,4,5,6,7,8,9,10,11,12,13,16,24,32,48,64,96,128,192,256]){
        for(const angle of [0,.63,1.21,2.45]){
          const a=Math.cos(angle)/span,b=Math.sin(angle)/span;
          const m=[a,b,-Math.sin(angle),Math.cos(angle),80.06+i*.13,80.18+i*.18];
          gpu.begin(1);
          gpu.draw(0,layer,m,positions,[0,0,size,size],neutralColor,1);
          gpu.finish();
          gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL '+sampling);
          frames++;
          for(let j=0;j<pixels.length;j+=4){
            if(pixels[j])visible++;
            if(pixels[j+1])first??={i,angle,span};
            worst=Math.max(worst,pixels[j+1]);
          }
        }
      }
      gpu.dispose();
    }
    results.push({sampling,visible,worst,frames,first});
  }
  return results;
}"""


SOLID = """async()=>{
  const {webglBatch}=await import('studio/batch-webgl.mjs');
  const {solidInteriors}=await import('studio/batch-solid.mjs');
  const {neutralColor}=await import('studio/material-sampler.mjs');
  const {maxMip}=await import('studio/batch-atlas.mjs');
  const sheetSize=192,side=144,half=side/2,size=176;
  const region={x:25,y:23,width:side,height:side};
  const positions=[[-half,-half],[half,-half],[half,half],[-half,half]];
  const uv=positions.map(([x,y])=>[(x+half+region.x)/sheetSize,(y+half+region.y)/sheetSize]);
  const layers=[0,1,2].map(page=>({page,region,positions,uv,indices:[0,1,2,0,2,3]}));
  function sheet(color){
    const c=document.createElement('canvas');c.width=c.height=sheetSize;
    const ctx=c.getContext('2d'),edge=1<<maxMip;
    ctx.fillStyle='#06b92e';ctx.fillRect(0,0,sheetSize,sheetSize);
    ctx.clearRect(region.x-4,region.y-4,side+8,side+8);
    ctx.fillStyle=color;ctx.fillRect(region.x+edge,region.y+edge,side-2*edge,side-2*edge);
    return c;
  }
  const a=sheet('#ea617e'),b=sheet('#809bee'),c=sheet('#ff3311');
  const bitmap=await createImageBitmap(b);
  const pages=[a,bitmap,c],atlas={pages,layers,tinted:false,bytes:3*sheetSize**2*4};
  const ctx=c.getContext('2d');
  ctx.clearRect(91,93,1,1);
  const picked=()=>solidInteriors(atlas,maxMip).map(Boolean).join();
  const expected='true,true,false';
  if(picked()!==expected)throw Error('遗漏单像素孔洞');
  ctx.fillStyle='#fe3311';ctx.fillRect(91,93,1,1);
  if(picked()!==expected)throw Error('遗漏单级色差');
  ctx.fillStyle='#ff3311';ctx.fillRect(91,93,1,1);
  ctx.clearRect(115,73,1,72);ctx.fillStyle='#ff331180';ctx.fillRect(115,73,1,72);
  if(picked()!==expected)throw Error('遗漏半透明细线');
  function renderer(enabled){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const gl=canvas.getContext('webgl2',{antialias:true,premultipliedAlpha:true});
    const items=enabled?layers:layers.map(({region,...other})=>other);
    const gpu=webglBatch(gl,{...atlas,layers:items},'mipmap');
    const pixels=new Uint8Array(size*size*4),clip=[0,0,size,size];
    return {release:gpu.dispose,read:(index,m)=>{
      gpu.begin(1);gpu.open(clip);
      gpu.draw(0,items[index],m,positions,clip,neutralColor,1);
      gpu.close({mode:'normal',actor:true},1);gpu.finish();
      gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if(gl.getError())throw Error('实色回归绘制失败');
      return pixels;
    }};
  }
  const fast=renderer(true),full=renderer(false);
  let max=0,visible=0,different=0,frames=0;
  for(const scale of [.7,1,1.8,2.2,3,5,7,8,9,10.1,11.9,12,16,32,96]){
    for(const angle of [0,.78,1.51,2.2]){
      const co=Math.cos(angle),si=Math.sin(angle);
      const m=[co/scale,si/scale,-si,co,88.425,87.835];
      for(const i of [0,1,2]){
        const a=fast.read(i,m),b=full.read(i,m);
        for(let j=0;j<a.length;j++){
          max=Math.max(max,Math.abs(a[j]-b[j]));
          if(a[j]!==b[j])different++;
          if(a[j])visible++;
        }
        frames++;
      }
    }
  }
  fast.release();full.release();bitmap.close();
  return {max,visible,different,frames};
}"""


MIRROR = """async()=>{
  const {webglBatch}=await import('studio/batch-webgl.mjs');
  const {neutralColor}=await import('studio/material-sampler.mjs');
  const canvas=document.createElement('canvas'),sheet=document.createElement('canvas'),size=128;
  canvas.width=canvas.height=sheet.width=sheet.height=size;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:true});
  const ctx=sheet.getContext('2d'),positions=[[-64,-64],[64,-64],[64,64],[-64,64]];
  const uv=positions.map(([x,y])=>[x/size+.5,y/size+.5]);
  const layer={page:0,positions,uv,indices:[0,1,2,0,2,3]};
  const art=ctx.createImageData(size,size);
  for(let y=16;y<112;y++)for(let x=16;x<112;x++){
    if((3*x+2*y)%23<10)art.data.set([230,40,25,255],(y*size+x)*4);
    else if((x+5*y)%17<6)art.data.set([10,190,240,128],(y*size+x)*4);
  }
  ctx.putImageData(art,0,0);
  const gpu=webglBatch(gl,{pages:[sheet],layers:[layer],tinted:false,bytes:size**2*4},'mipmap');
  let max=0,over=0,visible=0,different=0,pairs=0;
  function draw(matrix){
    const pixels=new Uint8Array(size*size*4);
    gpu.begin(1);gpu.draw(0,layer,matrix,positions,[0,0,size,size],neutralColor,1);gpu.finish();
    gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL mirror');
    return pixels;
  }
  for(const s of [.5,.25,.125])for(const shear of [-.5,0,.25])for(const offset of [0,.25,.5,.75]){
    const a=draw([s,0,shear*s,s,64+offset,64]);
    const b=draw([-s,0,-shear*s,s,64-offset,64]);
    pairs++;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const p=(y*size+x)*4,q=(y*size+size-1-x)*4;
      if(a[p+3]||b[q+3])visible++;
      let delta=0;
      for(let j=0;j<4;j++)delta=Math.max(delta,Math.abs(a[p+j]-b[q+j]));
      if(delta>0)different++;
      if(delta>1)over++;
      max=Math.max(max,delta);
    }
  }
  gpu.dispose();
  return {max,over,different,visible,pairs};
}"""


def run(output,software):
    flags=FLAGS if software else [f for f in FLAGS if f!='--disable-gpu']
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api:
        html,_=build_sdk(Path(tmp),'sleeve')
        with api.chromium.launch(channel='chrome',args=flags) as browser:
            page=browser.new_page()
            page.goto(html.as_uri())
            page.wait_for_function('!!window.svgLive2D')
            data=page.evaluate(PROBE)
            solid=page.evaluate(SOLID)
            mirror=page.evaluate(MIRROR)
            print(data,solid,mirror,flush=True)
            output.parent.mkdir(exist_ok=True,parents=True)
            output.write_text(json.dumps(dict(chrome=browser.version,software=software,cases=data,solid=solid,mirror=mirror),indent=2)+'\n',
                              encoding='utf8',newline='\n')
            assert all(row['visible'] and not row['worst'] for row in data),data
            assert solid['visible'] and not solid['different'] and solid['max'] == 0,solid
            assert mirror['visible'] and not mirror['over'] and mirror['max'] <= 1,mirror


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    run(args.output,args.software)
