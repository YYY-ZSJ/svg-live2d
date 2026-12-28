"""核对未切片动态轮廓写入的实际画布边缘，仅在隔离的测试页面读回像素。"""
from test_batch_browser import INIT


EDGES = """([frames,fps])=>{
  const ctx=CanvasRenderingContext2D.prototype,gl=WebGL2RenderingContext.prototype;
  const clear=ctx.clearRect,upload=gl.texSubImage2D,pending=new WeakMap();
  let pages=0,tiles=0,bytes=0,maximum=0,checked=0,visible=0;
  function inspect(canvas,[x,y,w,h]){
    const {data}=canvas.getContext('2d').getImageData(x,y,w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const alpha=data[(j*w+i)*4+3];
      if(alpha)visible++;
      if(i<2||i>=w-2||j<2||j>=h-2){
        maximum=Math.max(maximum,alpha);checked++;
      }
    }
    tiles++;
  }
  ctx.clearRect=function(...args){
    if(!pending.has(this.canvas))pending.set(this.canvas,[]);
    pending.get(this.canvas).push(args);
    return clear.apply(this,args);
  };
  gl.texSubImage2D=function(...args){
    const source=args.at(-1),regions=pending.get(source);
    if(regions){
      for(const region of regions)inspect(source,region);
      pages++;bytes+=source.width*source.height*4;pending.delete(source);
    }
    return upload.apply(this,args);
  };
  try{
    for(let i=0;i<frames;i++){
      const before=bytes,{stats,errors}=frame(i?1/fps:0,'');
      if(errors.length)throw Error(errors.join(','));
      if(stats.eyeUploadBytes!==bytes-before)throw Error('动态材质上传字节不符 '+i);
    }
    return {pages,tiles,bytes,maximum,checked,visible};
  }finally{
    ctx.clearRect=clear;gl.texSubImage2D=upload;
  }
}"""


def verify_edges(browser, html, size, count, frames, fps):
    page = browser.new_page(viewport=dict(width=size[0],height=size[1]),offline=True)
    try:
        page.goto(html.resolve().as_uri())
        page.wait_for_function('!!window.svgLive2D')
        page.evaluate(INIT,count)
        data=page.evaluate(EDGES,[frames,fps])
        assert not page.evaluate('done()')
        assert data['checked'] and data['visible'] and data['maximum']==0, data
        return dict(count=count,frames=frames,fps=fps,**data)
    finally:
        page.close()
