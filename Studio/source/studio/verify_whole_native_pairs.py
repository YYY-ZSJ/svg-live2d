"""Score the complete native canvas against selected-front controls without passing reference IDs to the scan."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright
from import_svg import import_project
from native_strand_pairs import propose,propose_whole
from observe import HERE,browser_for,open_page,pack
from prepare_full_strand_scene import STUDY as JZA,SIDE as JZA_SIDE
from prepare_paired_paint_holdout import split_painted_outline
from score_hair_continuations import write_json

STUDY=HERE/'examples/continuation-evidence/whole-native'
OPENMOJI=HERE/'examples/continuation-evidence/native-pairs/results/independent'


def independent(out):
    protocol=json.loads((STUDY/'protocol.json').read_bytes())['independent'];source=STUDY/protocol['original']
    assert hashlib.sha256(source.read_bytes()).hexdigest()==protocol['sha256']
    return [split_painted_outline(source,'path3768-4',t,out/f'arc-{i+1}') for i,t in enumerate([.24,.52,.80])]


def observations(browser,scene,side,work,front=None,**options):
    project=work/'import.json';write_json(project,import_project(scene));page_path=work/'original.html';pack(project,page_path)
    page=open_page(browser,page_path,(720,640),False)
    try:
        whole=propose_whole(page.evaluate('q=>studio.sourceStroke(q)',{'discoverForegrounds':True,'pixelSize':side,**options}))
        selected=propose(page.evaluate('q=>studio.sourceStroke(q)',{'foreground':front,'endpoints':True,'pixelSize':side,**options})) if front else None
        return whole,selected
    finally:page.close()


def sources(report,include_alternatives=False):
    if not report:return set()
    ends={v['id']:v['surfaceCandidate'] for v in report['visible']}
    return {tuple(sorted((ends[id_],side) for id_,side in c['ends'])) for c in report['connections']
            if include_alternatives or c['hypothesis']=='inferred'}


def compare(offered,reference):
    truth={tuple(sorted(('ink-'+str(k),side) for k,side in r['ends'])) for r in reference}
    return {'right':len(offered&truth),'wrong':len(offered-truth),'missing':len(truth-offered),
            'matched':sorted(offered&truth),'offTask':sorted(offered-truth),'missed':sorted(truth-offered)}


def score_scene(browser,work,scene,front,side,truth):
    r,selected=observations(browser,scene,side,work,front)
    offered=set().union(*(sources(p,True) for p in r['reports']))
    return {'knownFront':compare(sources(selected),truth),'wholeNative':compare(sources(r['automatic']),truth),
            'pooledAlternatives':compare(offered,truth),'uniqueForeground':r['suggestedForeground'],
            'samePairsAcrossDifferentFronts':(r['automatic'] or {}).get('frontDiscovery',{}).get('representativeOnly',False),
            'rankedFronts':r['rankedFronts'],'checkedMasks':r['checkedMasks'],'unmeasuredCompetitors':r['unmeasuredCompetitors'],
            'automaticPairs':sorted(sources(r['automatic'])),'sourcesSuppliedToInference':[]},r


def renamed_check(browser,work,scene,side,previous,**options):
    tree=ET.parse(scene).getroot();back={}
    for n in tree.iter():
        original=n.get('id','')
        if original=='front' or original.startswith('ink-'):
            name='shape-'+hashlib.sha256(original.encode()).hexdigest()[:12];back[name]=original;n.set('id',name)
    dest=work/'renamed.svg';dest.write_bytes(ET.tostring(tree,encoding='utf8',xml_declaration=True))
    r,_=observations(browser,dest,side,work,**options)
    restore=lambda pair:tuple(sorted((back.get(id_,id_),side) for id_,side in pair))
    expected=set(tuple(tuple(x) for x in pair) for pair in previous)
    actual={restore(pair) for pair in sources(r['automatic'])}
    assert actual==expected,(actual,expected)
    return {'renamedSourceShapes':len(back),'verifiedPairs':len(actual),'sameAutomaticPairs':True}


def overlapping_scopes(browser,work,scene,side,report):
    groups=[r for r in report['reports'] if r['connections']]
    first,other=groups[:2];overlap={c['id'] for c in first['connections']}&{c['id'] for c in other['connections']}
    assert overlap;id_=min(overlap)
    project=work/'multiple.json';write_json(project,import_project(scene))
    def apply(cmd):
        subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(project),'-'],input=json.dumps(cmd).encode(),check=True,stdout=subprocess.DEVNULL)
    apply({'op':'structure.nativePairImport','value':first})
    apply({'op':'structure.connection','id':id_,'status':'confirmed','note':'检查嵌套前件对同一源笔触的证据'})
    html=work/'two-fronts.html';pack(project,html);page=open_page(browser,html,(720,640),False)
    prior=page.evaluate('id=>studio.snapshot().structure.connections.find(c=>c.id===id)',id_)
    second=propose(page.evaluate('q=>studio.sourceStroke(q)',{'foreground':other['foreground'],'endpoints':True,'pixelSize':side}));page.close()
    apply({'op':'structure.nativePairImport','value':second})
    connections=json.loads(project.read_bytes())['structure']['connections']
    assert len(connections)==len({c['id'] for c in connections})
    kept=next(c for c in connections if c['id']==id_)
    assert kept['review']==prior['review'] and set(kept['possibleForegrounds'])>={first['foreground'],other['foreground']}
    return {'repeatedConnections':len(overlap),'onlyOneEntryPerId':True,'preservedLocalReview':True,'witnesses':kept['possibleForegrounds']}


def verify(out):
    out.mkdir(exist_ok=True,parents=True);new=independent(out/'annie-inputs')
    jza=[(d.name,d/'scene.svg',JZA/'prepared'/d.name/'hidden-reference.json','screen',JZA_SIDE)
         for d in sorted((JZA/'full-scene').iterdir()) if d.is_dir()]
    jobs={'jza':jza,'openmoji':[(d.name,d/'scene.svg',d/'reference.json','front',576) for d in sorted(OPENMOJI.glob('arc-*'))],
          'annie':[(d.name,d/'scene.svg',d/'reference.json','front',864) for d in new]}
    scores={}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp)
        for author,rows in jobs.items():
            cases={}
            for key,scene,ref,front,side in rows:
                truth=json.loads(ref.read_bytes());case,r=score_scene(browser,work,scene,front,side,truth);cases[key]=case
                if author=='jza' and key=='hand-right':case['nestedImport']=overlapping_scopes(browser,work,scene,side,r)
                if author=='annie' and key in ('arc-1','arc-2'):
                    case['renamed']=renamed_check(browser,work,scene,side,case['automaticPairs'])
                    if key=='arc-1':assert case['renamed']['verifiedPairs']>0
                print(author,key,case['wholeNative']['right'],case['wholeNative']['wrong'],case['wholeNative']['missing'],flush=True)
            total={mode:{k:sum(case[mode][k] for case in cases.values()) for k in ['right','wrong','missing']}
                   for mode in ['knownFront','wholeNative','pooledAlternatives']}
            scores[author]={'cases':cases,'total':total}
            write_json(out/'scores.json',scores)
        raw,_=observations(browser,STUDY/'annie.svg',864,work);natural=sources(raw['automatic'])
        scores['intactAnnie']={'predictionsWithoutNewCut':sorted(natural),'registeredHairPaired':any(id_=='path3768-4' for pair in natural for id_,_ in pair)}
        assert not scores['intactAnnie']['registeredHairPaired']
    write_json(out/'scores.json',scores)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);verify(parser.parse_args().output.resolve())
