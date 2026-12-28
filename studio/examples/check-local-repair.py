"""小狐局部返修。复现无画面变化和插值越界，核对撤销、重开与交换。"""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from verify_cli_cost import Calls, compact, read

LEFT, RIGHT = 'ParamEyeLOpen', 'ParamEyeROpen'
REGION = [90, 140, 220, 105]
TRACK = dict(kind='tracks', clip='wink', q=RIGHT, at=.5)
WINDOW = dict(frames=[0,60], fps=60, change=dict(only=[20,40], minPeak=1000))


def setup(folder):
    source = "import {fox} from './example-fox.mjs'; console.log(JSON.stringify(fox()))"
    original = subprocess.check_output(['node','--input-type=module','-e',source],cwd=STUDIO)
    (folder/'fox.json').write_bytes(original)
    motion = dict(Version=3, Meta=dict(Duration=1,Fps=60,Loop=False,FadeInTime=0,FadeOutTime=0,
        CurveCount=2,TotalSegmentCount=6,TotalPointCount=8,AreBeziersRestricted=False,UserDataCount=0,TotalUserDataSize=0),
        Curves=[dict(Target='Model',Id='EyeBlink',Segments=[0,1,0,.25,.7,0,.5,.35,0,.75,.7,0,1,1]),
                dict(Target='Parameter',Id=LEFT,Segments=[0,1,0,.5,.2,0,1,1])])
    (folder/'wink.motion3.json').write_text(compact(motion),encoding='utf8')
    options = dict(id='wink',layer='preview',groups={'EyeBlink':[LEFT,RIGHT]},requireClean=True)
    Calls(folder,None).call('asset','import','fox.json','wink.motion3.json','work.json','--stdin',
                            stdin=compact(options).encode())


def revise(cli, folder):
    entry = cli.call('ai','help','--find','没动+窗外误改+保护前后')
    keys = entry['samples']['keys guard']['keys']
    track = cli.call('ai','work.json','find',TRACK)
    assert track['items'][0]['member']==RIGHT
    initial = (folder/'work.json').read_bytes()
    request = dict(revision=track['revision'],region=REGION,keys=keys)
    base = ['ai','work.json','do',request,'--brief']
    guard = keys.pop('guard')
    keys['params']['blink'][0][1] = .15
    three = dict(frames=[1,3],fps=4,change=dict(only=[2,2],minPeak=1000))
    still = cli.call(*base,'--audit',three,'--apply','--sheet','still.png',fail=True)
    assert still['audit']['first'][0]['code']=='change-missing'
    keys['params']['blink'][0][1] = 0
    spill = cli.call(*base,'--audit',WINDOW,'--apply','--report','spill.json','--sheet','spill.png',fail=True)
    assert spill['audit']['first'][0]['code']=='change-spill'
    assert (folder/'work.json').read_bytes()==initial and not (folder/'work.json.bak').exists()
    peak = cli.call('ai','spill.json','issues',dict(code='change-spill',at='peak',params=['blink']))
    assert not peak['items'][0]['inside']
    keys['guard'] = guard
    request['expect'] = [dict(at=.5,values=dict(blink=.465))]
    request['times'] = [18/60,19/60,.5,41/60]
    saved = cli.call(*base,'--audit',WINDOW,'--out','fixed.json','--html','studio.html',
                     '--sheet','fixed.png','--matte','dark','--report','check.json')
    change = saved['audit']['change']
    assert saved['audit']['passed'] and change['checked']==61 and change['outside']['pixels']==0
    review = cli.call('ai','check.json','issues',dict(kind='change',at='peak',params=['blink']))
    assert review['items'][0]['frame']==30
    return dict(missing=still['audit']['first'],spill=spill['audit']['first'],peak=peak,change=change)


def reopen(cli,folder):
    shutil.copyfile(folder/'fixed.json',folder/'history.json')
    for action, expected in [('undo','work.json'), ('redo','fixed.json')]:
        cli.call(action,'history.json')
        docs = [read(folder/f) for f in ('history.json',expected)]
        for model in docs:
            del model['history'],model['revision']
        assert docs[0]==docs[1]
    options = dict(id='wink',requireClean=True)
    cli.call('asset','export','fixed.json','motion3','out.motion3.json','--stdin',stdin=compact(options).encode())
    cli.call('asset','import','fox.json','out.motion3.json','again.json','--stdin',
             stdin=compact(dict(**options,layer='preview')).encode())
    audit = dict(frames=[0,60],fps=60,change=dict(maxPixels=0))
    result = cli.call('ai','again.json','see',dict(region=REGION),'--compare','fixed.json',
                      '--audit',audit,'--report','again-proof.json','--brief')['audit']
    assert result['passed'] and result['change']['checked']==61
    return result['change']


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--tokens',action='store_true')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    folder = args.folder.resolve()
    folder.mkdir(parents=True)
    setup(folder)
    cli = Calls(folder,encoder)
    report = revise(cli,folder)
    report['reopen'] = reopen(cli,folder)
    report['cost'] = cli.result()
    (folder/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print(compact({k:v for k,v in report['cost'].items() if k!='steps'}))
