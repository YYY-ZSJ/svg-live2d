"""Verify a two-axis correction on a real shoe against an independent scalar motion over the same mixed rig."""
import argparse
import copy
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,screenshot_surface,truth_page

BASE=HERE/'examples/creation-evidence/allorge.svgrig.json'
AXES={'twist-detail':(-5,3,13),'ankle-lift':(-8,-2,6)}
TICKS=np.arange(9)/4
PATHS=[[3,13,3,8,13,10,3,-5,3],[-2,-2,6,2,6,4.5,-2,-8,-2]]
WINDOWS=[[4,13,13],[-1,6,6]]
VALUE={'move':[11,-7],'angle':9,'scale':[.96,1.12],'opacity':.83}
VIEW=[-12,849,190,190]
SIZE=(380,380)
ID='two-axis-toe'

def setup(m):
    commands=[]
    for (name,(lo,rest,hi)),values in zip(AXES.items(),PATHS):
        commands.extend([{'op':'param.set','id':name,'value':{'min':lo,'default':rest,'max':hi}},
                         {'op':'track','name':name,'keys':[[float(t),v,'linear'] for t,v in zip(TICKS,values)]}])
    axes=[{'parameter':name,'keys':list(span)} for name,span in AXES.items()]
    target=m['rig']['forms'][0]
    commands.append({'op':'form.set','value':{'id':ID,'target':target['target'],'pivot':target['pivot'],'axes':axes,
        'keys':[{'at':[13,6],'value':VALUE}]}})
    return commands

def author(browser,folder):
    guest=folder/'editor.html';pack(BASE,guest,'editor');ui=open_page(browser,guest,(1250,820),False)
    cmds=setup(ui.evaluate('studio.snapshot()'))
    ui.evaluate("commands=>studio.dispatch({op:'batch',commands})",cmds)
    ui.locator('summary').filter(has_text='参数形状、骨骼与附件').click()
    ui.get_by_label('建模类别',exact=True).select_option('form');ui.get_by_label('建模条目',exact=True).select_option(ID)
    def choose(name,values):
        ui.get_by_label('修正影响参数轴',exact=True).select_option(name)
        for label,v in zip(['影响起点','完全生效值','影响终点'],values):ui.get_by_label(label,exact=True).fill(str(v))
        ui.get_by_role('button',name='设置影响范围',exact=True).click()
    def rig():return ui.evaluate('studio.snapshot().rig.forms.at(-1)')
    for name,window in zip(AXES,WINDOWS):choose(name,window)
    correct=rig();assert [a['influence'] for a in correct['axes']]==WINDOWS
    choose('ankle-lift',[4,1,6]);assert rig()==correct and '起点' in ui.locator('#msg').inner_text()
    ui.get_by_role('button',name='清除轴影响范围').click();assert 'influence' not in rig()['axes'][1]
    ui.evaluate("studio.dispatch({op:'undo'})");assert rig()==correct
    ui.evaluate("studio.dispatch({op:'redo'})");assert 'influence' not in rig()['axes'][1]
    choose('ankle-lift',WINDOWS[1]);assert rig()==correct
    with ui.expect_download() as event:ui.locator('#save').evaluate('b=>b.click()')
    saved=folder/'shoe.json';event.value.save_as(saved);ui.close()
    return saved,cmds+[{'op':'form.influence','id':ID,'parameter':k,'range':w} for k,w in zip(AXES,WINDOWS)]

def oracle(t):
    # Independent closed form for the registered positive quarter and its two one-sided ramps.
    twist,lift=[np.interp(t,TICKS,v) for v in PATHS]
    linear=max(0,(twist-3)/10)*max(0,(lift+2)/8)
    return float(linear*max(0,(twist-4)/9)*max(0,(lift+1)/7))

def run(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        folder=Path(tmp);saved,commands=author(browser,folder)
        m=json.loads(saved.read_bytes());ref=copy.deepcopy(m);absent=copy.deepcopy(m);absent['rig']['forms'].pop()
        ref['rig']['parameters']['oracle']={'min':0,'max':1,'default':0};ref['pose']['oracle']=0
        ref['rig']['forms'][-1].update(axes=[{'parameter':'oracle','keys':[0,1]}],keys=[{'at':[1],'value':VALUE}])
        times=[i/24 for i in range(49)];ref['animation']['tracks']['oracle']=[[t,oracle(t),'linear'] for t in times]
        pages=[]
        for i,v in enumerate([m,ref,absent]):
            f=folder/f'{i}.json';f.write_text(json.dumps(v),encoding='utf8');h=folder/f'{i}.html';pack(f,h);pages.append(truth_page(browser,h,SIZE,VIEW))
        errors=[];zero=[];positive=0;chosen=[];first=None
        for i in [*range(49),24,6,0]:
            t=times[i];a,b,base=[screenshot_surface(pg,t) for pg in pages];errors.append(difference(a,b))
            delta=difference(a,base);w=oracle(t)
            if w==0:zero.append(delta['max'])
            if w==1:positive=max(positive,delta['over8'])
            if first is None:first=a.copy()
            if i==48:assert np.array_equal(a,first)
            if i in (6,24,30) and len(chosen)<3:chosen.append(Image.fromarray(a.astype('uint8')).resize((288,288),Image.Resampling.LANCZOS))
        report={'frames':49,'extraSeeks':[1,.25,0],'camera':VIEW,'pixels':SIZE,'ranges':WINDOWS,'axes':AXES,
            'peakVisiblePixelsOver8':positive,'maxOracleChannelError':max(x['max'] for x in errors),'maxPixelsOver8':max(x['over8'] for x in errors),
            'zeroInfluenceSamples':len(zero),'zeroInfluenceComparedToNoCorrection':max(zero),'historyReopen':True}
        print(report,flush=True)
        assert positive>100 and max(zero)==0 and report['maxOracleChannelError']<=2,report
        sheet=Image.new('RGBA',(864,288))
        for i,im in enumerate(chosen):sheet.paste(im,(i*288,0))
        sheet.save(out/'poses.png');(out/'shoe.svgrig.json').write_bytes(saved.read_bytes())
        for name,data in [('checks',report),('commands',{'op':'batch','commands':commands})]:
            (out/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);run(p.parse_args().output)
