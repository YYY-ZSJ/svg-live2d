"""在断网环境用制作台试算、保存、复看、撤销和重放配方。"""
import argparse
import hashlib
import json
import os
import subprocess
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageChops
from observe import CHROME_FLAGS, browser_for, sync_playwright
from verify_showcase_pages import SAMPLE, check_downloads, round_trip, visit


def fields_match(left,right,name):
    for key in ('source','pose','rig','animation','history','title','view'):
        assert left.get(key)==right.get(key),(name,key)


def replay(build,folder,edited,baseline,form,proof):
    def invoke(*args):
        cmd=['node',str(build/'source/studio/cli.mjs'),*map(str,args)]
        result=subprocess.run(cmd,cwd=build,env={**os.environ,'PYTHONUTF8':'1'},capture_output=True)
        assert result.returncode==0,(cmd[2],result.returncode,result.stderr[:460])
        return json.loads(result.stdout)

    name=folder.name
    before=json.loads(baseline.read_bytes())
    rebuilt=edited.parent/'reload.json'
    source=next(folder.glob('base.*'))
    extra=['--audit','--sheet',edited.parent/'proof.png','--html',edited.parent/'editor.html'] if proof else []
    result=invoke('ai',source,'do',folder/'answer.json','--out',rebuilt,'--brief',*extra)
    fields_match(before,json.loads(rebuilt.read_bytes()),name+' 原稿重放')
    if proof:
        assert result['audit']['passed'] and (edited.parent/'proof.png').stat().st_size>300
    after=json.loads(edited.read_bytes())
    replacement=json.loads(form).get('reimport',{}).get('from')
    if replacement:
        assert Path(replacement).name==replacement and replacement.endswith('.svg')
        shutil.copyfile(folder/replacement,edited.parent/replacement)
        request=edited.parent/'edit.json'
        request.write_text(form,encoding='utf8')
        form=request
    invoke('ai',rebuilt,'do',form,'--apply','--brief')
    fields_match(after,json.loads(rebuilt.read_bytes()),name+' 修改重放')
    assert before['history']['cursor']+1==after['history']['cursor']
    invoke('undo',edited)
    undo=json.loads(edited.read_bytes())
    for key in ('source','animation','rig','pose'):
        assert undo[key]==before[key],(name,'undo',key)
    invoke('redo',edited)
    fields_match(after,json.loads(edited.read_bytes()),name+' redo')
    return result.get('audit',{}).get('frames',0)


def save_edit(p,folder):
    edited=folder/'edited.json'
    with p.expect_download() as task:
        p.locator('#save').click()
    task.value.save_as(edited)
    return edited


def time_link(p,button,file,at,*,player=False):
    with p.context.expect_page() as clicked:
        p.locator('#'+button).click()
    page=clicked.value
    try:
        page.wait_for_load_state()
        assert page.url.split('?')[0]==file.as_uri(),page.url
        if not player:
            page.wait_for_function('!!window.studio')
            pos=page.evaluate('studio.snapshot().workspace')
            assert pos['mode']=='animation' and not pos['playing'] and pos['time']==at,pos
        else:
            page.wait_for_function('!!window.svgLive2D')
            assert page.evaluate('[svgLive2D.playing,svgLive2D.actor.time]')==[False,at],page.url
    finally:
        page.close()


def same_position(p,folder,at):
    for target in ['editor','player']:
        time_link(p,target,folder/(target+'.html'),at,player=target=='player')


