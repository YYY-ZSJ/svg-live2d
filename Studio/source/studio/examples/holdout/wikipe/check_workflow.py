"""Exercise the registered adornment motion with a manual structure and compare it to native SVG."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT))
from import_svg import import_project
from observe import browser_for,open_page,pack,screenshot
from verify_head import picture,diff

CASE=Path(__file__).resolve().parent
def run(model,commands):
    subprocess.run(['node',str(ROOT/'cli.mjs'),'apply',str(model),'-'],input=json.dumps({'op':'batch','commands':commands}),capture_output=True,text=True,encoding='utf8',check=True)


def prepare(path,svg,motion):
    m=import_project(svg);m['title']='Wikipe-tan · 发饰摆动'
    m['provenance']['motion']='Codex 由原画确认可见发饰组与转轴；驱动关系和关键帧手工配置。'
    m['workspace']={'playing':False,'time':0,'mode':'animation'}
    path.write_text(json.dumps(m,ensure_ascii=False),encoding='utf8')
    x,y=motion['referenceRoot'];tx,ty=motion['referenceTip'];keys=motion['keys']
    parameter=lambda id,lo,hi:{'op':'param.set','id':id,'value':{'min':lo,'max':hi,'default':0}}
    run(path,[parameter('control',-1,1),parameter('sway',-6,6),
              {'op':'skeleton.set','value':{'id':'ornament','x':x,'y':y,'angle':math.degrees(math.atan2(ty-y,tx-x)),'length':math.hypot(ty-y,tx-x),'drivers':{'angle':[{'parameter':'sway','gain':1}]}}},
              {'op':'skin.set','value':{'id':'pin','target':motion['foregroundGroup'],'weights':{'ornament':1}}},
              {'op':'track','name':'control','keys':[[t,v/6,'linear'] for t,v in keys]}])
    return m


def render_reference(page,source,motion):
    page.goto(source.as_uri());page.evaluate("""([x,y,w,h])=>{const s=document.documentElement;s.setAttribute('width',w);s.setAttribute('height',h);s.setAttribute('viewBox',[x,y,w,h].join(' '));}""",motion['view'])


def exercise(out):
    reg=json.loads((CASE/'freeze.json').read_text('utf8'))
    ref=json.loads((CASE/'reference.json').read_text('utf8'));motion=ref['motion'];src=CASE/reg['original']
    assert hashlib.sha256(src.read_bytes()).hexdigest()==reg['originalSha256']
    model=out/'wikipe.svgrig.json'
    with TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(tmp);base=tmp/'base.json';prepare(base,src,motion)
        editor=tmp/'editor.html';pack(base,editor,'editor')
        # Author the driver through the actual form. Both axes have zero as neutral.
        ui=open_page(browser,editor,(1000,750),capture=False)
        panel=ui.locator('details').filter(has=ui.get_by_text('参数驱动曲线',exact=True))
        panel.locator('summary').click()
        panel.locator('[data-target]').select_option('sway');panel.locator('[data-source]').select_option('control')
        panel.get_by_role('button',name='保存驱动').click()
        ui.wait_for_function("studio.snapshot().rig.parameterDrivers?.[0]?.source==='control'")
        assert ui.locator('#param-sway').is_disabled()
        ui.evaluate('studio.seek(1)')
        assert ui.evaluate('studio.observe().pose.sway')==6
        before=ui.locator('#drawing').screenshot()
        ui.evaluate("studio.dispatch({op:'style',id:'path6070',name:'fill',value:'#aad4d9'})")
        edited=ui.locator('#drawing').screenshot()
        assert before!=edited
        ui.locator('#undo').click();assert ui.locator('#drawing').screenshot()==before
        ui.locator('#redo').click();assert ui.locator('#drawing').screenshot()==edited
        with ui.expect_download() as download:ui.locator('#save').click()
        download.value.save_as(model)
        ui.close()
        fresh=tmp/'fresh.html';player=tmp/'player.html';pack(model,fresh,'editor');pack(model,player)
        e=open_page(browser,fresh,(400,760));p=open_page(browser,player,(400,760))
        native=browser.new_page(viewport={'width':400,'height':760},device_scale_factor=1);render_reference(native,src,motion)
        native.evaluate("document.getElementById('path6070').style.fill='#aad4d9'")
        times=[i/12 for i in range(49)];peaks={'maxChannel':0,'pixelsGt2':0,'editorPlayerMaxChannel':0};poses=[]
        for t in times:
            # Piecewise linear track reconstructed independently from the registered key times.
            i=min(int(t),3);v=motion['keys'][i][1];w=motion['keys'][i+1][1];angle=v+(w-v)*(t-i)
            native.evaluate("([id,x,y,a])=>document.getElementById(id).setAttribute('transform','rotate('+a+' '+x+' '+y+')')",[motion['foregroundGroup'],*motion['referenceRoot'],angle])
            for page in [e,p]:assert abs(page.evaluate('t=>studio.seek(t).pose.sway',t)-angle)<1e-9
            expected=picture(screenshot(native));image=picture(screenshot(p))
            d=diff(expected,image);ed=diff(image,picture(screenshot(e)))
            peaks['maxChannel']=max(peaks['maxChannel'],d['max_rgb']);peaks['pixelsGt2']=max(peaks['pixelsGt2'],d['pixels_gt2'])
            peaks['editorPlayerMaxChannel']=max(peaks['editorPlayerMaxChannel'],ed['max_rgb'])
            if t in [0,1,2,3,4]:poses.append(image.crop(tuple(motion['roi'])))
        sheet=Image.new('RGB',(sum(i.width for i in poses),poses[0].height),'white')
        for i,im in enumerate(poses):sheet.paste(im,(i*im.width,0))
        sheet.save(out/'extremes.png')
        assert peaks['editorPlayerMaxChannel']==0
        # Runtime rounds transform components to eight decimals. Retain all observed raster differences.
        assert peaks['pixelsGt2']<20
    scores=json.loads((CASE/'first-pass/score.json').read_text('utf8'))['methods']['consensus']
    count=scores['countsByObject'].get('accessory',0)
    return {'source':reg['originalSha256'],'conditions':{'A':'原 SVG 使用预登记手工轴和原生 rotate','B':'人工确认发饰组/轴，Studio 参数映射 + 刚性骨绑定','C':{'visibleAccessoryCandidates':count,'outcome':'未生成自动发饰绑定' if not count else '已有候选，需另做动作对照'}},
            'editedSource':'path6070 fill','poses':len(times),'project':model.name,'registeredROI':motion['roi'],'errors':peaks,
            'manualTiming':None,'savedAndReopened':True}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    r=exercise(args.output);print(json.dumps(r,ensure_ascii=False))
    (args.output/'workflow.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
