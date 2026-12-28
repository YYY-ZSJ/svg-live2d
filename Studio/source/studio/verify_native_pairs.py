"""Score all native candidates on complete drawings. Keep the hidden references out of the analyzer."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright

from import_svg import import_project
from native_strand_pairs import propose
from observe import HERE,browser_for,open_page,pack
from prepare_full_strand_scene import SIDE as JZA_SIDE,STUDY as JZA
from prepare_native_pair_holdout import SIDE,prepare
from score_hair_continuations import write_json


def score(report,reference):
    ends={f['id']:f['surfaceCandidate'] for f in report['visible']}
    def pair(row):return tuple(sorted((ends[k],side) for k,side in row['ends']))
    truth={tuple(sorted(('ink-'+str(k),side) for k,side in r['ends'])) for r in reference}
    result={}
    for key,items in [('accepted',[r for r in report['connections'] if r['hypothesis']=='inferred']),('withAlternatives',report['connections'])]:
        proposed={pair(r) for r in items}
        result[key]={'right':len(proposed&truth),'wrong':len(proposed-truth),'missing':len(truth-proposed),
                     'falsePairs':sorted(proposed-truth),'misses':sorted(truth-proposed)}
    return result,next((r for group in ['inferred','alternative'] for r in report['connections'] if r['hypothesis']==group and pair(r) in truth),None)


def observe(browser,work,source,front,side):
    model=import_project(source);file=work/'source.json';write_json(file,model)
    html=work/'source.html';pack(file,html);pg=open_page(browser,html,(720,640),False)
    try:return propose(pg.evaluate("q=>studio.sourceStroke(q)",{'foreground':front,'endpoints':True,'pixelSize':side})),file
    finally:pg.close()


def verify(out):
    independent=prepare(out/'independent');checks={}
    cases=json.loads((JZA/'protocol.json').read_bytes())['cases']
    jobs={'jza':[(c['id'],JZA/'full-scene'/c['id']/'scene.svg',JZA/'prepared'/c['id']/'hidden-reference.json','screen',JZA_SIDE) for c in cases],
          'openmoji':[(d.name,d/'scene.svg',d/'reference.json','front',SIDE) for d in sorted(independent.glob('arc-*'))]}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp)
        for author,fixtures in jobs.items():
            dest=out/author;dest.mkdir(exist_ok=True);results={};selected=None
            for name,scene,reference,front,side in fixtures:
                report,file=observe(browser,work,scene,front,side)
                measured,candidate=score(report,json.loads(reference.read_bytes()))
                results[name]={**measured,'visibleSourcePaths':len(report['visible']),'eligibleEnds':report['eligibleEnds'],
                               'withheld':report['withheld'],'foregroundPixels':report['maskPixels'],'maxGapPx':report['maxGapPx']}
                if candidate and (selected is None or selected['hypothesis']=='alternative' and candidate['hypothesis']=='inferred'):
                    selected={'fixture':name,'connection':candidate['id'],'parts':[candidate['part'],candidate['owner']],'hypothesis':candidate['hypothesis']}
                    cmd={'op':'structure.nativePairImport','expectRevision':report['sourceRevision'],'value':report}
                    subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(file),'-'],input=json.dumps(cmd).encode(),check=True,stdout=subprocess.DEVNULL)
                    (dest/'candidates.svgrig.json').write_bytes(file.read_bytes())
            checks[author]={'cases':results,'selectedForLocalReview':selected,
              'total':{group:{k:sum(r[group][k] for r in results.values()) for k in ('right','wrong','missing')} for group in ('accepted','withAlternatives')}}
        negative=independent/'arc-2/same-paint.svg'
        expected={p.get('id') for p in ET.parse(negative).iter() if p.get('id','').startswith('no-change-')}
        neg,_=observe(browser,work,negative,'front',SIDE)
        rejected=[r['target'] for r in neg['withheld'] if r['target'].startswith('no-change-')]
        assert expected and set(rejected)==expected and not any(v['surfaceCandidate'] in expected for v in neg['visible'])
        checks['negative']={'sourceStrokesWithZeroPaint':sorted(rejected),'usedAsEndpoints':0}
    write_json(out/'scores.json',checks)
    print({a:checks[a]['total'] for a in jobs})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    verify(parser.parse_args().out.resolve())
