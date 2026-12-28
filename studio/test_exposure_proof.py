"""半透明印花折角从画面查找、候选校样到另存、重开及撤销。"""
import argparse
import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image
from cloth_reference import EVIDENCE,fixture as original
from exposure_proof import marked_map,matte_score,score
from test_cloth_paint_frame import index,model
from test_cloth_pattern import spec
from test_cloth_transmission import scene
from verify_cli_cost import Calls,compact,read

REGION=[48,55,20,18]
NOTE='搭片下两段直边属于同一块印花布，保留露出的波纹位置和上方薄纱。'


def fixture(folder):
    for name in ['input','reference','sheer']:
        m=model(folder,'box-tile',damaged=name!='reference',fixed_truth=name=='reference')
        nodes=index(m['source']['svg'])
        nodes['paper'][1]['fill']='none'
        group=nodes['sewing']
        group[1]['opacity']='.72'
        if name=='sheer':nodes['flap'][1]['opacity']='.62'
        group.append(['path',dict(id='veil',d='M26 57Q59 43 81 52L111 96H19Z',fill='#5682ac',opacity='.37')])
        (folder/(name+'.json')).write_text(compact(m)+'\n',encoding='utf8')


def rule():
    r=spec(True)
    del r['roi'],r['times']
    return dict(r,region=REGION,fps=8,evidence='活动搭片从几何印花布角上滑开，薄纱仍盖住布角')


def locate(calls):
    calls.call('ai','input.json','see','-','--sheet','inspect.png',stdin=compact({'times':[0,.5,1,2]}).encode())
    layers={}
    for tag in ['path','g']:
        query=dict(region=REGION,tag=tag,detail=True)
        result=calls.call('ai','input.json','find','-',stdin=compact(query).encode())
        layers.update({n['id']:n for n in result['items']})
    assert layers['flap']['parent']=='moving-detail' and layers['silk']['parent']=='reviewed-garment'
    assert layers['sewing']['declared']['opacity']=='.72' and layers['veil']['declared']['opacity']=='.37'


def workflow(calls,folder):
    locate(calls)
    refused=calls.call('exposure','input.json','-','held.json','--brief',stdin=compact(rule()).encode())
    assert not refused['candidate'] and '材质坐标' in refused['withheld'],refused
    (folder/'rule.json').write_text(compact(rule())+'\n',encoding='utf8')
    options=['--reference','reference.json','--brief']
    trial=calls.call('exposure','input.json','held.json','review.json','--keep-visible','--sheet','trial.png',
                     '--metrics','trial.json',*options)
    review_reply=calls.rows[-1]
    assert trial['candidate']=='source-contour' and trial['proof']['mode']=='preview'
    assert trial['transmission']['directCells']==0 and trial['transmission']['additionalCells']>0
    recorded=read(folder/'review.json')['rule']
    assert recorded['roi']==spec(True)['roi'] and recorded['times']==spec(True)['times']
    result=calls.call('exposure','input.json','review.json','--apply-to','saved.json','--confirm',NOTE,
                      '--sheet','proof.png','--metrics','proof.json',*options)
    assert result['restChanged']==result['proof']['restMaximum']==0 and result['proof']['mode']=='reopened'
    detail=result['proof']
    chosen=detail['residual'].get('worst',detail['peak'])['index']
    reopened=calls.call('exposure','saved.json','@textile','--sheet','worst.png','--metrics','open.json',
                        '--sample',str(chosen),*options)
    assert not reopened['candidate'] and reopened['proof']['sheetIndex']==chosen
    return dict(held=refused['withheld'],cells=result['missingUnion'],unsupported=result['unsupported'],
                transmission=result['transmission'],proof=detail,rechecked=reopened['missingUnion']),review_reply


def compare(folder):
    trial,saved,opened=[read(folder/(k+'.json')) for k in ('trial','proof','open')]
    assert trial['rest']==saved['rest'] and trial['samples']==saved['samples']
    assert opened['view']==saved['view'] and opened['rest']['inputError']==saved['rest']['outputError']
    assert len(saved['samples'])==len(opened['samples'])==len(spec(True)['times'])
    for a,b in zip(saved['samples'],opened['samples']):
        assert a['sample']==b['sample'] and a['outputError']==b['inputError']
    selected=opened['samples'][opened['sheetIndex']]
    with Image.open(folder/'worst.png') as proof:
        bottom=np.asarray(proof.convert('RGB'))[-300:]
        red=(bottom==[255,65,56]).all(axis=2).any()
        assert bool(red)==bool(selected['inputError']['over8'])
    peak=saved['samples'][saved['peak']]
    assert all(peak['inputError'][c]>0 and not peak['outputError'][c] for c in ('dark','light','alpha'))
    return [[s['sample'],s['inputError']['over8'],s['outputError']['over8'],s['outputError']['maximum']]
            for s in saved['samples']]


