"""Replay the predeclared author test without installing its source in Studio."""
import argparse
import hashlib
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

from import_svg import import_project
from native_strand_pairs import propose_whole
from observe import HERE,browser_for,open_page,pack
from prepare_paired_paint_holdout import split_painted_outline,SIDE
from score_hair_continuations import write_json
from verify_authored_outline_pairs import query,score
from verify_whole_native_pairs import compare,sources,renamed_check


PROTOCOL=HERE/'examples/continuation-evidence/native-brush/protocol.json'


def scenes(original,protocol,folder):
    view=import_project(original)['view']
    yield 'intact',original,max(SIDE,round(view[2]*SIDE/view[3])),[],{}
    for target in protocol['strokes']:
        for fraction in protocol['fractions']:
            name=f'{target}-{fraction:.2f}'
            work=split_painted_outline(original,target,fraction,folder/name)
            truth=json.loads((work/'reference.json').read_bytes())
            camera=json.loads((work/'camera.json').read_bytes())
            yield name,work/'scene.svg',max(camera['size']),truth,camera


def measure(browser,work,scene,side,truth):
    project=work/'import.json'
    write_json(project,import_project(scene))
    page_path=work/'scene.html'
    pack(project,page_path)
    page=open_page(browser,page_path,(720,640),False)
    result={}
    try:
        whole={'discoverForegrounds':True,'pixelSize':side}
        result['tangent']=query(page,truth,**whole)
        if truth:
            result['givenFront']=query(page,truth,foreground='front',endpoints=True,pixelSize=side,authoredOutlines=True)
        raw=page.evaluate('q=>studio.sourceStroke(q)',{**whole,'authoredOutlines':True})
        scan=propose_whole(raw)
    except Exception as exc:
        result['guided']={**score(None,truth),'available':False,'reason':str(exc).split('\n')[0]}
        result['pool']=compare(set(),truth)
        return result
    finally:
        page.close()
    accepted=scan['automatic']
    result['guided']={**score(accepted,truth),'available':True,'measured':scan['inspectedFronts'],
                      'unmeasured':scan['unmeasuredCompetitors']}
    pool=set().union(*(sources(report,True) for report in scan['reports']))
    result['pool']=compare(pool,truth)
    if truth:
        try:
            result['rename']=renamed_check(browser,work,scene,side,sources(accepted),authoredOutlines=True)
        except Exception as exc:
            result['rename']={'sameAutomaticPairs':False,'reason':str(exc).split('\n')[0]}
    return result


def verify(original,dest):
    protocol=json.loads(PROTOCOL.read_bytes())
    if hashlib.sha256(original.read_bytes()).hexdigest()!=protocol['sha256'] or SIDE!=protocol['height']:
        raise ValueError('原稿或预登记取景不符')
    dest.mkdir(parents=True)
    jobs=list(scenes(original,protocol,dest))
    cases={}
    with sync_playwright() as api,browser_for(api) as browser:
        for name,scene,side,truth,camera in jobs:
            work=dest/name
            work.mkdir(exist_ok=True)
            row=measure(browser,work,scene,side,truth)
            cases[name]={**row,'camera':camera,'side':side,'intervals':len(truth)}
            write_json(dest/'scores.json',{'cases':cases})
            print(name,[row['guided'][k] for k in ('right','wrong','missing')],flush=True)
    totals={k:{metric:sum(row[k][metric] for row in cases.values() if k in row) for metric in ('right','wrong','missing')}
            for k in ('tangent','guided','pool','givenFront')}
    correct,wrong,missing=totals['guided'].values()
    intact=cases['intact']['guided']
    intact_hits=[pair for pair in intact['offTask'] if any(i in protocol['strokes'] for i,_ in pair)]
    rename_ok=all(r.get('rename',{}).get('sameAutomaticPairs') for name,r in cases.items() if name!='intact')
    expected=len(protocol['fractions'])*len(protocol['strokes'])
    passed=bool(intact['available'] and not intact_hits and rename_ok and correct+missing>=expected and
                correct>=.8*(correct+missing) and wrong<=.08*(correct+wrong))
    write_json(dest/'scores.json',{'protocol':protocol['id'],'cases':cases,'totals':totals,'intactHits':intact_hits,
                                   'renameOK':rename_ok,'passed':passed})
    print(totals,passed)
    return passed


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('source',type=Path)
    cli.add_argument('output',type=Path)
    args=cli.parse_args()
    raise SystemExit(0 if verify(args.source.resolve(),args.output.resolve()) else 1)
