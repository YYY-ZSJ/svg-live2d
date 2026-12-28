"""真实 WebGL2 下交错切换显隐、透明度、颜色、绘序、裁剪和 16/32 位索引。"""
import argparse
import json
import tempfile
from pathlib import Path

from benchmark_batch import build_sdk, FLAGS, sync_playwright


CHECK = """async ()=>{
  document.getElementById('toggle').click();svgLive2D.actors.splice(0).forEach(a=>a.dispose());
  const {webglBatch}=await import('studio/batch-webgl.mjs');
  const canvas=document.createElement('canvas'),white=document.createElement('canvas');
  canvas.width=256;canvas.height=64;white.width=white.height=1;
  const ctx=white.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1,1);
  const gl=canvas.getContext('webgl2',{antialias:false,premultipliedAlpha:true});
  function grid(cols,rows){
    const positions=[],indices=[],uv=[];
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=positions.length;
      for(const [dx,dy] of [[0,0],[1,0],[1,1],[0,1]]){
        positions.push([(x+dx)*128/cols,(y+dy)*64/rows]);uv.push([.5,.5]);
      }
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    return {page:0,positions,indices,uv};
  }
  const a=grid(128,64),b=grid(1,1),layers=[a,b];
  const gpu=webglBatch(gl,{layers,pages:[white],tinted:true},'nearest');
  const red=[1,0,0,0,0,0,1],blue=[0,0,1,0,0,0,1],green=[0,1,0,0,0,0,1];
  const draw=(layer,color,alpha=1,actor=0,end=128)=>{
    const x=actor*128;
    gpu.draw(actor,layer,[1,0,0,1,x,0],layer.positions,[x,0,x+end,64],color,alpha);
  };
  const report=[];
  function frame(count,paint,expected,extra){
    gpu.begin(count,extra);paint();
    const stats=gpu.finish(),pixels=new Uint8Array(256*4);
    gl.readPixels(0,32,256,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    const err=gl.getError();
    if(err!==gl.NO_ERROR)throw Error('GL '+err);
    const check=[[12,32,69,127],[128,157,231,255]];
    for(let i=0;i<2;i++)for(const x of check[i]){
      const want=expected(x,i);
      for(let j=0;j<4;j++)if(Math.abs(want[j]-pixels[x*4+j])>1)
        throw Error('帧 '+report.length+' / 像素 '+x+' · '+want+' vs '+pixels.slice(x*4,x*4+4));
    }
    report.push(stats);return stats;
  }
  const none=[0,0,0,0],r=[255,0,0,255],g=[0,255,0,255],v=[0,0,255,255];
  const left=color=>(x,i)=>i?none:color;
  const one=frame(1,()=>{draw(a,red);draw(b,blue,.5)},left([127,0,128,255]));
  const alpha=frame(1,()=>{draw(a,red);draw(b,blue,.25)},left([191,0,64,255]));
  if(alpha.uploadBytes!==alpha.vertices*12||alpha.uploadBytes>=alpha.fullVertexBytes)throw Error('透明度改变时重复上传外观或索引');
  frame(1,()=>{draw(b,blue);draw(a,red,1,0,64)},(x,i)=>i?none:x<64?r:v);
  frame(1,()=>draw(a,green),left(g));
  const two=frame(2,()=>{draw(a,red);draw(b,green);draw(a,blue,1,1);draw(b,green,1,1,64)},(x,i)=>!i||x<192?g:v);
  frame(2,()=>{draw(a,green,1,1);draw(b,blue)},(x,i)=>i?g:v);
  frame(1,()=>draw(b,blue),left(v));
  frame(0,()=>{},()=>none);
  frame(1,()=>draw(a,red),left(r));
  if(one.bufferBytes!==one.fullVertexBytes+one.triangles*3*2 ||
    two.bufferBytes!==two.fullVertexBytes+two.triangles*3*4)throw Error('索引位宽不匹配');
  const dense={...grid(128,64),sourceLayer:b},small={...grid(2,3),sourceLayer:b};
  const size=layer=>({vertices:layer.positions.length,indices:layer.indices.length});
  frame(1,()=>{draw(a,red);draw(dense,green)},left(g),size(dense));
  frame(2,()=>{draw(small,blue);draw(dense,green,1,1)},(x,i)=>i?g:v,
    {vertices:size(small).vertices+size(dense).vertices,indices:size(small).indices+size(dense).indices});
  frame(2,()=>{draw(b,green);draw(dense,red,1,1)},(x,i)=>i?r:g,size(dense));
  frame(1,()=>draw(small,blue),left(v),size(small));
  // A dynamic stream can reuse the very same object with new topology.
  const saved=small.indices.splice(0,small.indices.length,...small.indices.slice(0,6));
  frame(1,()=>draw(small,blue),()=>none,size(small));
  small.indices.splice(0,small.indices.length,...saved);
  frame(1,()=>draw(small,blue),left(v),size(small));
  frame(1,()=>draw(b,green),left(g));
  gpu.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext();
  return report;
}"""


def run(out):
    out.parent.mkdir(parents=True,exist_ok=True)
    cases=[]
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        html,_=build_sdk(Path(tmp),'sleeve')
        for software in [False,True]:
            flags=FLAGS if software else [f for f in FLAGS if f!='--disable-gpu']
            with api.chromium.launch(channel='chrome',args=flags) as browser:
                page=browser.new_page()
                page.goto(html.as_uri())
                page.wait_for_function('!!window.svgLive2D')
                frames=page.evaluate(CHECK)
                cases.append(dict(version=browser.version,software=software,frames=frames))
                print(software,len(frames),frames[0]['vertices'],frames[4]['vertices'],frames[1]['uploadBytes'],flush=True)
    out.write_text(json.dumps(cases,indent=2),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    run(parser.parse_args().output)
