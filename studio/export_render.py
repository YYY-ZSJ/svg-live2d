"""Pull the next frame only after the current one has been consumed locally."""
import base64
from contextlib import closing,suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import Error as BrowserError


# Sending small captures as strings is cheaper than staging a browser file.
# The limit is in Base64 characters, before decoding or allocating a file.
FILE_FRAME_CHARS=1024*1024


def _stage_png(field,encoded):
    # Only the trusted player receives a detached input. Materialize its Blob
    # before returning, so no file survives a yield, cancellation or retry.
    with TemporaryDirectory(prefix='studio-frame-') as folder:
        path=Path(folder)/'frame.png'
        with path.open('xb') as stream:stream.write(base64.b64decode(encoded,validate=True))
        field.set_input_files(path)
        field.evaluate("""async field=>{
          const file=field.files[0];
          field.value='';
          field.png=new Blob([await file.arrayBuffer()],{type:'image/png'});
        }""")


# A synchronous Playwright binding cannot drive another tab in the same browser.
# Ack each outstanding image after rasterization or delivery to the encoder.
START_RENDER="""({options,display,stream,report,visual})=>{
  let wake,ack;
  const queue=[],control=new AbortController();
  options.signal=control.signal;
  function post(data,pending){
    if(data.frame&&queue.at(-1)?.data.frame)queue.pop();
    queue.push({data,pending});
    if(wake){wake();wake=null;}
  }
  const request=data=>new Promise((resolve,reject)=>{
    control.signal.throwIfAborted();
    post(data,{resolve,reject});
  });
  const progress=report&&!stream?(frame,frames)=>post({frame,frames}):undefined;
  async function raster(svg){
    const text=await request({svg});
    if(text instanceof HTMLInputElement){
      const png=text.png;
      delete text.png;
      return png;
    }
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(text):Uint8Array.from(atob(text),c=>c.charCodeAt(0));
    return new Blob([bytes],{type:'image/png'});
  }
  async function write(part){
    if(part.pcm?.toBase64)return request({pcm:part.pcm.toBase64()});
    if(!part.png&&!part.pcm)return request(part);
    const encoded=await new Promise((ok,no)=>{
      const reader=new FileReader();
      reader.onerror=()=>no(reader.error);
      reader.onload=()=>ok(reader.result.slice(reader.result.indexOf(',')+1));
      reader.readAsDataURL(part.png??new Blob([part.pcm]));
    });
    await request(part.png?{png:encoded}:{pcm:encoded});
  }
  const task=display||stream||visual?
    import('studio/export-media.mjs').then(({exportMedia})=>
      exportMedia(studio.snapshot(),options,progress,undefined,display?raster:undefined,stream?write:undefined,visual)):
    studio.exportMedia(options,progress);
  const settled=task.then(blob=>{
    if(!control.signal.aborted)post(stream?{done:true}:{url:URL.createObjectURL(blob)});
  }).catch(error=>post({error:error?.message??String(error)}));
  return {
    async cancel(){
      control.abort(Error('导出已取消'));
      ack?.reject(control.signal.reason);
      for(const item of queue)item.pending?.reject(control.signal.reason);
      await settled;
    },
    async next(reply){
      if(ack){ack.resolve(reply);ack=null;}
      if(!queue.length)await new Promise(ok=>{wake=ok;});
      const {data,pending}=queue.shift();ack=pending;return data;
    }
  };
}"""


def render_parts(page,display,options,progress=None,*,stream=False,visual=None,frame_cache=None):
    """Yield one download URL, or the stream header followed by PNG or PCM bytes."""
    job=page.evaluate_handle(START_RENDER,dict(options=options,display=display is not None,
        stream=stream,report=bool(progress and progress.path),visual=visual))
    stage_files=stream and display is not None and visual is None and options.get('supersample') in (2,4)
    field=None
    try:
        reply=None
        previous=key=size=None
        while True:
            part=job.evaluate('(job,reply)=>job.next(reply)',reply)
            reply=None
            if 'error' in part:raise ValueError(part['error'])
            if 'done' in part:return
            if 'url' in part:break
            if 'cacheKey' in part:
                if frame_cache is None or key is not None:raise ValueError('帧缓存请求顺序错误')
                key=part['cacheKey']
                cached=frame_cache.lookup(key,size)
                reply=cached is not None
                if reply:
                    previous=cached
                    key=None
                    yield previous
            elif 'svg' in part:
                if stream:reply=display.png(part['svg'],encoded=True)
                else:reply=base64.b64encode(display.png(part['svg'])).decode('ascii')
                if stage_files and len(reply)>=FILE_FRAME_CHARS:
                    try:
                        if field is None:
                            field=page.evaluate_handle("()=>Object.assign(document.createElement('input'),{type:'file'})")
                        _stage_png(field,reply)
                        reply=field
                    except InterruptedError:
                        raise
                    except (BrowserError,OSError):
                        # Keep the original PNG and stop staging for this job.
                        stage_files=False
            elif 'image' in part or 'png' in part:
                previous=display.png(part['image']) if 'image' in part else base64.b64decode(part['png'],validate=True)
                if key is not None:
                    frame_cache.store(key,previous,size)
                    key=None
                yield previous
            elif 'repeat' in part:
                if previous is None:raise ValueError('首帧不能复用上一张画面')
                yield previous
            elif 'pcm' in part:
                yield base64.b64decode(part['pcm'],validate=True)
            elif 'info' in part:
                if options['format']=='png-sequence':
                    reply={'repeat':True,'cache':frame_cache is not None}
                    if frame_cache is not None:size=(part['info']['width'],part['info']['height'])
                yield part['info']
            elif 'frame' in part:
                progress.update('render',part['frame'],part['frames'])
            else:raise ValueError('无法识别渲染消息')
    except BaseException:
        # Also unblock a queued raster request if the last progress write failed.
        with suppress(BrowserError):job.evaluate('job=>job.cancel()')
        raise
    finally:
        if field is not None:
            with suppress(BrowserError):field.dispose()
        job.dispose()
    yield part['url']


def write_wave(page,path,settings,progress,*,skip_silence=False):
    """Materialize the delimited WAV or let FFmpeg supply an empty mix."""
    with closing(render_parts(page,None,settings,stream=True)) as parts:
        info=next(parts)
        if info['silent']:
            if next(parts,None) is not None:raise ValueError('静音轨道包含意外的声音数据')
            if skip_silence:return info
        with path.open('xb') as target:
            target.write(bytes(info['header']))
            if info['silent']:
                target.seek(info['bytes'])
                target.truncate()
            for block in parts:
                target.write(block)
                progress.update('audio')
            if target.tell()!=info['bytes']:raise ValueError('混音数据长度与采样时钟不一致')
        return info


def display_export_url(page,display,options,progress=None,*,visual=None):
    with closing(render_parts(page,display,options,progress,visual=visual)) as parts:
        return next(parts)
