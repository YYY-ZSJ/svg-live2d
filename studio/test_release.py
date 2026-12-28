"""Verify contents, rebuild the shipped player and edit/save/reopen each project offline."""
import argparse
import hashlib
import io
import json
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from urllib.request import url2pathname

from verify_showcase_pages import check_downloads


def validate_zip(archive,root):
    with zipfile.ZipFile(archive) as z:
        names=z.namelist()
        if len({n.casefold() for n in names})!=len(names):raise ValueError('ZIP 存在重复文件名')
        for name in names:
            path=PurePosixPath(name)
            if not path.parts or path.is_absolute() or any(k in name for k in ['\\',':']) or '..' in path.parts or str(path)!=name:
                raise ValueError('无效的 ZIP 相对路径 '+name)
        manifest=json.loads(z.read('manifest.json'))
        if manifest.get('format')!='svg-live2d.offline-release' or manifest.get('version')!=1:raise ValueError('未知发行格式')
        if set(names)!={'manifest.json',*manifest['files']}:raise ValueError('清单与实存文件不一致')
        for project in manifest.get('projects',[]):
            if not all(f"projects/{project['id']}/{name}" in manifest['files'] for name in ['project.svgrig.json','editor.html','player.html']):raise ValueError('工程清单引用了缺失内容')
        if 'dependencies' in manifest:
            deps=manifest['dependencies'];vision=deps['optionalVision']
            for ref in [vision['requirementsFile'],vision['weightURLsAndHashes'],deps['optionalExternalReaders']['compatibilityDocument']]:
                if ref not in manifest['files']:raise ValueError('运行依赖说明没有随包提供 '+ref)
            if 'materialFusion' in deps:
                fusion=deps['materialFusion']
                files=[fusion['coefficients']]+([fusion['adjacentCoefficients']] if 'adjacentCoefficients' in fusion else [])
                if any(p not in manifest['files'] for p in files) or any(k not in deps for k in fusion['requires']):
                    raise ValueError('双解析器的融合系数或解析器登记缺失')
        for name in names:
            raw=z.read(name)
            if name!='manifest.json' and hashlib.sha256(raw).hexdigest()!=manifest['files'][name]:raise ValueError('摘要不符 '+name)
            if root is not None:
                dest=root/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw)
    return manifest


def cli(root,*args):
    out=subprocess.run(['node',str(root/'source/studio/cli.mjs'),*map(str,args)],capture_output=True,text=True,encoding='utf-8',check=True)
    return json.loads(out.stdout)


def observations(page,times):
    return page.evaluate('ts=>ts.map(t=>{const r=studio.seek(t);return {pose:r.pose,physics:r.physics,occlusion:r.occlusion};})',times)


def drawing_digests(page,size,times):
    from PIL import Image
    from observe import CAPTURE_CSS,screenshot
    original=page.viewport_size;style=page.add_style_tag(content=CAPTURE_CSS)
    try:
        page.set_viewport_size(size);page.evaluate("document.body.classList.add('capture')")
        hashes=[]
        for moment in times:
            if moment is not None:page.evaluate("t=>studio.seek(t)",moment)
            image=Image.open(io.BytesIO(screenshot(page))).convert('RGB')
            hashes.append(hashlib.sha256(image.tobytes()).hexdigest())
        return hashes
    finally:
        page.evaluate("document.body.classList.remove('capture')");style.evaluate("el=>el.remove()");page.set_viewport_size(original)


def opened(ctx,html):
    page=ctx.new_page();page.goto(html.as_uri());page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
    assert page.locator('#drawing > svg').count()==1,'渲染目标中缺少 SVG'
    return page


