"""Exercise the local anime-analysis service, live editor and RGB reconstruction through their public entry points."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_cohort_motion import KEYS
from verify_head import picture,sheet
from verify_structure import command,write
from vision_anime_structure import worker_python
from vision_capture import grab


def read(path):
    return json.loads(path.read_bytes())


@contextmanager
def live_server(project,env):
    proc=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,encoding='utf8',env=env)
    try:
        url=proc.stdout.readline().strip()
        if not url.startswith('http://127.0.0.1:'):raise ValueError('本机服务启动失败 '+url)
        yield url
    finally:
        proc.terminate();proc.wait(timeout=20)


def model_run(project,destination,env,*flags):
    subprocess.run(['node',str(HERE/'cli.mjs'),'analyze-anime',str(project),str(destination),*map(str,flags)],check=True,env=env)
    return read(destination)


def track():
    return [{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'motion','keys':KEYS}]


def reviewed_hair(proposal):
    return max((p for p in proposal['parts'] if p['kind']=='hair'),key=lambda p:p['observations']['pixels'])


def live_edit(browser,url,cli_report,project):
    page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
    page.goto(url);page.wait_for_function('!!window.studio')
    panel=page.locator('details').filter(has=page.locator('[data-anime]'))
    panel.locator(':scope > summary').click();panel.locator('[data-anime]').click()
    page.wait_for_function("studio.snapshot().structure?.method==='see-through-19-native-paint'",timeout=200000)
    report=page.evaluate('studio.snapshot().structure')
    for key in ('method','sourceFingerprint','parts','connections','hairTracks'):assert report[key]==cli_report[key],key
    assert report['reference']['rgbSha256']==cli_report['reference']['rgbSha256']
    selected=reviewed_hair(report)['id']
    panel.locator('[data-part]').select_option(selected)
    page.wait_for_function('id=>studio.getSelection().includes(id)',arg=selected)
    panel.locator(':scope > label > [data-note]').fill('与原画核对红发填色轮廓，旋转轴使用可见外接范围。')
    panel.locator(':scope > [data-confirm]').click()
    confirmed='id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"'
    page.wait_for_function(confirmed,arg=selected)
    panel.locator(':scope > [data-bind]').click()
    check='id=>(studio.snapshot().rig.skins??[]).some(s=>s.target===id)'
    page.wait_for_function(check,arg=selected);page.locator('#undo').click()
    page.wait_for_function('id=>!('+check+')(id)',arg=selected)
    assert page.evaluate(confirmed,selected)
    page.locator('#redo').click();page.wait_for_function(check,arg=selected)
    page.evaluate('cmd=>studio.dispatch(cmd)',{'op':'batch','commands':track()})
    with page.expect_download() as received:page.locator('#save').click()
    received.value.save_as(project);page.close()
    restored=read(project);part=next(p for p in restored['structure']['parts'] if p['id']==selected)
    assert part['status']=='confirmed' and part['confirmation']['note']
    return {'target':selected,'parts':len(report['parts']),'method':report['method'],'sourceFingerprint':report['sourceFingerprint'],
            'rawLabelOrder':report['reference']['rawLabelOrder'],'sourceRgbSha256':report['reference']['rgbSha256'],
            'commandAndUIIdenticalParts':True,'undoRemovedSkin':True,'redoRestoredSkin':True,
            'sourceGeometryPreserved':True,'reviewNote':part['confirmation']['note']}


def playback(browser,project,work,out,tag):
    editor=work/(tag+'-editor.html');player=work/(tag+'-player.html')
    blank=work/'empty.svgrig.json'
    if not blank.exists():subprocess.run(['node',str(HERE/'cli.mjs'),'new',str(blank),'空白重开起点'],check=True,stdout=subprocess.DEVNULL)
    pack(blank,editor,'editor');pack(project,player)
    m=read(project);w,h=m['view'][2:];size=(round(720*w/max(w,h)),round(720*h/max(w,h)))
    ui=open_page(browser,editor,size);flat=open_page(browser,player,size)
    assert ui.evaluate('studio.snapshot().title')=='空白重开起点'
    ui.locator('#file').set_input_files(project)
    ui.wait_for_function('n=>studio.snapshot().history.cursor===n',arg=m['history']['cursor'])
    assert ui.evaluate('studio.snapshot().rig')==m['rig']
    samples=[];thumbs=[];rest=None
    for t in [0,.25,.5,.75,1,1.25,1.5,1.75,2]:
        for page in [ui,flat]:page.evaluate('t=>studio.seek(t)',t)
        a=np.asarray(picture(screenshot(ui)).convert('RGB'));b=np.asarray(picture(screenshot(flat)).convert('RGB'))
        assert np.array_equal(a,b)
        if rest is None:rest=b
        changed=int(np.count_nonzero(np.abs(b.astype('int16')-rest.astype('int16')).max(2)>8))
        samples.append({'time':t,'pixelsGt8VsRest':changed,'editorPlayerMaxRGB':0})
        if t in [0,.5,1.5]:thumbs.append((tag+' '+str(t)+'s',Image.fromarray(b)))
    assert samples[0]['pixelsGt8VsRest']==samples[-1]['pixelsGt8VsRest']==0 and samples[2]['pixelsGt8VsRest']>0 and samples[6]['pixelsGt8VsRest']>0
    sheet(out/(tag+'-replay.png'),thumbs,235);ui.close();flat.close();return samples


def run(out):
    out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()):raise ValueError('验收应输出到空目录')
    with tempfile.TemporaryDirectory() as name:
        work=Path(name);guard=work/'guard';guard.mkdir()
        # The Python backend can communicate with its browser on loopback. Any other network socket is an error.
        log=guard/'audit.txt'
        (guard/'sitecustomize.py').write_text("""import sys,os,ipaddress
