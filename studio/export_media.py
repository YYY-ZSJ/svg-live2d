"""导出姿态、帧序列、音视频和 Spine 4.2 动画包。成片可通过 --format spine-frames 转换。"""
import argparse
import hashlib
import json
import math
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,download_blob_url,open_page,pack
from release_assets import collect
from export_movie import movie, movie_background
from export_frame_cache import FrameCache,cache_directory
from export_progress import ExportProgress
from export_render import display_export_url,render_parts,write_wave
from display_raster import DisplayRaster


def export(project,output,options):
    options=dict(options)
    cache_root=cache_directory(options,project,output,options.get('progress'))
    with ExportProgress(options.pop('progress',None),project,output) as progress:
        return _export(project,output,options,progress,cache_root)


def _snapshot(project,path,options):
    data=project.read_bytes()
    if project.suffix.lower()=='.html' and options['format'] in ('spine-frames','spine-rig','studio-atlas'):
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
    # Release project bytes and parsed history before launching Chromium.
    with path.open('w',encoding='utf8') as stream:json.dump(model,stream)
    return hashlib.sha256(data).hexdigest()


def _stage_path(options):
    host=options.pop('stage',None)
    if host is not None:
        host=Path(host)
        if host.suffix.lower() not in ('.html','.htm') or not host.is_file():
            raise ValueError('--stage 需要现有、可信的本机单页 HTML')
        if options['format'] not in ('png','png-sequence','gif','mp4','spine-frames') or options.get('rasterizer') is not None:
            raise ValueError('--stage 仅用于 PNG、PNG 序列、GIF、MP4 或逐帧包，请勿同时指定 --rasterizer')
    return host


def _render(page,tmp,options,visual,display,progress,frame_cache=None):
    def download_to(stage,settings):
        if settings['format']=='wav':
            return write_wave(page,stage,settings,progress,skip_silence=options['format']=='mp4')
        if visual or display or progress.path:
            url=display_export_url(page,display,settings,progress,visual=visual)
        else:
            url=page.evaluate("async opts=>URL.createObjectURL(await studio.exportMedia(opts))",settings)
        download_blob_url(page,stage,url)
    try:
        if options['format']=='mp4':
            stage=movie(tmp,download_to,options,stream=lambda opts:render_parts(page,display,opts,stream=True,visual=visual,frame_cache=frame_cache),
                        progress=progress.update)
        else:
            still=options['format'] in ('png','svg')
            progress.update('audio' if options['format']=='wav' else 'render',0,1 if still else 0)
            stage=tmp/'result'
            download_to(stage,options)
            if still:progress.update('render',1,1)
    finally:
        if display:display.close()
    return stage


def _export(project,output,options,progress,cache_root=None):
    if 'background' in options:
        if options['format']!='mp4':raise ValueError('--background 仅用于 MP4')
        options['background']=movie_background(options['background'])
    rasterizer=options.get('rasterizer')
    if options['format'] in ('spine-frames','spine-rig'):
        from spine_media import FINISHED_FORMATS, export_finished
        if Path(project).suffix.lower() in FINISHED_FORMATS:
            if options['format']=='spine-rig':
                raise ValueError('成片不含原始骨骼，请选择 spine-frames 或提供 .svgrig.json 工程')
            if options.keys()-{'format'}:
                raise ValueError('成片转换保留源尺寸与时间，请去掉额外的导出选项')
            progress.update('render')
            result=export_finished(Path(project),Path(output))
            progress.update('publish',result['frames'],result['frames'])
            return result
    host=_stage_path(options)
    raster=options['format'] in ('png','png-sequence','gif','mp4','spine-frames','spine-rig')
    if rasterizer is not None and (not raster or rasterizer not in ('canvas','tiled','display')):
        raise ValueError('仅栅格画面可选择光栅方式')
    project=Path(project).resolve(strict=True)
    if Path(output).is_symlink():raise FileExistsError('输出路径已被链接占用')
    output=Path(output).resolve()
    if output.exists():raise FileExistsError(f'输出已存在，请另选文件名：{output}')
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        tmp=Path(d);snapshot=tmp/'input.json'
        fingerprint=_snapshot(project,snapshot,options)
        html=tmp/'player.html';pack(snapshot,html)
        with sync_playwright() as api,browser_for(api,hardware=host is not None) as browser:
            page=open_page(browser,html,(600,600),capture=False,offline=host is not None);page.set_default_timeout(0)
            visual=None
            if host is not None:
                from export_stage import attach_stage
                stage_bytes=host.read_bytes()
                stage_hash=hashlib.sha256(stage_bytes).hexdigest()
                visual=attach_stage(page,stage_bytes.decode('utf-8-sig'))
                del stage_bytes
            display=DisplayRaster(browser,movie=options['format']=='mp4') if host is None and raster and rasterizer in (None,'display') else None
            cache=FrameCache(cache_root,browser.version,options) if cache_root else None
            stage=_render(page,tmp,options,visual,display,progress,cache)
        progress.update('publish')
        # Link publication is atomic and also refuses a competing process that creates the same destination.
        if os.name=='nt':os.rename(stage,output)
        else:os.link(stage,output)
    with output.open('rb') as stream:checksum=hashlib.file_digest(stream,'sha256').hexdigest()
    result={'file':str(output),'format':options['format'],'sourceProjectSha256':fingerprint,
            'outputSha256':checksum,'bytes':output.stat().st_size}
    if cache:result['frameCache']=cache.stats
    if host is not None:result.update(rasterizer='stage',stage=host.name,stageSha256=stage_hash)
    elif raster:result['rasterizer']=rasterizer or 'display'
    if 'background' in options:result['background']='#'+options['background']
    if 'supersample' in options:result['supersample']=options['supersample']
    return result


