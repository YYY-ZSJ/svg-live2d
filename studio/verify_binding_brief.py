"""Measure actual Studio CLI traffic. The optional tokenizer is never needed by Studio."""
import argparse
from pathlib import Path
import shutil

from import_svg import import_project
from verify_cli_cost import HERE, Calls, compact, read
from prepare_full_strand_scene import STUDY as JZA,SIDE
from score_hair_continuations import write_json
from verify_whole_native_pairs import compare,sources


def ink(folder,encoder):
    file='ink.json'
    shutil.copyfile(HERE/'examples/hair-hand-evidence/separate-layers.svgrig.json',folder/file)
    old=Calls(folder,encoder)
    owner='strand-paint-lines'
    layers=old.call('layers',file,{'parent':owner})
    expected=[]
    for layer in layers['rows']:
        attrs=old.call('inspect',file,layer['id'],paths=1)['attrs']
        assert 'd' in attrs
        expected.append([layer['id'],*[attrs.get(k) for k in ('stroke','fill','stroke-width','opacity')]])
    new=Calls(folder,encoder)
    page=new.call('binding-brief',file,{'table':'ink','owner':owner,'limit':30})
    measured=[[r[1],*r[6:]] for r in page['rows']]
    assert measured==expected and len(expected)==page['total']==15
    return {'before':old.result(),'after':new.result(),'sameIdsAndPaints':len(expected)}


def state(file):
    model=read(file)
    return [model.get(k) for k in ('source','rig','structure','animation')]


def validate(folder,encoder,file,cmd,original,query,expected):
    checks=Calls(folder,encoder)
    applied=state(folder/file)
    page=checks.call('binding-brief',file,query)
    assert page['total']==expected
    checks.call('undo',file)
    assert state(folder/file)==original
    checks.call('redo',file)
    assert state(folder/file)==applied
    shutil.copyfile(folder/('base-'+file),folder/('copy-'+file))
    checks.call('apply','copy-'+file,cmd)
    assert state(folder/('copy-'+file))==applied
    return {'reviewed':expected,'undo':True,'redo':True,'replay':True,'traffic':checks.result()}


def bind(folder,encoder,file,q,action,note,check):
    src=folder/file
    original=state(src)
    for prefix in ('base-','old-'):
        shutil.copyfile(src,folder/(prefix+file))
    old=Calls(folder,encoder)
    new=Calls(folder,encoder)
    page=new.call('binding-brief',file,q)
    rows=page['rows']
    if 'report' in q:
        automatic=old.call('-p',"JSON.stringify(require('./pairs.json').automatic)")
        assert len(automatic['connections'])==len(rows)==4
        assert all(r[4]=='inferred' and r[9][1]>r[9][3] for r in rows)
    else:
        # Conservative baseline. The caller already knows the two long source IDs.
        assert {r[1] for r in rows}=={'path3942','path4092'}
        for r in rows:
            assert old.call('review-structure','old-'+file,r[1])['id']==r[1]
    spec={'key':page['key'],'note':note,'actions':[{**action,'refs':[r[0] for r in rows]}]}
    if 'report' in q:
        spec['report']=q['report']
    cmd='cmd-'+file
    summary=new.call('binding-plan',file,'-',cmd,stdin=compact(spec).encode())
    assert summary['items']==len(rows)
    # Pass identical native commands in both workflows, without requiring the baseline to preview twice.
    old.call('apply','old-'+file,'-',stdin=(folder/cmd).read_bytes())
    new.call('apply',file,cmd)
    assert state(src)==state(folder/('old-'+file))
    checks=validate(folder,encoder,file,cmd,original,check,len(rows))
    return {'before':old.result(),'after':new.result(),'ops':summary['ops'],'commandBytes':summary['commandBytes'],
            'sameSourceRigStructureAnimation':True,'validation':checks}


def parts(folder,encoder):
    file='parts.json'
    shutil.copyfile(HERE/'examples/animegirl.svgrig.json',folder/file)
    q={'kind':'hair','bound':False,'source':'current','region':[136,100,18,45],'inside':True}
    return bind(folder,encoder,file,q,{'do':'bind','parameter':'sway'},'回放当前局部发丝候选，同参刚性对照',
                {**q,'bound':True,'status':'confirmed'})


def pairs(folder,encoder):
    file='hand.json'
    write_json(folder/file,import_project(JZA/'full-scene/hand-right/scene.svg'))
    scan=Calls(folder,encoder)
    result=scan.call('native-pairs',file,'pairs.json','--whole','--authored-outlines','--pixel-size',str(SIDE),'--brief')
    assert result['inferred']==4 and not result['automaticSemanticHair']
    truth=read(JZA/'prepared/hand-right/hidden-reference.json')
    scored=compare(sources(read(folder/'pairs.json')['automatic']),truth)
    assert [scored[k] for k in ('right','wrong','missing')]==[4,0,0]
    test=bind(folder,encoder,file,{'report':'pairs.json','detail':True},
              {'do':'bind','as':'hair','root':'owner','parameter':'sway'},'手掌两侧发束方向与宽度一致，发根位于上侧',
              {'table':'links','status':'confirmed','bound':True})
    return {'scan':scan.result(),'reportBytes':(folder/'pairs.json').stat().st_size,'pairs':scored,**test}


def verify(folder,encoding):
    folder.mkdir(parents=True)
    encoder=None
    if encoding:
        import tiktoken
        encoder=tiktoken.get_encoding(encoding)
    report={'encoding':encoding,'requestFormat':'UTF-8 JSON argv + LF + stdin','replyFormat':'stdout UTF-8'}
    for case in (ink,parts,pairs):
        report[case.__name__]=case(folder,encoder)
        write_json(folder/'traffic.json',report)
        print(case.__name__,[(r['calls'],r['inputBytes'],r['outputBytes']) for r in
              (report[case.__name__]['before'],report[case.__name__]['after'])],flush=True)


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('output',type=Path)
    cli.add_argument('--encoding',choices=['o200k_base'])
    args=cli.parse_args()
    verify(args.output.resolve(),args.encoding)
