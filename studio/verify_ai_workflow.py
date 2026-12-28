"""Exercise the public AI workflow through its actual CLI and optional o200k_base."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from verify_cli_cost import Calls, compact, read, HERE


def state(file):
    m=read(file)
    return [m[key] for key in ('rig','pose','animation','source')]


def compare_edit(folder,encoder,request):
    """Both paths author the exact same keys. Count one native batch as one command."""
    name='in.json'
    source=folder/name
    native=folder/'native.json'
    original=state(source)
    shutil.copyfile(source,native)
    new,old,extra=[Calls(folder,encoder) for _ in range(3)]
    data=compact(request).encode()
    saved=new.call('ai',name,'do','-','--out','copy.json','--commands','edit.json',stdin=data)
    assert saved['changed'] and saved['mode']=='saved'
    assert state(source)==original
    small=Calls(folder,encoder)
    reply=small.call('ai',name,'do','-','--out','redo.json','--commands','step.json','--brief',stdin=data)
    assert reply['revision']==saved['revision'] and reply['commands']==saved['commands']
    assert state(folder/'copy.json')==state(folder/'redo.json')
    compiled=(folder/'edit.json').read_bytes()
    assert compiled==(folder/'step.json').read_bytes()
    old.call('apply',native.name,'-',stdin=compiled)
    assert state(native)==state(folder/'copy.json')
    extra.call('undo','copy.json')
    assert state(folder/'copy.json')==original
    extra.call('redo','copy.json')
    assert state(native)==state(folder/'copy.json')
    cost={'intent':new.result(),'brief':small.result(),'native':old.result(),'undoRedo':extra.result(),
          'commands':saved['commands'],'payloadBytes':[len(data),len(compiled)],
          'outputBytes':(folder/'copy.json').stat().st_size,'sameDocument':True}
    if encoder:
        cost['payloadTokens']=[len(encoder.encode_ordinary(b.decode())) for b in (data,compiled)]
    return saved,cost


def face(folder,encoder,name,yaw,eyes,region,proof):
    shutil.copyfile(name,folder/'in.json')
    request={'cues':[{'id':'turn','at':.5,'face':{'yaw':.5,'blink':1}},
                     {'id':'back','at':1.1,'face':{'yaw':-.5}}]}
    saved,cost=compare_edit(folder,encoder,request)
    expected={'yaw':yaw,**{k:1 for k in eyes}}
    assert saved['cues'][0]['targets']==expected
    query=Calls(folder,encoder)
    info=query.call('ai','in.json')
    assert info['face']['yaw']=='yaw'
    found=query.call('ai','in.json','find',{'kind':'params','q':'yaw'})
    assert found['items'][0]['id']=='yaw'
    values=query.call('ai','copy.json','sample',{'times':[.5,1.1],'params':list(expected)})
    assert values['rows'][0][1:]==list(expected.values())
    assert values['rows'][1][1]==-yaw
    fix=Calls(folder,encoder)
    copy=folder/'copy.json'
    before=copy.read_bytes()
    req={'revision':values['revision'],'cues':[{'edit':'turn','at':.4,'face':{'yaw':.25}}],
         'expect':[{'at':.4,'values':expected}]}
    err=fix.call('ai',copy.name,'do','-','--apply',stdin=compact(req).encode(),fail=True)
    assert err.get('at')=='expect[0].values.yaw' and copy.read_bytes()==before,err
    req['expect'][0]['values']['yaw']=yaw/2
    result=fix.call('ai',copy.name,'do','-','--apply',stdin=compact(req).encode())
    assert result['verified']==len(expected)
    assert (folder/'copy.json.bak').read_bytes()==before
    assert read(copy)['animation']['tracks']==read(folder/'in.json')['animation']['tracks']
    cost.update(discoverAndSample=query.result(),rejectAndRepair=fix.result(),verified=result['verified'])
    if proof:
        shots=Calls(folder,encoder)
        check=shots.call('ai','in.json','do','-','--sheet','pair.png',
                         stdin=compact(dict(request,region=region)).encode())
        pixels=check['proof']['changedPixels']
        assert pixels[0]==pixels[-1]==0 and min(pixels[1:-1])>0,pixels
        cost.update(compare=shots.result(),proof=check['proof'])
    return cost


def head_and_motion(folder,encoder,proof):
    combined,split,history=[Calls(folder,encoder) for _ in range(3)]
    raw=folder/'cat.svg'
    shutil.copyfile(HERE/'examples/face-plan.svg',raw)
    original=raw.read_bytes()
    head=read(HERE/'examples/face-plan.json')
    action=read(HERE/'examples/face-performance.json')
    payload=compact(dict(action,head=head)).encode()
    out=folder/'full.json'
    sheet=['--sheet','one.png'] if proof else []
    result=combined.call('ai',raw.name,'do','-','--out',out.name,'--brief',*sheet,stdin=payload)
    assert result['head']['commands']==28 and result['commands']==40 and result['verified']==4
    assert read(out)['history']['cursor']==1 and raw.read_bytes()==original
    split.call('face-plan',raw.name,'-','bound.json',stdin=compact(head).encode())
    sheet=['--sheet','two.png'] if proof else []
    split.call('ai','bound.json','do','-','--out','two.json','--brief',*sheet,stdin=compact(action).encode())
    expected=state(folder/'two.json')
    assert state(out)==expected
    if proof:
        assert (folder/'one.png').read_bytes()==(folder/'two.png').read_bytes()
    history.call('undo',out.name)
    draft=read(out)
    assert not draft['rig']['parameters'] and not draft['animation'].get('layers') and draft['history']['cursor']==0
    history.call('redo',out.name)
    assert state(out)==expected
    error=history.call('ai',raw.name,'do','-','--apply',stdin=payload,fail=True)
    assert 'SVG' in error['error'] and raw.read_bytes()==original
    return {'single':combined.result(),'separate':split.result(),'undoAndSourceCheck':history.result(),
            'sameDocument':True,'sameProof':proof,'changedPixels':result.get('pixels')}


def sample(folder,encoder,label):
    file=folder/'in.json'
    if label=='arm':
        shutil.copyfile(HERE/'examples/ai-arm.svgrig.json',file)
        spec=read(HERE/'examples/ai-arm.rig.json')
        spec['rig']['strict']=True
        saved,cost=compare_edit(folder,encoder,spec)
        assert saved['rig']['check']['ok']
        cost['rig']=saved['rig']
    else:
        js="import {modelingFixture} from './test_modeling_fixture.mjs';console.log(JSON.stringify(modelingFixture()))"
        file.write_bytes(subprocess.check_output(['node','--input-type=module','-e',js],cwd=HERE))
        spec={'mesh':{'id':'woven','grid':[8,4]},'paint':[{'ids':['seam','stitch'],'attrs':{'stroke':'#246'}}],
              'cues':[{'at':1,'bones':{'lower':{'angle':25}}}]}
        saved,cost=compare_edit(folder,encoder,spec)
        assert saved['mesh']['rows'][0]['points']==[15,45]
        cost['mesh']=saved['mesh']
    return cost


def run(args):
    encoder=None
    if args.tokens:
        import tiktoken
        encoder=tiktoken.get_encoding('o200k_base')
    report={'encoding':getattr(encoder,'name',None),'manualUi':0,'agentSourceReads':0,
            'input':'compact argv with normalized cli.mjs + LF + stdin, UTF-8',
            'output':'stdout or expected stderr, UTF-8, per invocation',
            'baseline':'exact same commands in one native batch, revision and source checks retained',
            'excludes':'project, authored art, local generated files, harness and conversation'}
    with tempfile.TemporaryDirectory() as d:
        guide=Calls(Path(d),encoder)
        guide.call('ai')
        guide.call('ai','help','motion')
        report['firstUse']=guide.result()
    with tempfile.TemporaryDirectory() as d:
        report['cat']=head_and_motion(Path(d),encoder,args.proof)
    for key in ['arm','mesh']:
        with tempfile.TemporaryDirectory() as d:
            report[key]=sample(Path(d),encoder,key)
    cases=[('public',HERE/'examples/crystal.svgrig.json',9,['blink'],[0,0,256,256])]
    if args.head:
        cases.append(('head',args.head,15,['blink'],[205,-62,870,799]))
    if args.body:
        cases.append(('body',args.body,9,['blinkL','blinkR'],[-50,-100,1030,720]))
    for key,*case in cases:
        with tempfile.TemporaryDirectory() as d:
            report[key]=face(Path(d),encoder,*case,args.proof)
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--head',type=Path)
    parser.add_argument('--body',type=Path)
    parser.add_argument('--proof',action='store_true')
    parser.add_argument('--tokens',action='store_true')
    args=parser.parse_args()
    report=run(args)
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print({k:(x['commands'],x.get('payloadTokens',x['payloadBytes'])) for k,x in report.items()
           if isinstance(x,dict) and 'commands' in x})