def verify_source_paint(page,check,size,times,original):
    source=page.evaluate('studio.source()')
    page.evaluate("change=>studio.dispatch({op:'style',...change})",check)
    edited=page.evaluate('studio.source()')
    assert edited!=source,f"原稿没有修改 {check}"
    rgb=drawing_digests(page,size,times)
    assert all(a!=b for a,b in zip(rgb,original)),f"修改在登记时刻未改变成品 {check}"
    page.locator('#undo').click()
    assert page.evaluate('studio.source()')==source and drawing_digests(page,size,times)==original
    page.locator('#redo').click()
    assert page.evaluate('studio.source()')==edited and drawing_digests(page,size,times)==rgb
    return {**check,'sourceSha256':hashlib.sha256(edited.encode()).hexdigest(),'editedRgbSha256':rgb}


def browser_project(ctx,root,p,work):
    folder=root/'projects'/p['id'];project=folder/'project.svgrig.json'
    raw=project.read_bytes();assert hashlib.sha256(raw).hexdigest()==p['packagedProjectSha256']
    model=json.loads(raw);times=[0,model['animation']['duration']*.371,model['animation']['duration']]
    assert {u:{k:r[k] for k in ('mime','sha256')} for u,r in model.get('resources',{}).items()}==p['resources'],'资源清单没有反映最终工程字节'
    for mode in ('player','editor'):
        rebuilt=work/(mode+'.html');cli(root,'pack',project,rebuilt,mode)
        assert rebuilt.read_bytes()==(folder/(mode+'.html')).read_bytes(),f'随包源码无法逐字节重建 {mode}'
    ui=opened(ctx,folder/'editor.html');player=opened(ctx,folder/'player.html')
    source=work/'source.svg';cli(root,'svg',project,source)
    svg_digest=ui.evaluate("""async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(studio.source()))),n=>n.toString(16).padStart(2,'0')).join('')""")
    assert svg_digest==hashlib.sha256(source.read_bytes()).hexdigest()
    expected=observations(ui,times);assert expected==observations(player,times)
    w,h=model['view'][2:];size={'width':max(1,round(384*w/max(w,h))),'height':max(1,round(384*h/max(w,h)))}
    pixels=drawing_digests(ui,size,times)
    assert pixels==drawing_digests(player,size,times),f"两种入口的同姿态 RGB 不同 {p['id']}"
    # An authoring edit must traverse the same dispatcher and survive a real download.
    loop=model['animation'].get('loop',True);before=ui.evaluate('studio.snapshot().history.cursor')
    ui.evaluate("value=>studio.dispatch({op:'motion-settings',loop:value})",not loop)
    assert ui.evaluate('studio.snapshot().animation.loop')== (not loop)
    ui.locator('#undo').click();assert ui.evaluate('studio.snapshot().history.cursor')==before
    ui.locator('#redo').click();assert ui.evaluate('studio.snapshot().history.cursor')==before+1
    paint=verify_source_paint(ui,p['paintCheck'],size,times,pixels) if 'paintCheck' in p else None
    after=ui.evaluate('t=>studio.seek(t)',times[1]);saved=work/'重新保存.svgrig.json'
    saved_pixels=drawing_digests(ui,size,[None])
    with ui.expect_download() as downloading:ui.locator('#save').click()
    downloading.value.save_as(saved);ui.close();player.close()
    saved_model=json.loads(saved.read_text(encoding='utf-8'));assert saved_model['animation']['loop']==(not loop)
    assert saved_model.get('resources',{})==model.get('resources',{})
    repacked=work/'保存后关闭再打开.html';cli(root,'pack',saved,repacked,'editor');reopened=opened(ctx,repacked)
    restored=reopened.evaluate('studio.observe()');assert after['pose']==restored['pose'] and after['physics']==restored['physics']
    assert saved_pixels==drawing_digests(reopened,size,[None]),f"重开后的首个静止画面不同 {p['id']}"
    if paint:
        assert hashlib.sha256(reopened.evaluate('studio.source()').encode()).hexdigest()==paint['sourceSha256']
        assert drawing_digests(reopened,size,times)==paint['editedRgbSha256']
        saved_player=work/'改稿后独立播放器.html';cli(root,'pack',saved,saved_player,'player')
        playback=opened(ctx,saved_player)
        assert drawing_digests(playback,size,times)==paint['editedRgbSha256'],f"改稿后播放器画面不同 {p['id']}"
        playback.close()
    reopened.close()
    return {'id':p['id'],'sourceSvg':svg_digest,'repackedEditorPlayer':'byte-identical','poseSamplesSeconds':times,
            **({'paintCheck':paint} if paint else {}),
            'resources':len(p['resources']),'editedRevision':saved_model['revision'],'undoRedo':True,'downloadReopen':True,
            'captureSize':size,'editorPlayerRgbSha256':pixels,'reopenedRgbSha256':saved_pixels[0]}