def exercise(p,build,out,card,proof):
    name=card['id']
    folder=build/'workshop'/name
    p.goto((folder.parent/'index.html').as_uri()+'#'+name)
    p.wait_for_selector('#canvas > div')
    p.wait_for_function("name=>document.querySelector('#examples [aria-pressed=true]')?.value===name",arg=name)
    for href in p.locator('a:visible').evaluate_all("a=>a.map(e=>e.getAttribute('href'))"):
        target=(folder.parent/href.split('#')[0]).resolve()
        assert build in target.parents and target.is_file(),href
    assert p.evaluate('window.captureRequests')==0
    assert p.locator('#save').is_disabled()
    assert check_downloads(p,folder.parent)==3+int((folder/'open.svg').is_file())+int(card.get('revision',False))
    p.locator('#toggle').click()
    p.wait_for_function("t=>Number(document.querySelector('#time').value)!==t",arg=card['at'])
    p.locator('#toggle').click()
    p.locator('#marks button').first.click()
    assert p.locator('#marks button').first.get_attribute('aria-pressed')=='true'
    p.locator('#versions [value=start]').click()
    p.locator('#versions [value=complete]').click()
    assert p.locator('#canvas > div').count()==1
    p.locator('#change').fill('{"keys":{"params":{"__missing__":[[0,1]]}}}')
    p.locator('#apply').click()
    assert p.locator('#result.error').is_visible()
    assert p.locator('#save').is_disabled()
    p.locator('#reset').click()
    form=p.locator('#change').input_value()
    if card.get('alternate'):
        p.locator('#alternate').click()
        assert p.locator('#save').is_enabled(),p.locator('#result').inner_text()
        trial=p.locator('#canvas').screenshot(animations='disabled')
        (out/(name+'-alternate.png')).write_bytes(trial)
        if name=='arm':
            assert float(p.locator('#time').input_value())==.5
            assert '越过网格' not in p.locator('#result').inner_text()
            rough=json.loads(p.locator('#change').input_value())
            del rough['mesh']
            p.locator('#change').fill(json.dumps(rough))
            p.locator('#apply').click()
            assert 'sleeve · 轮廓越过网格' in p.locator('#result').inner_text()
            clipped=p.locator('#canvas').screenshot(animations='disabled')
            assert clipped!=trial
            (out/'arm-clipped.png').write_bytes(clipped)
            p.locator('#alternate').click()
            assert p.locator('#canvas').screenshot(animations='disabled')==trial
        with TemporaryDirectory() as tmp:
            edited=save_edit(p,Path(tmp))
            replay(build,folder,edited,folder/'project.svgrig.json',p.locator('#change').input_value(),False)
        p.locator('#versions [value=complete]').click()
        assert trial!=p.locator('#canvas').screenshot(animations='disabled')
        p.locator('#reset').click()
        assert not p.locator('#save').is_enabled() and form==p.locator('#change').input_value()
    else:
        assert not p.locator('#alternate').is_visible()
    p.locator('#apply').click()
    assert p.locator('#save').is_enabled(),p.locator('#result').inner_text()
    assert p.locator('#versions [aria-pressed=true]').get_attribute('value')=='draft'
    t=p.locator('#time').input_value()
    assert abs(float(t)-card['at'])<=.001,(name,t)
    def picture(version):
        p.locator('#versions [value='+version+']').click()
        assert p.locator('#time').input_value()==t
        image=p.locator('#canvas').screenshot(animations='disabled')
        (out/(name+'-'+version+'.png')).write_bytes(image)
        p.locator('#time').dispatch_event('input')
        repeated=p.locator('#canvas').screenshot(animations='disabled')
        assert repeated==image,(name,version,'切换和直接定位到同一帧的像素有差异')
        return hashlib.sha256(image).hexdigest()
    changed=picture('draft')
    assert changed!=picture('complete'),(name,'试算后画面没有变化')
    assert changed==picture('draft'),(name,'重复试算帧不一致')
    p.locator('#focus').click()
    assert p.locator('#time').input_value()==t
    focused=p.locator('#canvas').screenshot(animations='disabled')
    (out/(name+'-focus.png')).write_bytes(focused)
    assert hashlib.sha256(focused).hexdigest()!=changed,name
    p.locator('#versions [value=complete]').click()
    fixed=p.locator('#canvas').screenshot(animations='disabled')
    (out/(name+'-focus-complete.png')).write_bytes(fixed)
    assert fixed!=focused,(name,'局部没有覆盖调整部位')
    p.locator('#versions [value=draft]').click()
    assert p.locator('#canvas').screenshot(animations='disabled')==focused,name
    p.locator('#focus').click()
    assert p.locator('#canvas').screenshot(animations='disabled')==(out/(name+'-draft.png')).read_bytes(),name
    if name=='ribbon':
        base=Image.open(out/'ribbon-complete.png').convert('RGB')
        draft=Image.open(out/'ribbon-draft.png').convert('RGB')
        box=ImageChops.difference(base,draft).getbbox()
        assert box and box[1]>=base.height*.19 and box[3]>base.height*.8,('夹扣变化或带梢没有回摆',box)
        p.set_viewport_size({'width':390,'height':820})
        resized=p.locator('#canvas').screenshot(animations='disabled')
        p.locator('#time').dispatch_event('input')
        assert resized==p.locator('#canvas').screenshot(animations='disabled'),'缩放后出现网格接缝'
        p.set_viewport_size({'width':1180,'height':810})
    same_position(p,folder,card['at'])
    with TemporaryDirectory() as tmp:
        edited=save_edit(p,Path(tmp))
        p.locator('#change').fill('{}')
        assert p.locator('#save').is_disabled() and p.locator('#versions [value=draft]').is_disabled()
        frames=replay(build,folder,edited,folder/'project.svgrig.json',form,proof)
        visit(p,build,'start.html')
        p.locator('#file').set_input_files(edited)
        p.wait_for_function('s=>studio.snapshot().title===s',arg=card['name'])
        assert p.evaluate('studio.snapshot().revision')==json.loads(edited.read_bytes())['revision']
    samples=round_trip(p,build,folder,card)
    p.goto((folder/'player.html').as_uri()+'?autoplay=0&render=svg')
    p.wait_for_function('!!window.svgLive2D')
    times=[0,card['time'],card['duration']*.7,card['duration'],card['time']]
    assert p.evaluate(SAMPLE,times)==samples,name
    assert not any(x['folded'] for x in samples),name
    return dict(id=name,at=float(t),auditFrames=frames,changed=changed,poses=len(times))


