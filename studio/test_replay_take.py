"""Reproduce a mixed motion on two clean copies using one immutable build and independently decoded pixels."""
import argparse
import io
import json
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page
from replay_take import compare,read_report

SOURCE=HERE/'examples/mouse-head.svgrig.json'
SCRIPT={'schema':1,'commands':[
    {'op':'selection.set','ids':['hair_front_B1']},
    {'op':'attr','id':'hair_front_B1','name':'opacity','value':'.78'},
    {'op':'motion-clip','id':'response','duration':1,'tracks':{'roll':[[0,-3,'linear'],[.4,4,'linear'],[1,-1]]},
     'events':[{'id':'lift','time':.25,'name':'抬起'},{'id':'land','time':.75,'name':'放下'}]},
    {'op':'motion-layer','id':'back','clip':'response','rate':-1,'offset':1,'start':.5,'end':2.5,'loop':True,'weight':.75,'fadeIn':.2,'fadeOut':.2,'mode':'add'},
    {'op':'motion-event','id':'origin','time':0,'payload':{'index':0}},
    {'op':'physics-set','id':'fringe','target':'hair_front_B1','anchor':'strand','driver':'roll','kind':'bend','gain':2,'frequency':1.8,'damping':.4,'initial':'cycle'},
    {'op':'undo'},{'op':'redo'}],
    'timeline':{'start':0,'end':5,'fps':6,'includeEnd':True},'inspect':['hair_front_B1'],
    'views':[{'id':'角色','view':[34,45,712,640],'width':140,'height':126},{'id':'发梢','view':[252,220,227,215],'width':127,'height':120}],
    'eventWindows':[{'from':0,'to':5,'includeStart':True},{'from':2.3,'to':.8},{'from':4.95,'to':5.2}]}


def command(engine,*args,code=0):
    out=subprocess.run(['node',str(engine/'cli.mjs'),*map(str,args)],capture_output=True,encoding='utf8')
    assert out.returncode==code,(out.returncode,out.stdout,out.stderr)
    return out


def offline(engine,source,tmp,spec,ui_zip):
    html=tmp/'editor.html';command(engine,'pack',source,html,'editor')
    with sync_playwright() as api,browser_for(api) as browser:
        p=open_page(browser,html,(1150,820),False);before=p.evaluate('studio.replayIdentity()')
        script={**spec,'base':{k:v for k,v in before.items() if k!='modulesSha256'}}
        p.get_by_text('命令重放与画面对照',exact=True).click();f=lambda k:p.locator(f'[data-replay="{k}"]')
        f('pin').click();assert json.loads(f('script').input_value())['base']==before
        f('script').fill(json.dumps(script,ensure_ascii=False))
        with p.expect_download(timeout=120000) as dl:f('run').click()
        dl.value.save_as(ui_zip);assert before==p.evaluate('studio.replayIdentity()')
        for s,err in [({**script,'base':{'sourceFingerprint':'changed'}},'基线'),({**script,'commands':[*script['commands'],{'op':'unknown'}]},'命令 9')]:
            error=p.evaluate('async s=>{try{await studio.replay(s);return null}catch(e){return e.message}}',s);assert err in error,error
        assert before==p.evaluate('studio.replayIdentity()')
    return script


def verify(out):
    with tempfile.TemporaryDirectory() as t:
        tmp=Path(t);engine=tmp/'engine';engine.mkdir()
        # Concurrent editing of the working tree must not give the two captures different renderer code.
        for suffix in ['*.mjs','*.py','*.html','*.css']:
            for f in HERE.glob(suffix):shutil.copyfile(f,engine/f.name)
        source_a,source_b=tmp/'one.json',tmp/'two.json'
        for p in [source_a,source_b]:shutil.copyfile(SOURCE,p)
        ui=tmp/'ui.zip';script=offline(engine,source_a,tmp,SCRIPT,ui)
        spec_file=out/'mouse-script.json';spec_file.write_text(json.dumps(script,indent=2,ensure_ascii=False),encoding='utf8')
        take=tmp/'cli.zip';run=json.loads(command(engine,'replay',source_b,spec_file,take,'--against',ui).stdout)
        assert run['comparison']['match'] and run['images']==62
        assert source_a.read_bytes()==source_b.read_bytes()==SOURCE.read_bytes()
        report=read_report(take);events=report['events'];assert report['inspect'][0]['attrs']['opacity']=='.78'
        assert [e['id'] for e in events[0]['hits']]==['origin','land','lift','land','lift','origin']
        assert [e['id'] for e in events[1]['hits']]==['lift','land','lift'] and [e['direction'] for e in events[1]['hits']]==[1,1,1]
        assert [e['id'] for e in events[2]['hits']]==['origin']
        for v in report['views']:
            assert v['frames'][0]['rgbaSha256']==v['frames'][-1]['rgbaSha256']
            assert len(set(f['rgbaSha256'] for f in v['frames']))>18
        # A different command and deliberately modified pixel bytes must each produce an independent failure.
        changed={**script,'commands':[{**c,'value':'.25'} if c['op']=='attr' else c for c in script['commands']]}
        wrong=tmp/'changed.json';wrong.write_text(json.dumps(changed),encoding='utf8')
        difference=json.loads(command(engine,'replay',source_b,wrong,tmp/'changed.zip','--against',ui,code=2).stdout)
        assert not difference['comparison']['match'] and any(isinstance(x,dict) and 'rgbaSha256' in x['different'] for x in difference['comparison']['firstDifferences'])
        corrupt=tmp/'altered.zip';first=report['views'][0]['frames'][0]['name']
        with zipfile.ZipFile(take) as a,zipfile.ZipFile(corrupt,'w') as z:
            for k in a.namelist():z.writestr(k,a.read(k) if k!=first else a.read(report['views'][0]['frames'][1]['name']))
        try:read_report(corrupt);raise AssertionError('应拒绝被替换的 PNG')
        except ValueError as e:assert first in str(e)
        assert compare(read_report(ui),report)['match']
        sheet=Image.new('RGBA',(140*4,246))
        with zipfile.ZipFile(take) as z:
            for j,v in enumerate(report['views']):
                for i,n in enumerate([0,6,10,18]):
                    with Image.open(io.BytesIO(z.read(v['frames'][n]['name']))) as im:sheet.paste(im,(i*140,j*126))
        sheet.save(out/'mouse-views.png')
        rows=[{'view':v['id'],'size':[v['width'],v['height']],'times':[f['time'] for f in v['frames']],
               'rgbaSha256':[f['rgbaSha256'] for f in v['frames']]} for v in report['views']]
        summary={'base':report['base'],'result':report['result'],'browser':report['browser'],'trace':report['trace'],
                 'images':run['images'],'views':rows,'events':events,'comparison':run['comparison'],
                 'changedCommand':difference['comparison'],'corruptPngDetected':True,'sourcesUnmodified':True}
        (out/'checks.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False),encoding='utf8')
        return {'images':run['images'],'events':run['eventHits'],'changesDetected':difference['comparison']['mismatchCount']}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);out=p.parse_args().output.resolve()
    out.mkdir(parents=True,exist_ok=True);print(json.dumps(verify(out),ensure_ascii=False))
