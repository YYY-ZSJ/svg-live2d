"""合批与逐个角色独立绘制比较，不共享离屏图层、遮罩数组和分组逻辑。"""
import argparse
import json
import tempfile
from pathlib import Path

from benchmark_batch import build_sdk, FLAGS, sync_playwright

TEST = """async ({name,sampling})=>{
  const {model,actors,createBatch,gridCell}=svgLive2D;
  const limits={pages:576,shade:352,sleeve:424};
  const variable=['turn','cross'].includes(name),multi=name in limits,mixed=multi||name==='gate'||variable;
  document.getElementById('toggle').click();actors.splice(0).forEach(a=>a.dispose());
  document.body.replaceChildren();
  const hosts=[];
  async function stage(){
    const host=document.createElement('div');
    host.style.cssText='position:fixed;inset:0';
    document.body.append(host);hosts.push(host);
    return createBatch(model,{host,scale:2,sampling,atlasSize:limits[name]??4096});
  }
  const batch=await stage(),single=await stage(),gl=batch.canvas.getContext('webgl2');
  const fail=s=>{throw Error(name+' '+s);};
  function pixels(stage){
    const ctx=stage.canvas.getContext('webgl2'),{width,height}=stage.stats,rgba=new Uint8Array(width*height*4);
    ctx.readPixels(0,0,width,height,ctx.RGBA,ctx.UNSIGNED_BYTE,rgba);
    if(ctx.getError()!==ctx.NO_ERROR)fail('WebGL 错误');
    return rgba;
  }
  function actor(stage,rect,i){
    const a=stage.add({rect});
    a.update(.135+i*.413%model.animation.duration);
    return a;
  }
  function compare(rects,expectedBatches){
    const actors=rects.map((box,i)=>actor(batch,box,i)),stats=batch.render(),result=pixels(batch);
    const expected=new Uint8Array(result.length);
    let one,independent=0;
    for(const [i,box] of rects.entries()){
      const a=actor(single,box,i);
      one=single.render().drawCalls;independent+=one;
      const layer=pixels(single);
      for(let j=0;j<layer.length;j+=4){
        if(!layer[j+3])continue;
        const transparency=1-layer[j+3]/255;
        for(let k=j;k<j+4;k++)expected[k]=Math.min(255,Math.round(layer[k]+transparency*expected[k]));
      }
      a.dispose();
    }
    let max=0,visible=0;
    for(let j=0;j<result.length;j++){
      max=Math.max(max,Math.abs(result[j]-expected[j]));
      if(result[j])visible++;
    }
    if(!visible||max>1)fail(JSON.stringify({count:actors.length,max,visible}));
    if(multi&&stats.atlasPages<2)fail('测试需要多页纹理');
    if(variable&&expectedBatches===2&&independent!==stats.drawCalls)fail('相交窗口未独立绘制');
    if(!variable&&expectedBatches && one*expectedBatches!==stats.drawCalls)
      fail(JSON.stringify({one,expectedBatches,drawCalls:stats.drawCalls}));
    actors.forEach(a=>a.dispose());
    const idle=batch.render();
    if(idle.count||idle.drawCalls||pixels(batch).some(Boolean))fail('删除后有残影');
    return {count:actors.length,drawCalls:stats.drawCalls,atlasPages:stats.atlasPages,one,independent,max,visible};
  }
  const grid=n=>Array.from({length:n},(_,i)=>gridCell(i,n));
  async function fallback(){
    const proto=WebGL2RenderingContext.prototype,get=proto.getParameter;
    let batch;
    try{
      // Simulate a device with space for two actor slices but not the separate paints.
      proto.getParameter=function(key){return key===this.MAX_ARRAY_TEXTURE_LAYERS?2:get.call(this,key)};
      batch=await stage();
    }finally{proto.getParameter=get;}
    const gl=batch.canvas.getContext('webgl2');
    const moved=[],copy=gl.copyTexSubImage3D.bind(gl);
    let copied=0;
    gl.copyTexSubImage3D=(...args)=>{moved.push(args[4]);copied+=args[7]*args[8]*4;return copy(...args);};
    const pair=grid(2).map((box,i)=>actor(batch,box,i));
    const loaded=batch.render();
    if(moved.join()!=='0,1'||!copied||loaded.eyeUploadBytes!==copied)fail('初始贴图缺层或上传字节错误');
    gl.activeTexture(gl.TEXTURE1);
    const staging=gl.getParameter(gl.TEXTURE_BINDING_2D),slices=gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
    if(!staging||!slices||gl.getParameter(gl.READ_FRAMEBUFFER_BINDING))fail('动态纹理或帧缓冲绑定错误');
    const still=batch.render();
    if(moved.length!==2||still.eyeUploadBytes)fail('静止时重新上传眼部');
    pair[1].update(.512);const partial=batch.render();
    if(moved.join()!=='0,1,1'||partial.eyeUploadBytes*2!==loaded.eyeUploadBytes)fail('未按实例增量上传眼部');
    pair.forEach(a=>a.dispose());
    const idle=batch.render();
    if(gl.isTexture(staging)||gl.isTexture(slices)||loaded.textures-idle.textures!==2||
       loaded.textureBytes<=idle.textureBytes)fail('动态贴图未释放或统计错误');
    gl.copyTexSubImage3D=copy;
    batch.dispose();
  }
  let updates;
  if(name==='eyes'){
    await fallback();
    const uploads=[],original=gl.texSubImage2D.bind(gl);
    gl.texSubImage2D=(...args)=>{uploads.push([args[3],args[4],args[5]]);return original(...args);};
    const pair=grid(2).map((box,i)=>actor(batch,box,i));
    const initial=batch.render();
    if(!initial.sharedEyes||!initial.eyeUploadBytes||uploads.length!==2)fail('没有共享眼部材质');
    gl.activeTexture(gl.TEXTURE1);
    const array=gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE4);
    const table=gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.activeTexture(gl.TEXTURE0);
    if(!array||!table||gl.getParameter(gl.READ_FRAMEBUFFER_BINDING))fail('共享眼部纹理未绑定');
    const still=batch.render();
    if(uploads.length!==2||still.eyeUploadBytes!==0)fail('静止时重传眼部');
    pair[1].update(.512);
    const partial=batch.render();
    if(uploads.length!==3||uploads[2][0]!==uploads[1][0]+1||uploads[2][2]!==1||
       partial.eyeUploadBytes*2!==initial.eyeUploadBytes)fail('未只更新第二个角色');
    gl.texSubImage2D=original;
    pair.forEach(a=>a.dispose());
    const idle=batch.render();
    if(gl.isTexture(table)||gl.isTexture(array)||initial.textures-idle.textures!==2||
       initial.textureBytes<=idle.textureBytes)fail('未释放共享眼部纹理');
    updates=[initial,still,partial,idle].map(s=>s.eyeUploadBytes);
  }
  const rows=[compare(grid(1),1),compare(grid(4),mixed?null:1),
    compare([[0,0,.69,1],[.28,.1,.69,.9]],2),
    compare([[-.1,0,.56,.85],[.1,.05,.6,.8],[.7,.1,.3,.8],[.49,.5,.5,.5]])];
  if(name!=='gate'){
    rows.push(compare(grid(30)),compare(grid(33)));
    const separate=variable?rows[4].independent:rows[4].one*30;
    if(rows[4].drawCalls>=separate||name!=='sleeve'&&rows[5].drawCalls<=rows[5].one)fail('未合批或超过容量');
    if(['shade','sleeve'].includes(name)&&rows[4].drawCalls!==rows[4].one)fail('同一绘序的多页图集仍在反复切换');
    if(name==='resource'&&rows[4].drawCalls!==rows[4].one)fail('同页的十种正反遮罩没有合批');
  }
  hosts.forEach(h=>h.style.inset='0 0 21px 11px');
  const a=actor(batch,[0,0,.55,.6],1),b=actor(batch,[.5,0,.5,1],2);
  const overlap=batch.render().drawCalls;
  a.place([0,0,.5,.6]);
  const adjacent=batch.render().drawCalls,old=pixels(batch);
  if(!mixed&&adjacent*2!==overlap)fail('移动后未重新分组');
  const ext=gl.getExtension('WEBGL_lose_context');
  const once=type=>new Promise(resolve=>batch.canvas.addEventListener(type,resolve,{once:true}));
  const lost=once('webglcontextlost');ext.loseContext();await lost;
  if(!batch.render().contextLost)fail('丢失上下文时仍在绘制');
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const resumed=once('webglcontextrestored');ext.restoreContext();await resumed;
  batch.render();
  if(!pixels(batch).every((x,i)=>x===old[i]))fail('恢复时画面变化');
  const {width,height}=batch.stats;
  batch.dispose();single.dispose();
  if(hosts.some(h=>h.childElementCount))fail('画布未释放');
  return {name,sampling,restored:true,width,height,adjacent,overlap,updates,rows};
}"""