def parse_fps(value):
    numerator,sep,denominator=value.partition('/')
    try:
        fps=int(numerator)/int(denominator) if sep else float(value)
        if math.isfinite(fps) and fps>0:return fps
    except (ValueError,ZeroDivisionError,OverflowError):
        pass
    raise argparse.ArgumentTypeError('帧率需要正数或整数比值，例如 60 或 30000/1001')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--background',help='MP4 的背景颜色，六位 RGB，默认白色')
    p.add_argument('--stage',type=Path,help='用可信的本机单页 HTML 把工程参数渲染成画面')
    p.add_argument('--frame-cache',dest='frameCache',type=Path,help='本机原生 MP4 缓存目录。中断或改稿后沿用同一目录，复用逐帧核对相同的画面')
    p.add_argument('--progress',type=Path,help='另存限频更新的进度 JSON，路径必须为新文件')
    p.add_argument('--format',choices=('png','svg','png-sequence','gif','wav','mp4','spine-frames','spine-rig','studio-atlas'));p.add_argument('--width',type=int);p.add_argument('--height',type=int)
    p.add_argument('--supersample',type=int,choices=(1,2,4),help='每边先按 2 或 4 倍渲染，再按透明度加权缩回交付画幅')
    p.add_argument('--view',type=float,nargs=4,metavar=('X','Y','WIDTH','HEIGHT'))
    p.add_argument('--rasterizer',choices=('tiled','canvas','display'),help='默认 display 使用本机舞台合成，tiled 与便携网页相同，canvas 复现原来的整画布光栅化')
    still=p.add_mutually_exclusive_group();still.add_argument('--time',type=float);still.add_argument('--pose',type=json.loads)
    p.add_argument('--frames',dest='frameRange',type=int,nargs=2,metavar=('FIRST','LIMIT'),help='零起帧区间，不含右端点。按完整主轴取时，与 --start、--end 分开使用')
    p.add_argument('--fps',type=parse_fps,help='每秒帧数，支持 30000/1001 等分数帧率')
    for name in ['start','end']:p.add_argument('--'+name,type=float)
    p.add_argument('--atlas-size',dest='atlasSize',type=int,help='图集页的最大边长')
    p.add_argument('--scales',type=float,nargs='+',help='Studio 图集倍率，默认 1 2')
    p.add_argument('--pma',action='store_true',default=None,help='图集预乘透明度')
    p.add_argument('--include-end',dest='includeEnd',default=None,action='store_true')
    p.add_argument('--loop',action=argparse.BooleanOptionalAction,default=None)
    a=vars(p.parse_args());source=a.pop('project');output=a.pop('output')
    a['format']=a['format'] or {'.png':'png','.svg':'svg','.gif':'gif','.zip':'png-sequence','.wav':'wav','.mp4':'mp4'}.get(output.suffix.lower())
    if not a['format']:p.error('请指定 --format 或合适的文件扩展名')
    print(json.dumps(export(source,output,{k:v for k,v in a.items() if v is not None}),ensure_ascii=False))


if __name__=='__main__':main()
