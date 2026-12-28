"""Exercise the editor's direct bone, slot and order tracks, reopened runtime and HTTP reader."""
import argparse
import json
import math
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.request import urlopen
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, screenshot_surface, truth_page
from test_material_browser import asset
from test_motion_events_browser import cli

ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70"><defs>
<linearGradient id="leaf"><stop stop-color="#437f83"/><stop offset="1" stop-color="#b1d7b1"/></linearGradient></defs>
<g id="brooch"><g id="layers"><circle id="red" cx="74" cy="31" r="15" fill="#b63b47"/>
<circle id="blue" cx="80" cy="37" r="15" fill="#3483af"/></g>
<g id="stem"><path d="M16 19 Q28 9 43 18 Q34 27 16 19Z" fill="url(#leaf)" stroke="#194850"/></g>
<g id="pin"><circle cx="23" cy="48" r="8" fill="#dda028"/></g>
<g id="ribbon"><path d="M12 40 L34 46 L30 54 L23 51 L16 56 Z" fill="#b8639c"/></g></g></svg>'''
SIZE=(200,140)


def fixture(tmp):
    s=tmp/'brooch.svg';s.write_text(ART,encoding='utf8');m=import_project(s)
    m['animation']={'duration':2,'loop':True,'tracks':{'sway':[[0,0,'linear'],[1,1,'linear'],[2,0]]}}
    m['pose']={'sway':0};m['rig']['parameters']={'sway':{'min':0,'max':1,'default':0}}
    m['rig']['bones']=[{'id':'pivot','x':16,'y':19,'angle':0,'length':27,'drivers':{'x':[{'parameter':'sway','gain':4}]}},
                       {'id':'end','parent':'pivot','x':27,'y':0,'angle':0,'length':4}]
    m['rig']['skins']=[{'id':'stem-skin','target':'stem','weights':{'pivot':1}}]
    m['rig']['slots']=[{'id':'decor','choices':{'pin':'pin','ribbon':'ribbon'},'active':'pin'}]
    p=tmp/'brooch.json';p.write_text(json.dumps(m),encoding='utf8');return p


def edit(page):
    page.get_by_text('骨、附件与绘序属性帧',exact=True).click()
    f=lambda k:page.locator(f'[data-prop="{k}"]')
    page.get_by_text('从所选 SVG 分组建立局部绘序',exact=True).click()
    page.evaluate("studio.dispatch({op:'selection.set',ids:['layers']})")
    f('children').click();assert f('members').input_value()=='red, blue'
    f('rule').fill('overlap');f('createOrder').click()
    page.wait_for_function("studio.snapshot().rig.orders?.[0]?.id==='overlap'")

    def write(key,kind,target,channel,time,value,clip=''):
        f('clip').select_option(clip)
        f('track').select_option(key if f('track').locator(f'option[value="{key}"]').count() else '')
        f('kind').select_option(kind);f('target').select_option(target);f('channel').select_option(channel)
        f('id').fill(key);f('time').fill(str(time))
        if kind=='slot':f('choice').select_option(value)
        else:f('number' if kind in ('bone','projection') else 'order').fill(str(value))
        f('write').click()
        page.wait_for_function("""([clip,id,t,v])=>{const a=studio.snapshot().animation,owner=clip?a.clips.find(c=>c.id===clip):a;
            return owner.propertyTracks?.find(r=>r.id===id)?.keys.some(k=>k[0]===t&&JSON.stringify(k[1])===JSON.stringify(v));}""",
            arg=[clip,key,time,value.split(',') if kind=='order' and value else None if value=='' else value])

    for at,v in [(0,0),(1,65),(2,0)]:write('turn','bone','pivot','angle',at,v)
    for at,v in [(0,1),(.5,0),(1,-1),(2,1)]:write('flip','projection','end','scaleX',at,v)
    for at,v in [(.35,'ribbon'),(1,''),(1.6,'pin')]:write('jewel','slot','decor','attachment',at,v)
    for at,v in [(.5,'blue,red'),(1.5,'')]:write('stack','order','overlap','sequence',at,v)
    page.locator('#undo').click();assert page.evaluate('studio.propertiesAt(1.6).orders.overlap')==['blue','red']
    page.locator('#redo').click();assert page.evaluate('studio.propertiesAt(1.6).orders.overlap') is None
    page.evaluate("studio.dispatch({op:'motion-clip',id:'back',duration:1})")
    for at,v in [(0,-20),(1,10)]:write('second-turn','bone','pivot','angle',at,v,'back')
    write('second-jewel','slot','decor','attachment',0,'pin','back')
    page.evaluate("""studio.dispatch({op:'motion-layer',id:'reverse',clip:'back',offset:1,rate:-1,
        start:.75,end:1.5,fadeIn:.5,weight:1,mode:'add'})""")


def validate_scene(browser,tmp,out):
    p=fixture(tmp);base=tmp/'base.html';pack(p,base,'editor');ui=open_page(browser,base,(1180,880),False)
    edit(ui)
    with ui.expect_download() as dl:ui.locator('#save').click()
    saved=out/'brooch.svgrig.json';dl.value.save_as(saved)
    after=tmp/'player.html';pack(saved,after);player=truth_page(browser,after,SIZE);original=truth_page(browser,base,SIZE)
    frames=[];sheet=Image.new('RGBA',(SIZE[0]*4,SIZE[1]))
    for t in [0,.49,.5,.99,1,1.25,1.5,1.6,2,.5]:
        img=screenshot_surface(player,t);a=ui.evaluate('t=>studio.propertiesAt(t)',t);diag=player.evaluate('t=>renderTruth(t).modeling',t)
        assert a==diag['properties']==cli('properties',saved,t)
        angle=a['bones']['pivot']['angle'];drive=t if t<1 else 2-t
        tip=[16+4*drive+27*math.cos(math.radians(angle)),19+27*math.sin(math.radians(angle))]
        actual=diag['bones']['end'][4:6];assert np.max(np.abs(np.array(tip)-actual))<1e-8
        x,y,*_=diag['bones']['end']
        assert abs(x*math.cos(math.radians(angle))+y*math.sin(math.radians(angle))-(2*abs(t-1)-1))<1e-8
        slot=diag['slots']['decor'];slot_pixel=img[2*48,2*23].tolist()
        assert slot_pixel=={'pin':[221,160,40,255],'ribbon':[184,99,156,255],None:[0,0,0,0]}[slot],(t,slot,slot_pixel)
        overlap=img[2*33,2*77].tolist()
        assert overlap==([182,59,71,255] if .5<=t<1.5 else [52,131,175,255]),(t,overlap)
        assert difference(img,pixels(asset(ui,time=t,width=SIZE[0],height=SIZE[1])))['max']==0
        if t in (0,2):assert difference(img,screenshot_surface(original,t))['max']==0
        if len(frames)<9 and t in (0,.5,1,1.6):
            i=[0,.5,1,1.6].index(t);sheet.paste(Image.fromarray(img.astype('uint8')),(SIZE[0]*i,0))
        frames.append({'t':t,'angle':angle,'worldTip':actual,'slot':slot,'sampledSlot':slot_pixel,'overlap':overlap})
    assert frames[3]['slot']=='ribbon' and frames[4]['slot']=='pin'
    sheet.save(out/'poses.png')
    proc=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(saved),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        endpoint=proc.stdout.readline().strip()
        with urlopen(endpoint+'/api/properties?time=1',timeout=8) as response:live=json.load(response)
        assert live==ui.evaluate('studio.propertiesAt(1)')
    finally:proc.terminate();proc.wait(timeout=8)
    for page in [player,original,ui]:page.close()
    return frames


def character(browser,tmp,out):
    src=HERE/'examples/performance-evidence/mouse-speech.svgrig.json';file=tmp/'mouse.json';shutil.copyfile(src,file)
    base=tmp/'mouse-base.html';pack(file,base)
    cmd={'op':'property-set','id':'mouth-authored','value':{'kind':'slot','target':'mouth-contact','channel':'attachment','keys':[[.3,'shut'],[2.5,'open']]}}
    cli('apply',file,'-',command=cmd);pose=tmp/'mouse-pose.html';pack(file,pose)
    view=[240,454,152,82];size=(304,164);pages=[truth_page(browser,k,size,view) for k in (base,pose)]
    sheet=Image.new('RGBA',(size[0]*2,size[1]*2));stats=[]
    for i,t in enumerate([0,.48]):
        imgs=[screenshot_surface(p,t) for p in pages];diff=difference(*imgs)
        if i:assert diff['over8']>100,diff
        else:assert diff['max']==0
        for j,im in enumerate(imgs):sheet.paste(Image.fromarray(im.astype('uint8')),(i*size[0],j*size[1]))
        stats.append({'t':t,'imageDifference':diff,'slots':[p.evaluate('t=>renderTruth(t).modeling.slots',t) for p in pages]})
    sheet.save(out/'mouse-mouth.png');(out/'mouse-commands.json').write_text(json.dumps(cmd,indent=2),encoding='utf8')
    for p in pages:p.close()
    return stats


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output.resolve()
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(temp);result={'frames':validate_scene(b,tmp,out),'mouse':character(b,tmp,out)}
    (out/'checks.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(result['mouse'])