def open_workshop(p,build,out):
    url=(build/'workshop/index.html').as_uri()
    p.goto(url)
    p.wait_for_selector('#canvas > div')
    cases=p.evaluate("""()=>JSON.parse(document.querySelector('#cases').textContent).map(e=>({
      id:e.id,name:e.complete.title,at:e.at,time:e.at,duration:e.complete.animation.duration,revision:!!e.revision,alternate:!!e.alternate}))""")
    assert {'owl','cat','arm','ribbon'}<={c['id'] for c in cases}
    for width in [320,390,760,940,1180,1440]:
        p.set_viewport_size({'width':width,'height':860})
        p.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        if width in (390,1180,1440):
            p.screenshot(path=out/f'制作台-{width}.png',full_page=True)
    p.set_viewport_size({'width':1180,'height':810})
    for entry in p.locator('#examples button').all():
        project=entry.get_attribute('value')
        dest=entry.evaluate("""e=>{e.click();return document.querySelector('#project').getAttribute('href')}""")
        assert dest==project+'/project.svgrig.json', (project,dest)
    return cases


def check_workshop(p,build,out,proof=False):
    cases=open_workshop(p,build,out)
    rows=[]
    for card in cases:
        print('试作',card['id'],flush=True)
        rows.append(exercise(p,build,out,card,proof))
    p.goto((build/'workshop/take-lab.html').as_uri())
    p.wait_for_selector('#tracks input[value=yaw]')
    assert p.evaluate('window.captureRequests')==0
    (out/'workshop.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
    return rows


def workshop_browser(api,gpu):
    if not gpu:
        return browser_for(api)
    browser=api.chromium.launch(channel='chrome',args=[x for x in CHROME_FLAGS if x!='--disable-gpu'])
    features=browser.new_browser_cdp_session().send('SystemInfo.getInfo')['gpu']['featureStatus']
    status={k:features[k] for k in ['gpu_compositing','rasterization','webgl']}
    print(browser.version,status,flush=True)
    assert all(status[k].startswith('enabled') for k in ['gpu_compositing','rasterization']),status
    return browser


def workshop_page(browser):
    page=browser.new_page(offline=True)
    page.set_default_timeout(16000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:300]))
    page.on('request',lambda req:errors.append(req.url) if req.url.startswith(('http:','https:')) else None)
    page.add_init_script("""window.captureRequests=0;
      if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{
        window.captureRequests++;throw Error('本页不应申请设备');
      }""")
    return page,errors


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('folder',type=Path)
    ap.add_argument('output',type=Path)
    ap.add_argument('--proof',action='store_true')
    ap.add_argument('--gpu',action='store_true',help='用本机 Chrome 和硬件栅格验证，不接受软件回退')
    args=ap.parse_args()
    args.output.mkdir(parents=True)
    with sync_playwright() as api:
        browser=workshop_browser(api,args.gpu)
        page,errors=workshop_page(browser)
        check_workshop(page,args.folder.resolve(),args.output.resolve(),args.proof)
        browser.close()
        assert not errors,errors
