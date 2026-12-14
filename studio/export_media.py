"""导出姿态、帧序列、音视频和 Spine 4.2 动画包。成片可通过 --format spine-frames 转换。"""
import argparse
import base64
import hashlib
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,download_blob_url,open_page,pack
from release_assets import collect
from export_movie import movie
from display_raster import DisplayRaster


def display_export_url(page, display, options):
    # Pull each SVG before capturing it. A synchronous Playwright binding cannot drive the same browser reentrantly.
    job=page.evaluate_handle("""opts=>{
      let waiting,queued,respond;
      function post(message){
        if(waiting){const send=waiting;waiting=null;send(message);}else queued=message;
      }
      const raster=svg=>new Promise(ok=>{respond=ok;post({svg});});
      import('studio/export-media.mjs').then(({exportMedia})=>exportMedia(studio.snapshot(),opts,undefined,undefined,raster))
        .then(blob=>post({url:URL.createObjectURL(blob)})).catch(error=>post({error:error.message}));
      return {receive(){if(queued){const msg=queued;queued=null;return msg;}return new Promise(ok=>{waiting=ok;});},
        painted(data){const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));respond(new Blob([bytes],{type:'image/png'}));}};
    }""",options)
    try:
        while True:
            message=job.evaluate('j=>j.receive()')
            if 'error' in message:raise ValueError(message['error'])
            if 'url' in message:return message['url']
            encoded=base64.b64encode(display.png(message['svg'])).decode('ascii')
            job.evaluate('(j,png)=>j.painted(png)',encoded)
    finally:job.dispose()


def export(project,output,options):
    options=dict(options);rasterizer=options.get('rasterizer')
    if options['format'] in ('spine-frames','spine-rig'):
        from spine_media import FINISHED_FORMATS, export_finished
        if Path(project).suffix.lower() in FINISHED_FORMATS:
            if options['format']=='spine-rig':
                raise ValueError('成片不含原始骨骼，请选择 spine-frames 或提供 .svgrig.json 工程')
            if options.keys()-{'format'}:
                raise ValueError('成片转换保留源尺寸与时间，请去掉额外的导出选项')
            return export_finished(Path(project),Path(output))
    raster=options['format'] in ('png','png-sequence','gif','mp4','spine-frames','spine-rig')
    if rasterizer is not None and (not raster or rasterizer not in ('canvas','tiled','display')):
        raise ValueError('仅栅格画面可选择光栅方式')
    project=Path(project).resolve(strict=True);output=Path(output).resolve()
    if output.exists():raise FileExistsError(f'输出已存在，请另选文件名：{output}')
    data=project.read_bytes()
    if project.suffix.lower()=='.html' and options['format'] in ('spine-frames','spine-rig'):
        # Read only the embedded Studio data. Never load or execute the supplied HTML.
        _,marker,tail=data.partition(b'<script type="application/json" id="project">')
        payload,close,_=tail.partition(b'</script>')
        if not marker or not close:raise ValueError('未找到 Studio 离线 HTML 内嵌工程')
    else:payload=data
    model=json.loads(payload.decode('utf-8-sig'));collect(model,project,[])
    if options['format'] in ('png','svg') and not any(options.get(key) is not None for key in ('time','pose')):
        workspace=model.get('workspace',{})
        if workspace.get('mode')=='animation':options['time']=workspace.get('time',0)
        else:options['pose']=model['pose']
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        tmp=Path(d);snapshot=tmp/'input.json';snapshot.write_text(json.dumps(model),encoding='utf-8')
        html=tmp/'player.html';pack(snapshot,html)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False);page.set_default_timeout(0)
            display=DisplayRaster(browser) if raster and rasterizer in (None,'display') else None
            def download_to(stage, settings):
                if display and settings['format']!='wav':url=display_export_url(page,display,settings)
                else:url=page.evaluate("async opts=>URL.createObjectURL(await studio.exportMedia(opts))",settings)
                download_blob_url(page,stage,url)
            if options['format']=='mp4':
                stage=movie(tmp, download_to, options)
            else:
                stage=tmp/'result';download_to(stage,options)
            if display:display.close()
        # Link publication is atomic and also refuses a competing process that creates the same destination.
        if os.name=='nt':os.rename(stage,output)
        else:os.link(stage,output)
    with output.open('rb') as stream:checksum=hashlib.file_digest(stream,'sha256').hexdigest()
    result={'file':str(output),'format':options['format'],'sourceProjectSha256':hashlib.sha256(data).hexdigest(),
            'outputSha256':checksum,'bytes':output.stat().st_size}
    if raster:result['rasterizer']=rasterizer or 'display'
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--format',choices=('png','svg','png-sequence','gif','wav','mp4','spine-frames','spine-rig'));p.add_argument('--width',type=int);p.add_argument('--height',type=int)
    p.add_argument('--view',type=float,nargs=4,metavar=('X','Y','WIDTH','HEIGHT'))
    p.add_argument('--rasterizer',choices=('tiled','canvas','display'),help='默认 display 使用本机舞台合成，tiled 与便携网页相同，canvas 复现原来的整画布光栅化')
    still=p.add_mutually_exclusive_group();still.add_argument('--time',type=float);still.add_argument('--pose',type=json.loads)
    for name in ['start','end','fps']:p.add_argument('--'+name,type=float)
    p.add_argument('--include-end',dest='includeEnd',default=None,action='store_true')
    p.add_argument('--loop',action=argparse.BooleanOptionalAction,default=None)
    a=vars(p.parse_args());source=a.pop('project');output=a.pop('output')
    a['format']=a['format'] or {'.png':'png','.svg':'svg','.gif':'gif','.zip':'png-sequence','.wav':'wav','.mp4':'mp4'}.get(output.suffix.lower())
    if not a['format']:p.error('请指定 --format 或合适的文件扩展名')
    print(json.dumps(export(source,output,{k:v for k,v in a.items() if v is not None}),ensure_ascii=False))


if __name__=='__main__':main()