def check_skill_links(root):
    assert (root/'source/svg-live2d/SKILL.md').is_file(), '缺少主技能'
    for skill in (root/'source').glob('svg-live2d*'):
        if skill.is_dir():
            check_skill(skill)


def check_skill(skill):
    assert (skill/'SKILL.md').is_file(), '缺少离线技能入口'
    for doc in skill.rglob('*.md'):
        for link in re.findall(r'\]\(([^)]+)\)',doc.read_text(encoding='utf-8')):
            url=urlsplit(link)
            if url.scheme or not url.path:continue
            target=(doc.parent/unquote(url.path)).resolve()
            valid = target.is_dir() if url.path.endswith('/') else target.is_file()
            assert target.is_relative_to(skill.resolve()) and valid,f'{doc.name} 链接缺失 {link}'


def check_modeling(ctx, menu, root):
    settings = root / 'source/modeling/tools.json'
    if not settings.exists():
        return []
    check_skill_links(root)
    tools = json.loads(settings.read_text(encoding='utf-8'))
    links = menu.locator('#tools .lab').evaluate_all('cards => cards.map(c => c.href)')
    assert links == [(root / 'modeling' / (tool['id'] + '.html')).as_uri() for tool in tools]
    errors = []
    for tool, link in zip(tools, links):
        page = ctx.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(link)
        # The skin comparison uses two blob-backed SVG images. Other tools draw SVG inline.
        artwork = '() => [...document.querySelectorAll("svg, img")].map(n => n.outerHTML).join("")'
        slider = page.locator('input[type="range"]:visible').first
        slider.wait_for(timeout=8000)
        original = page.evaluate(artwork)
        assert original, tool['id']
        slider.press('End' if slider.input_value()==slider.get_attribute('min') else 'Home')
        page.wait_for_function('before => (' + artwork + ')() !== before', arg=original, timeout=8000)
        page.evaluate('Promise.all([...document.images].map(img => img.decode()))')
        page.set_viewport_size({'width':375,'height':812})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),tool['id']
        page.close()
        assert not errors,(tool['id'],errors)
    return [t['id'] for t in tools]


def check_start(menu,root):
    """Exercise the offline navigation and the same standalone editor included in the bundle."""
    menu.locator('#compact').check()
    assert menu.locator('.projects article').first.is_visible()
    menu.locator('#compact').uncheck()
    errors=[]
    menu.on('pageerror',lambda error:errors.append(str(error)))
    for action in ('new','open','portrait'):
        menu.locator(f'a[href="start.html#{action}"]').click()
        menu.wait_for_function('window.studio?.ai')
        if action=='portrait':
            assert menu.evaluate('studio.snapshot().rig.eyes.length')==2
            assert menu.evaluate('studio.seek(1.2).pose.blink')==1
            for shortcut in menu.locator('.quick-tools button').all():
                shortcut.click()
                assert menu.locator('#toolResults button').count()>0
                menu.locator('#toolSearch').press('Escape')
        else:
            dialog=menu.locator('dialog.project-entry[open]')
            dialog.wait_for()
            assert dialog.locator('[data-settings]').is_visible()==(action=='new')
            assert dialog.locator('[data-choose]').is_visible()==(action=='open')
        menu.goto((root/'index.html').as_uri())
    menu.goto((root/'start.html').as_uri())
    menu.locator('.start-example').click()
    menu.wait_for_function('studio.snapshot().rig.eyes.length===2')
    menu.set_viewport_size({'width':375,'height':810})
    selection=menu.evaluate('studio.getSelection()')
    menu.locator('#showLayers').click()
    assert menu.locator('#layersPane').is_visible()
    menu.keyboard.press('Escape')
    menu.locator('#layersPane').wait_for(state='hidden')
    assert menu.evaluate('studio.getSelection()')==selection
    menu.locator('#showLayers').click()
    menu.locator('#layersPane [data-source-id="portrait"]').click()
    menu.locator('#layersPane').wait_for(state='hidden')
    assert menu.evaluate('studio.getSelection()')==['portrait']
    menu.locator('#newProject').click()
    assert menu.locator('dialog.project-entry [data-backup]').is_visible()
    menu.locator('dialog.project-entry [data-cancel]').click()
    assert menu.evaluate('studio.snapshot().rig.eyes.length')==2
    assert not errors,errors


