"""PSD 原图位置、同名图层、局部改稿、重开、动画和撤销。"""
import argparse
import base64
import json
import os
import shutil
from pathlib import Path
import subprocess

from PIL import Image
from observe import HERE,browser_for,open_page,sync_playwright
from verify_cli_cost import Calls,compact,read


def fixture(assets,folder):
    editor=folder/'fixture.html'
    subprocess.run(['node',str(HERE/'cli.mjs'),'psd-editor',str(editor),str(assets)],check=True,stdout=subprocess.DEVNULL)
    script=(HERE/'test_psd_actor.mjs').read_text(encoding='utf8').split('export function ')[1]
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,editor,(800,720),False,offline=True)
        assert not page.evaluate('navigator.onLine')
        for update,name in [(False,'base.psd'),(True,'paint.psd')]:
            data=page.evaluate('(function '+script+')',update)
            (folder/name).write_bytes(base64.b64decode(data))


def ids(result):
    return [row[1] for row in result['rows']]


def bind(calls,decoder):
    fresh=calls.call('psd','base.psd',{'limit':10},*decoder,'--out','actor.json','--sheet','parts.png')
    assert fresh['total']==fresh['counts']['textures']==10
    assert fresh['rows'][0][4:]==[[0,0,464,430],'solid/added']
    assert '隐藏' in fresh['rows'][-1][-1]
    eyes=calls.call('psd','actor.json',{'region':[180,90,100,50],'inside':True,'bound':False})
    assert ids(eyes)==['psd-31','psd-32']
    assert [r[3] for r in eyes['rows']]==['未命名图层']*2
    assert eyes['rows'][0][4]==[200,106,212,124] and eyes['rows'][1][4]==[252,106,264,124]
    arm=calls.call('psd','actor.json','-',stdin=b'{"region":[92,180,95,220],"inside":true,"owner":"psd-20"}')
    assert ids(arm)==['psd-25','psd-26'] and arm['rows'][0][4]==[104,209,181,364]
    spec=dict(rig=[dict(id='arm',root=[159,231],targets=ids(arm)),dict(id='look',root=[232,115],targets=ids(eyes))],
              cues=[dict(id='look-up',at=.35,hold=1,out=.4,bones={'look':{'x':223,'y':108}}),
                    {'id':'raise','at':1,'in':.55,'hold':.29,'out':.56,'bones':{'arm':{'angle':27}}}],
              ops=[{'op':'motion-settings','duration':2,'loop':True}],times=[0,.4,1,2])
    reply=calls.call('ai','actor.json','do','-','--out','rig.json','--sheet','motion.png','--brief',
                     stdin=compact(spec).encode())
    assert reply['pixels'][0]==reply['pixels'][-1]==0 and min(reply['pixels'][1:-1])>0
    return reply


def repaint(calls,decoder,folder):
    base=folder/'rig.json'
    before=base.read_bytes()
    spec={'keep':['psd-32'],'remap':{'psd-75':'psd-25'},'status':'changed'}
    request=['psd','paint.psd',spec,'--base','rig.json',*decoder]
    trial=calls.call(*request,'--sheet','compare.png')
    assert trial['mode']=='preview' and ids(trial)==['psd-25']
    assert all(trial['counts'][k]==1 for k in ('added','changed','kept','missing'))
    assert '绑定' in trial['rows'][0][-1] and 'psd-75' in trial['rows'][0][-1]
    actual=calls.call(*request,'--out','after.json','--report','changes.json')
    assert actual['rows']==trial['rows'] and base.read_bytes()==before
    old,new=json.loads(before),read(folder/'after.json')
    assert old['rig']==new['rig'] and old['animation']==new['animation']
    changed=[k for k,v in old['resources'].items() if new['resources'][k]!=v]
    assert changed==['psd/psd-25.png'] and len(new['resources'])==11
    assert read(folder/'changes.json')['report']['missing']==['psd-54']
    bound=calls.call('psd','after.json',{'bound':True})
    assert ids(bound)==['psd-25','psd-26','psd-31','psd-32']
    compare=calls.call('ai','after.json','see',{'times':[0,.4,1,2]},'--compare','rig.json','--sheet','check.png')
    assert min(compare['changedPixels'])>0 and compare['changedPixels'][0]==compare['changedPixels'][-1]
    calls.call('export-media','after.json','raised.png','--time','1','--width','464','--height','430')
    with Image.open(folder/'raised.png') as image:
        for xy,rgb in [((112,266),(176,72,48)),((325,268),(38,124,131)),((274,281),(236,187,69))]:
            assert image.getpixel(xy)[:3]==rgb,(xy,image.getpixel(xy))
    return compare['changedPixels']