def audit(event,args):
    if event=='socket.connect' and isinstance(args[1],tuple):
        address=args[1][0]
        try:local=address=='localhost' or ipaddress.ip_address(address).is_loopback
        except ValueError:local=False
        if local:return
        with open(os.environ['SVG_ANIME_AUDIT'],'a') as log:log.write('blocked '+str(address)+'\\n')
        raise OSError('External networking disabled for this test')
sys.addaudithook(audit)
with open(os.environ['SVG_ANIME_AUDIT'],'a') as log:log.write('process '+str(os.getpid())+'\\n')
""",'utf8')
        env={**os.environ,'SVG_STUDIO_ANIME_PYTHON':worker_python(),'PYTHONPATH':str(guard),'SVG_ANIME_AUDIT':str(log)}
        source=HERE/'examples/holdout/cohort-5/allorge/Chibi_boy01.svg';model=import_project(source)
        base=work/'source.svgrig.json';write(base,model)
        native=work/'native.svgrig.json';rebuild=work/'rgb.svgrig.json'
        src_report=model_run(base,work/'native.json',env)
        rgb,_,_=grab(base,model['view'],640,offline=True)
        assert hashlib.sha256(rgb.tobytes()).hexdigest()==src_report['reference']['rgbSha256']
        pic=work/'redhair.png';Image.fromarray(rgb).save(pic)
        with live_server(base,env) as url,sync_playwright() as api,browser_for(api) as browser:
            native_info=live_edit(browser,url,src_report,native)
        assert read(native)['source']==model['source']
        report=model_run(pic,work/'rgb.json',env,'--side','192','--raster-project',rebuild)
        target=reviewed_hair(report)['id']
        command(rebuild,[{'op':'structure.import','value':report},{'op':'structure.confirm','id':target,'value':{'kind':'hair'},'note':'核对原图红发，重建组仍供局部调整'},
                         {'op':'structure.bind','id':target,'parameter':'motion'},*track()])
        raw=read(rebuild);tags=[]
        def walk(n):
            if not isinstance(n,list):return
            tags.append(n[0])
            for child in n[2:]:walk(child)
        walk(raw['source']['svg'])
        assert tags.count('path')>0 and 'image' not in tags and raw['provenance']['imageSha256']==hashlib.sha256(pic.read_bytes()).hexdigest()
        raster_info={'target':target,'svgPaths':tags.count('path'),'imageElements':tags.count('image'),
                     'reconstruction':raw['provenance']['reconstruction'],'sourceFingerprint':report['sourceFingerprint']}
        with sync_playwright() as api,browser_for(api) as browser:
            for tag,path,info in [('native',native,native_info),('rgb',rebuild,raster_info)]:info['replay']=playback(browser,path,work,out,tag)
            browser_version=browser.version
        with zipfile.ZipFile(out/'editable-examples.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as z:
            for path in [native,rebuild]:z.write(path,path.name)
            z.writestr('CREDITS.txt','Chibi boy01 by Lionel Allorge. Original: https://commons.wikimedia.org/wiki/File:Chibi_boy01.svg\n'
                       'The native binding and RGB reconstruction are artwork adaptations under CC BY-SA 3.0.\n'
                       'https://creativecommons.org/licenses/by-sa/3.0/\n')
        audit=log.read_text().splitlines();assert len(audit)>=6 and all(s.startswith('process ') for s in audit)
        write(out/'results.json',{'native':native_info,'rgb':raster_info,'networkGuardProcesses':len(audit),
                                  'nonLoopbackConnections':0,'browser':browser_version,'humanTimeSeconds':None})
        print(json.dumps({'native':native_info['target'],'rgbPaths':raster_info['svgPaths'],'networkGuardProcesses':len(audit)}))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);run(ap.parse_args().output)