def verify(archive,hash_only=False):
    with Path(archive).open('rb') as payload:
        archive_hash=hashlib.file_digest(payload,'sha256').hexdigest()
    if hash_only:
        manifest=validate_zip(archive,None)
        return {'archiveSha256':archive_hash,'files':len(manifest['files']),'hashes':'passed','browser':'not-run'}
    from playwright.sync_api import sync_playwright
    from observe import browser_for
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp).resolve();root=tmp/'断网测试 空目录';root.mkdir();work=tmp/'隔离重开';work.mkdir();manifest=validate_zip(archive,root)
        with sync_playwright() as api, browser_for(api) as browser:
            browser_version=browser.version
            ctx=browser.new_context(accept_downloads=True,viewport={'width':1250,'height':800},offline=True);external=[]
            def request(req):
                u=urlsplit(req.url)
                if u.scheme in {'http','https','ws','wss'}:external.append(req.url)
                if u.scheme=='file' and not Path(url2pathname(u.path)).resolve().is_relative_to(tmp):external.append(req.url)
            ctx.on('request',request)
            menu=ctx.new_page();menu.goto((root/'index.html').as_uri())
            assert menu.locator('a[href$="editor.html"]').count()==len(manifest['projects'])
            downloads=check_downloads(menu,root)
            assert downloads==len(manifest['projects'])
            assert menu.evaluate('Array.from(document.images).every(img=>img.naturalWidth>0)'),'启动页预览图无法加载'
            labs=check_modeling(ctx, menu, root)
            if 'source/examples/previews/sunna-v14.gif' in manifest['files']:
                previews=menu.locator('main .intro .frames img').evaluate_all('images => images.map(x=>x.getAttribute("src"))')
                assert previews==['source/examples/previews/sunna-v14.gif','source/examples/previews/sunna-v14-detail.gif']
            menu.set_viewport_size({'width':320,'height':720})
            assert menu.evaluate('document.documentElement.scrollWidth<=innerWidth'),'启动页超出窄屏'
            if 'start.html' in manifest['files']:
                menu.set_viewport_size({'width':1250,'height':800})
                check_start(menu,root)
            menu.close()
            reports=[browser_project(ctx,root,p,work) for p in manifest['projects']]
            if external:raise ValueError('离线页面尝试加载外部依赖 '+str(external[:3]))
    return {'archiveSha256':archive_hash,'files':len(manifest['files']),'hashes':'passed','browser':browser_version,'networkRequests':len(external),'downloads':downloads,'projects':reports,'modeling':labs}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('archive',type=Path);parser.add_argument('output',type=Path,nargs='?')
    parser.add_argument('--hash-only',action='store_true');args=parser.parse_args();result=verify(args.archive,args.hash_only)
    report=json.dumps(result,indent=2,ensure_ascii=False)
    if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(report,encoding='utf-8')
    print(report)