def filters(check,folder):
    first=check.call('psd','actor.json',{'owner':'psd-20','limit':2})
    assert first['total']==4 and ids(first)==['psd-25','psd-26']
    (folder/'options.json').write_text(compact({'owner':'psd-20','cursor':first['next'],'limit':2}),encoding='utf8')
    second=check.call('psd','actor.json','options.json')
    assert ids(second)==['psd-27','psd-28'] and 'next' not in second
    named=check.call('psd','actor.json',{'q':'未命名','region':[180,90,100,50]})
    assert ids(named)==['psd-31','psd-32']
    hidden=check.call('psd','after.json',{'ids':['psd-54']})
    assert ids(hidden)==['psd-54'] and '隐藏' in hidden['rows'][0][-1]


def history(check,folder):
    shutil.copyfile(folder/'after.json',folder/'work.json')
    for op,name in [('undo','rig.json'),('redo','after.json')]:
        check.call(op,'work.json')
        restored,expected=read(folder/'work.json'),read(folder/name)
        for key in ('source','resources','rig','animation','pose'):
            assert restored[key]==expected[key],(op,key)


def rejects(check,folder,decoder):
    original=(folder/'actor.json').read_bytes()
    for args in [
        ['base.psd','--out','actor.json',*decoder],
        ['base.psd','--report','both.json','--out','both.json',*decoder],
        ['actor.json',{'limit':0}],
        ['actor.json',{'ids':['psd-999']}],
        ['actor.json',{'geometry':True}],
        ['paint.psd',{'remap':{'psd-75':'psd-300'}},'--base','rig.json',*decoder]
    ]:
        error=check.call('psd',*args,fail=True)
        assert error.get('ok') is False and error.get('error'),args
    assert original==(folder/'actor.json').read_bytes() and not (folder/'both.json').exists()


def public_layers(assets,samples,folder,checks):
    from test_psd_reference import run as panel_reference,CASES
    reference=folder/'panel'
    panel_reference(folder/'fixture.html',samples,reference)
    compared={}
    for name,(_,paths) in CASES.items():
        result=checks.call('psd',str(samples/(name+'.psd')),'--assets',str(assets),
                           '--out',name+'.json','--sheet',name+'-layers.png')
        counts=result['counts']
        assert counts['paths']==paths and counts['textures']+paths==result['total']
        checks.call('export-media',name+'.json',name+'.png','--rasterizer','tiled')
        with Image.open(folder/(name+'.png')) as actual,Image.open(reference/(name+'.png')) as expected:
            assert actual.size==expected.size and actual.convert('RGBA').tobytes()==expected.convert('RGBA').tobytes(),name
        compared[name]=dict(paths=paths,textures=counts['textures'],samePixels=True)
    return compared


def run(assets,folder,tokens,samples=None):
    encoder=None
    if tokens:
        import tiktoken
        encoder=tiktoken.get_encoding('o200k_base')
    folder.mkdir(parents=True)
    fixture(assets,folder)
    decoder=['--assets',os.path.relpath(assets,folder).replace(os.sep,'/')]
    calls,check=Calls(folder,encoder),Calls(folder,encoder)
    motion=bind(calls,decoder)
    pixels=repaint(calls,decoder,folder)
    filters(check,folder)
    history(check,folder)
    rejects(check,folder,decoder)
    report=dict(encoding='o200k_base' if tokens else None,request='UTF-8 JSON argv + LF + stdin',reply='stdout UTF-8',
                workflow=calls.result(),motion=motion,changedPixels=pixels,undo=True,redo=True,filterChecks=4,negativeChecks=6)
    if samples:report['public']=public_layers(assets,samples.resolve(),folder,check)
    (folder/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(compact({k:v for k,v in report['workflow'].items() if k!='steps'}))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--tokens',action='store_true')
    parser.add_argument('--samples',type=Path,help='另与离线面板逐像素比对四份已登记的公开 PSD')
    options=parser.parse_args()
    run(options.assets.resolve(),options.output.resolve(),options.tokens,options.samples)
