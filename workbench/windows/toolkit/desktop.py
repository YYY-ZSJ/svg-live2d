"""桌面启动器。只为受信任的本地首页开放受限操作，编辑窗口独立运行并由浏览器管理下载。"""
import asyncio
import ctypes
import json
import tempfile
import os
from pathlib import Path
import subprocess
from urllib.parse import unquote, urlsplit

import app
from atelier import use_runtime
import jobs
import winfiles

HOME = (app.ROOT/'index.html').as_uri()
PERSONAL = Path(os.environ.get('LOCALAPPDATA',Path.home()))/'SvgLive2DStudio'

def open_result(path, suffix=''):
    if not path.exists():
        raise FileNotFoundError(path)
    if path.is_dir() and not suffix:
        os.startfile(str(path))
        return
    if path.suffix.lower() not in ('.html','.png','.webp','.jpg','.svg','.mp4','.gif','.webm','.txt'):
        raise ValueError('此文件请在作品文件夹中查看')
    uri = path.as_uri()+suffix
    subprocess.Popen([app.BROWSER,'--user-data-dir='+str(PERSONAL/'Studio'),
                      '--no-first-run','--no-default-browser-check','--disable-background-networking',
                      '--disable-sync','--disable-default-apps','--new-window',uri],
                     env=app.environment(),cwd=app.ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

def local_page(link):
    url = urlsplit(link)
    if url.scheme or url.netloc or not url.path or url.path.startswith(('/','\\')):
        raise ValueError('仅可从Studio打开套件内页面')
    path = (app.ROOT/unquote(url.path)).resolve(strict=True)
    if not path.is_relative_to(app.ROOT) or path.suffix.lower()!='.html':
        raise ValueError('入口超出Studio')
    suffix = ('?'+url.query if url.query else '')+('#'+url.fragment if url.fragment else '')
    return path,suffix

class Desk:
    def __init__(self):
        self.folder = winfiles.workspace()
        self.result = {}
        self.busy = False

    def from_canvas(self,job,payload):
        if job not in ('make','release','stream','sdk','image-make','image-release'):
            raise ValueError('此任务不能直接读取画布')
        data = json.loads(payload)
        if not isinstance(data,dict) or data.get('format')!='svg-live2d.studio':
            raise ValueError('请先在 Studio 打开角色工程')
        with tempfile.TemporaryDirectory(prefix='Studio-') as temp:
            path=Path(temp)/'当前画布.svgrig.json'
            path.write_text(payload,encoding='utf8')
            return jobs.create_job(job,[path],self.folder)

    async def action(self,source,op,value='',case=''):
        page,frame = source['page'],source['frame']
        if frame!=page.main_frame or frame.url.split('#',1)[0]!=HOME:
            raise ValueError('仅 Studio 首页可使用本机操作')
        valid=all(isinstance(arg,str) and len(arg)<640 for arg in (op,value))
        if not valid or not isinstance(case,str) or (op!='active' and len(case)>=640):
            raise ValueError('无效的 Studio 命令')
        if op=='info':
            return {'folder':str(self.folder)}
        if op=='reference':
            url=urlsplit(value)
            if url.scheme not in ('http','https') or not url.netloc or any(c in value for c in ('\r','\n','"')):
                raise ValueError('资料网址不可用')
            os.startfile(value)
            return True
        if op=='open':
            open_result(*local_page(value))
            return True
        if op=='result' and value in self.result:
            open_result(self.result[value])
            return True
        if self.busy:
            raise ValueError('请等待上一个任务完成')
        self.busy = True
        try:
            if op=='folder':
                dest = await asyncio.to_thread(winfiles.choose_folder)
                if dest:
                    dest = dest.resolve(strict=True)
                    if dest.is_relative_to(app.ROOT):
                        raise ValueError('请把作品存放在套件外的文件夹，便于以后换版本')
                    self.folder = dest
                return {'folder':str(self.folder)}
            if op=='active':
                self.result={}
                reply,self.result=await asyncio.to_thread(self.from_canvas,value,case)
                return reply
            if op=='run':
                inputs = await asyncio.to_thread(jobs.pick_inputs,value,case)
                if inputs is None:
                    return {'cancelled':True}
                reply,self.result = await asyncio.to_thread(jobs.create_job,value,inputs,self.folder)
                return reply
            raise ValueError('未知操作')
        finally:
            self.busy = False

async def save_download(download):
    try:
        dest = await asyncio.to_thread(winfiles.choose_save,download.suggested_filename)
        if dest:
            await download.save_as(dest)
    except Exception as exc:
        ctypes.windll.user32.MessageBoxW(None,str(exc)[:400],'Studio · 另存失败',0x30)


async def launch(headless=False, probe=None, profile=None):
    use_runtime()
    from playwright.async_api import async_playwright
    async with async_playwright() as api:
        args=['--disable-background-networking','--disable-sync','--no-default-browser-check',
              '--disable-default-apps','--no-first-run','--window-size=1390,920']
        if not headless:
            args.append('--app='+(app.ROOT/'Desk/boot.html').as_uri())
            if probe:
                args.extend(['--window-position=-15000,-15000','--disable-backgrounding-occluded-windows'])
        # 桌面窗口保留 Studio 自身的本地恢复记录，测试用独立空白环境。
        storage = profile if profile is not None else ('' if headless else PERSONAL/'Workbench')
        context = await api.chromium.launch_persistent_context(storage,executable_path=str(app.BROWSER),
            headless=headless,no_viewport=not headless,args=args,chromium_sandbox=True,
            ignore_default_args=['--enable-automation'],env=app.environment())
        try:
            page = context.pages[0] if context.pages else await context.new_page()
            desk = Desk()
            await context.set_offline(True)
            await page.expose_binding('workshop',desk.action)
            page.on('download', save_download)
            await page.goto(HOME,wait_until='domcontentloaded')
            await page.wait_for_function('!!window.studio?.ai')
            if probe:
                return await probe(page,desk)
            if not page.is_closed():
                await page.wait_for_event('close',timeout=0)
        finally:
            await context.close()

if __name__=='__main__':
    try:
        asyncio.run(launch())
    except Exception as exc:
        if 'Target page, context or browser has been closed' not in str(exc):
            ctypes.windll.user32.MessageBoxW(None,'请打开同目录的 index.html，或重新解压完整工具包。\n\n'+str(exc)[:465],
                                            'SVG Live2D Studio · 未能启动本机窗口',0x30)