def undo(checks,folder):
    shutil.copyfile(folder/'saved.json',folder/'history.json')
    for op,expected in [('undo','input'),('redo','saved')]:
        checks.call(op,'history.json')
        actual,target=read(folder/'history.json'),read(folder/(expected+'.json'))
        for key in ['source','pose','animation','rig','exposures']:
            assert actual.get(key)==target.get(key),(op,key)


def camera(checks,folder):
    # A quarter turn permutes the polygon corners. A nondefault rest pose moves its origin.
    m=read(folder/'input.json')
    index(m['source']['svg'])['sewing'][1]['transform']='translate(3 1) rotate(90 55 65)'
    (folder/'turn.json').write_text(compact(m),encoding='utf8')
    checks.call('exposure','turn.json',dict(rule(),region=[51,56,18,20],fps=1,to=1),'quarter.json')
    original=spec(True)['roi']
    np.testing.assert_allclose(read(folder/'quarter.json')['rule']['roi'],original[-1:]+original[:-1])
    posed=dict(rule(),region=[47,58,20,18],fps=1,to=1,rest={'slide':1})
    checks.call('exposure','input.json',posed,'rest.json')
    np.testing.assert_allclose(read(folder/'rest.json')['rule']['roi'],original)
    mesh,r,_=scene(folder,'mesh',True)
    (folder/'mesh.json').write_text(compact(mesh),encoding='utf8')
    local=dict(r,times=[0,1])
    checks.call('exposure','mesh.json',local,'--sheet','mesh.png')
    del local['roi']
    rejected=checks.call('exposure','mesh.json',dict(local,region=REGION),fail=True)
    assert 'roi' in rejected['error'],rejected


def reject(checks,folder):
    local=dict(spec(True),paintFrame='keep-visible',times=[],poses={'抬起':{'slide':1}})
    held=checks.call('exposure','sheer.json',local,'--apply-to','none.json','--confirm',NOTE,
                     '--view','42','50','32','32','--width','192','--sheet','sheer.png','--metrics','sheer-proof.json')
    assert not held['candidate'] and '只部分覆盖' in held['withheld'] and not (folder/'none.json').exists()
    assert read(folder/'sheer-proof.json')['samples'][0]['sample']=='抬起'
    altered=read(folder/'reference.json')
    altered['view'][0]+=1
    (folder/'different.json').write_text(compact(altered),encoding='utf8')
    out=['--apply-to','none.json','--confirm',NOTE,'--metrics','none-metrics.json','--sheet','none.png']
    (folder/'invalid.json').write_text('{',encoding='utf8')
    failures=[
        ['invalid.json','review.json','none.json'],
        ['input.json','review.json','--apply-to','none.json'],
        ['input.json','review.json','--sheet','proof.png'],
        ['input.json','review.json','--view','0','0','nan','10','--sheet','none.png'],
        ['input.json','review.json','none.json','--metrics','none.json'],
        ['input.json',dict(rule(),roi=local['roi'])],
        ['input.json','@missing'],
        ['reference.json','review.json',*out],
        ['input.json','review.json','none-report.json','--reference','different.json',*out],
        ['input.json','review.json','none-report.json','--sheet','none.png','--sample','99'],
    ]
    for args in failures:
        response=checks.call('exposure',*args,fail=True)
        assert response.get('ok') is False and response.get('error') and not list(folder.glob('none*')),args
    return dict(held=held['withheld'],rejected=len(failures))


def check_pixels():
    a=np.array([[[15,1,3,0],[127,127,127,255]]],dtype=np.uint8)
    b=np.array([[[200,99,0,0],[127,127,127,245]]],dtype=np.uint8)
    assert matte_score(a,b)['over8']==0
    s=score(a,b)
    assert s['maximum']==10 and s['over8']==s['alpha']==1 and s['maxAt']==[1,0]
    rng=np.random.default_rng(7)
    a,b=rng.integers(0,256,(2,48,32,4),dtype=np.uint8)
    def flatten(x,c):
        return np.asarray(Image.alpha_composite(Image.new('RGBA',(32,48),(c,c,c,255)),Image.fromarray(x)),dtype=np.int32)
    diff=np.maximum(*[abs(flatten(a,c)-flatten(b,c)) for c in (0,255)]).max(axis=2)
    assert matte_score(a,b)==dict(max=int(diff.max()),over2=int((diff>2).sum()),over8=int((diff>8).sum()))
    single=np.zeros(diff.shape,dtype=bool)
    single[-1,-1]=True
    assert marked_map(a,[(single,'#ff4138')],(1,1)).getpixel((0,0))==(255,65,56)