def run(path, software):
    flags = FLAGS if software else [f for f in FLAGS if f != '--disable-gpu']
    results = []
    with sync_playwright() as api, api.chromium.launch(channel='chrome',args=flags) as browser, tempfile.TemporaryDirectory() as tmp:
        packs = {}
        for name in ['cut','veil','gate','window','ratio','warped','eyes','trails','resource','pages','turn','shade','sleeve']:
            key = 'resource' if name=='pages' else name
            if key not in packs:
                packs[key],_ = build_sdk(Path(tmp), key)
            html = packs[key]
            page = browser.new_page(viewport={'width':397,'height':253}, device_scale_factor=1.5 if name=='veil' else 1)
            page.goto(html.as_uri())
            page.wait_for_function('!!window.svgLive2D')
            for sampling in (('mipmap','linear','nearest') if name=='eyes' else ('mipmap',)):
                if sampling!='mipmap':
                    page.reload()
                    page.wait_for_function('!!window.svgLive2D')
                result = page.evaluate(TEST, dict(name=name,sampling=sampling))
                results.append(result)
                print(name, sampling, [(r['count'],r['drawCalls'],r['max']) for r in result['rows']], flush=True)
            page.close()
        path.parent.mkdir(exist_ok=True,parents=True)
        path.write_text(json.dumps(dict(chrome=browser.version,software=software,cases=results),indent=2),encoding='utf8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path',type=Path)
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    run(args.path,args.software)
