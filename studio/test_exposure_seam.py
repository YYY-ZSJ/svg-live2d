"""从错位支点定位一条袖口接缝，重绑后按原区域校样。"""
import argparse
import json
from pathlib import Path
import shutil

import numpy as np
from exposure_seam import compare
from verify_cli_cost import Calls,HERE,compact,read

CASE=HERE/'examples'/'exposure-evidence'/'cloth'/'assistant-review'
TIMES=[i/16 for i in range(17)]+[4]
RULE=dict(front='sleeve',back='upper',region=[56,33,10,14],resolution=140,fps=16,to=1,times=[4])


def channels():
    def alpha(values):
        image=np.zeros((1,len(values),4),np.uint8)
        image[:,:,3]=values
        return image
    base={'mask':alpha([255,255,255,255,0]),'pair':alpha([255,255,255,0,255])}
    current={'pair':alpha([0,4,245,0,0]),'before':alpha([0,20,255,255,255]),
             'front':alpha([0,4,245,0,0]),'back':alpha([0,0,22,0,0])}
    row,priority=compare(current,base,dict(x=6,y=17,unitsPerPixel=.5))
    assert priority==(2,1,1,255) and row['otherPaint']==1 and row['overlap']==1
    assert row['empty']==3 and row['firstLocal']==[6.25,17.25]


def pin(calls):
    request={'pin':dict(target='sleeve',kind='clothing',root=[84,40],tip=[104,40],angle=-40,at=.5)}
    calls.call('ai','arm.svg','do','-','--out','offset.json','--brief',stdin=compact(request).encode())
    shots=dict(times=[0,.5,1])
    calls.call('ai','offset.json','see','-','--sheet','initial.png','--brief',stdin=compact(shots).encode())
    return calls.call('exposure','offset.json','-','seam.json','--seam','--sheet','gap.png','--brief',
                      stdin=compact(RULE).encode())


def repin(calls,index):
    query=dict(region=RULE['region'],tag='circle',detail=True)
    view=calls.call('ai','offset.json','find','-',stdin=compact(query).encode())
    assert len(view['items'])==1 and view['items'][0]['parent']==RULE['front']
    x,y,w,h=view['items'][0]['region']
    old=calls.call('binding-brief','offset.json',dict(table='parts',q='sleeve',status='confirmed'))
    assert len(old['rows'])==1
    change=dict(target='sleeve',kind='clothing',root=[x+w/2,y+h/2],tip=[104,40],replace=old['rows'][0][1],
                note='以浅色袖扣圆心为转轴，保留现有摆动。')
    calls.call('ai','offset.json','do','-','--out','center.json','--brief',stdin=compact(dict(pin=change)).encode())
    result=calls.call('exposure','center.json','seam.json','--seam','--reference','offset.json',
                      '--sheet','fixed.png','--sample',str(index),'--metrics','fixed.json','--brief')
    calls.call('ai','center.json','see','-','--compare','offset.json','--sheet','turn.png','--brief',
               stdin=compact(dict(times=[0,.5,1])).encode())
    return result


def verify(folder,checks):
    initial,after=[read(folder/(n+'.json')) for n in ('offset','center')]
    for key in ('source','animation','pose'):assert initial[key]==after[key],key
    request=dict(times=TIMES,params=['swing1'])
    before=checks.call('ai','offset.json','sample',request)
    assert before['rows']==checks.call('ai','center.json','sample',request)['rows']
    assert min(row[1] for row in before['rows'])==-40
    shutil.copyfile(folder/'center.json',folder/'history.json')
    for op,model in [('undo',initial),('redo',after)]:
        checks.call(op,'history.json')
        actual=read(folder/'history.json')
        for key in ('source','structure','rig','animation','pose'):assert actual[key]==model[key],(op,key)
    for extra in [['--apply-to','invalid.json','--confirm','只读'],['--keep-visible'],['--view','0','0','1','1']]:
        checks.call('exposure','center.json','seam.json','--seam',*extra,fail=True)
    for bad in [dict(front='upper'),dict(front='pivot',back='sleeve'),dict(poses={'错误':{'absent':1}})]:
        checks.call('exposure','center.json',dict(RULE,**bad),'invalid.json','--seam',fail=True)
    assert not (folder/'invalid.json').exists()


def run(folder,tokens):
    encoder=None
    if tokens:
        import tiktoken
        encoder=tiktoken.get_encoding('o200k_base')
    channels()
    folder.mkdir(parents=True)
    shutil.copyfile(CASE/'arm.svg',folder/'arm.svg')
    calls=Calls(folder,encoder)
    before=pin(calls)
    assert read(folder/'seam.json')['rule']['times']==TIMES
    peak=before['peak']
    assert peak['transparent']>0 and peak['otherPaint']>0 and not before['startEmpty'],before
    old=(folder/'offset.json').read_bytes()
    result=repin(calls,peak['index'])
    assert not result['openedFrames'] and not result['startEmpty'],result
    assert result['sheetIndex']==peak['index'] and old==(folder/'offset.json').read_bytes()
    verify(folder,Calls(folder,None))
    selected=read(folder/'fixed.json')['samples'][peak['index']]
    summary=dict(encoding='o200k_base' if tokens else None,request='UTF-8 JSON argv + LF + stdin',
                 reply='stdout UTF-8',workflow=calls.result(),before=before,after=result,
                 sameSample=selected,undo=True,redo=True,trackMatches=len(TIMES),rejects=6)
    (folder/'result.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(compact({k:v for k,v in summary['workflow'].items() if k!='steps'}))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--tokens',action='store_true')
    options=parser.parse_args()
    run(options.output.resolve(),options.tokens)