def redraw(folder,encoder):
    calls=Calls(folder,encoder)
    rows=calls.call('points','saved.json','silk',paths=1)
    a,p,b=rows[1:4]
    assert all(q['cmd']=='L' for q in (a,p,b))
    x,y=b['x']-a['x'],b['y']-a['y']
    u,v=p['x']-a['x'],p['y']-a['y']
    assert abs(x*v-y*u)<1e-10 and 0<x*u+y*v<x*x+y*y
    merge={'op':'path.deleteNode','id':'silk','segment':p['segment']}
    calls.call('ai','saved.json','do',{'ops':[merge]},'--out','edge.json','--brief')
    status=calls.call('exposure','edge.json','@textile','--reference','reference.json','--sheet','edge-check.png',
                      '--sample','6','--metrics','edge-check.json','--brief')
    frames=read(folder/'edge-check.json')
    assert not status['candidate'] and frames['view']==read(folder/'proof.json')['view']
    checks=Calls(folder,None)
    def rest(stem):
        checks.call('export-media',stem+'.json',stem+'.png','--rasterizer','tiled')
        with Image.open(folder/(stem+'.png')) as frame:return np.asarray(frame.convert('RGBA'),dtype=np.int32)
    source,kept,revision=[rest(stem) for stem in ['input','saved','edge']]
    assert np.array_equal(source,kept)
    delta=np.abs(revision-source)
    full=dict(changed=int(np.any(delta,axis=2).sum()),maxRGBA=int(delta.max()),matte=score(source,revision))
    newer,prior=read(folder/'edge.json'),read(folder/'saved.json')
    assert all(newer[k]==prior[k] for k in ('pose','rig','animation','exposures'))
    shutil.copyfile(folder/'edge.json',folder/'edge-history.json')
    for op,model in [('undo',prior),('redo',newer)]:
        checks.call(op,'edge-history.json')
        assert read(folder/'edge-history.json')['source']==model['source']
    stats=[s['inputError'] for s in frames['samples']]
    same=full['changed']==0
    accepted=same and all(not s['over8'] for s in stats)
    return dict(workflow=calls.result(),status=status,fullRestUnchanged=same,rest=full,accepted=accepted,
                selected='edge.json' if accepted else 'saved.json',undo=True,redo=True,
                over8=[s['over8'] for s in stats],maximum=[s['maximum'] for s in stats])


def saved_study(folder,encoder):
    source=EVIDENCE/'sobek-flower'
    case=read(source/'freeze.json')['cases']['left-sleeve']
    pending=EVIDENCE/'contact-diagnosis'/'sobek-pending-contact.svgrig.json'
    shutil.copyfile(pending,folder/'pending.json')
    intact=original(folder,'left-sleeve',False,case=case,asset_root=source,damaged_paths=source/'damaged-paths.json')
    (folder/'whole.json').write_text(compact(intact),encoding='utf8')
    calls=Calls(folder,encoder)
    result=calls.call('exposure','pending.json','@cloth-contact','--reference','whole.json','--view',*case['view'],
                      '--width',case['pixels'],'--sheet','sleeve.png','--metrics','sleeve.json','--brief')
    assert result['proof']['mode']=='preview' and result['restChanged']==0
    assert pending.read_bytes()==(folder/'pending.json').read_bytes()
    return dict(workflow=calls.result(),proof=result['proof'])


def run(folder,tokens):
    encoder=None
    if tokens:
        import tiktoken
        encoder=tiktoken.get_encoding('o200k_base')
    check_pixels()
    folder.mkdir(parents=True)
    fixture(folder)
    calls,checks=Calls(folder,encoder),Calls(folder,encoder)
    originals={p:p.read_bytes() for p in folder.glob('*.json')}
    case,trial=workflow(calls,folder)
    raw=(folder/'review.json').read_bytes()
    cost=dict(fullReportBytes=len(raw),briefBytes=trial['outputBytes'])
    if encoder:cost.update(fullReportTokens=len(encoder.encode_ordinary(raw.decode())),briefTokens=trial['outputTokens'])
    single=checks.call('exposure','saved.json','@textile','--seam','--metrics','contour.json','--brief')
    assert single['peak']['thinner']>0 and single['samples']==len(spec(True)['times'])
    rows=compare(folder)
    refinement=redraw(folder,encoder)
    undo(checks,folder)
    camera(checks,folder)
    negatives=reject(checks,folder)
    assert all(p.read_bytes()==data for p,data in originals.items())
    report=dict(encoding='o200k_base' if tokens else None,request='UTF-8 JSON argv + LF + stdin',reply='stdout UTF-8',
                workflow=calls.result(),case=case,columns=['time','input>8','output>8','outputMax'],rows=rows,
                undo=True,redo=True,regionChecks=['translation','rotation','rest','mesh'],negative=negatives,
                savedStudy=saved_study(folder,encoder),contourSeam=single,reviewCost=cost,refinement=refinement)
    (folder/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(compact({k:v for k,v in report['workflow'].items() if k!='steps'}))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--tokens',action='store_true')
    options=parser.parse_args()
    run(options.output.resolve(),options.tokens)
