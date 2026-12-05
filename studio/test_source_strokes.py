"""Compare intact author strokes with their frozen cut counterparts under the same actual hand shape."""
import argparse
import copy
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from prepare_continuation_cases import DIR,write
from test_creation_chain import dispatch
from source_stroke_play import exercise,reveal

def checked(file,expected):
    raw=file.read_bytes();assert hashlib.sha256(raw).hexdigest()==expected,file;return raw

def authored_source(protocol,case,tmp):
    source=ET.fromstring(checked(HERE/protocol['source'],protocol['sourceSha256']))
    original={n.get('id'):n for n in source.iter() if n.get('id')}
    prepared=DIR/'prepared'/case
    def frozen(name):
        return checked(prepared/name,protocol['preparedSha256']['prepared/'+case+'/'+name])
    scene=ET.fromstring(frozen('visible.svg'));cut_ids=[]
    for n in list(scene):
        if n.get('id','').startswith('ink-'):cut_ids.append(n.get('id'));scene.remove(n)
    index=next(i for i,n in enumerate(scene) if n.get('id')=='screen')
    for id in reversed(protocol['strokes']):scene.insert(index,copy.deepcopy(original[id]))
    path=tmp/(case+'-complete.svg');ET.ElementTree(scene).write(path,encoding='utf-8',xml_declaration=True)
    return path,prepared/'visible.svg',cut_ids,json.loads(frozen('hidden-reference.json'))

def page_for(browser,model,tmp,name,mode='player'):
    doc=tmp/(name+'.json');write(doc,model);html=tmp/(name+'.html');pack(doc,html,mode)
    return open_page(browser,html,(1090,760),False)

def scores(record,truth,protocol):
    view=protocol['view'];scale=protocol['pixels'][0]/view[2];pairs=[];expected={}
    for ref in truth:expected.setdefault(ref['source'],[]).append(np.asarray(ref['hiddenPx']))
    for item in record['strokes']:
        for sub in item['subpaths']:
            for sp in sub.get('spans',[]):
                coords=(np.asarray(sp['points'])-view[:2])*scale
                choices=expected.get(item['target'],[]);dist=[]
                for line in choices:
                    cross=np.linalg.norm(line[:,None,:]-coords[None,:,:],axis=2)
                    dist.append(float(max(cross.min(axis=0).max(),cross.min(axis=1).max())))
                pairs.append({'target':item['target'],'subpath':sub['index'],'worstPx':min(dist) if dist else None,
                              'samples':sp['coveredSamples'],'opaqueSamples':sp['opaqueSamples']})
    # Each truth span has its own observation; distinct spans of one path must not match the same interval twice.
    positive=[p for p in pairs if p['worstPx'] is not None and p['worstPx']<=1.5]
    assert len({(p['target'],p['subpath']) for p in positive})==len(positive)
    return {'expected':len(truth),'correct':len(positive),'false':len(pairs)-len(positive),'missed':len(truth)-len(positive),'pairs':pairs}

def study(browser,tmp,protocol):
    cases={};example=None
    for config in protocol['cases']:
        case=config['id'];full,cut,cut_ids,truth=authored_source(protocol,case,tmp);records={}
        for mode,path,targets in [('complete',full,protocol['strokes']),('cut',cut,cut_ids)]:
            query={'targets':targets,'foreground':'screen','view':protocol['view'],'pixelSize':max(protocol['pixels'])}
            m=import_project(path);p=page_for(browser,m,tmp,case+'-'+mode)
            result=p.evaluate('q=>studio.sourceStroke(q)',query)
            scan=p.evaluate('q=>studio.sourceStroke(q)',{k:v for k,v in query.items() if k!='targets'});p.close()
            records[mode]=scores(result,truth if mode=='complete' else [],protocol)
            automatic=scores(scan,truth if mode=='complete' else [],protocol)
            assert automatic['pairs']==records[mode]['pairs']
            records[mode]['fromForegroundOnly']={'testedIllustrationPaths':len(scan['strokes']),'sourcePathsSupplied':0,'matched':automatic['correct'],'wrong':automatic['false']}
            if case=='hand-left' and mode=='complete':example=(path,result)
        records['underlyingPairsInReservedAuthorLayer']=len(truth);cases[case]=records
    return cases,example

def split_controls(browser,tmp):
    source=tmp/'subpaths.svg';source.write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 96">
      <g id="parent" transform="translate(5 7)" fill="none" stroke="#252729" stroke-width="3">
      <path id="compound" d="m0 12h34 m22 0h36"/><path id="whole" d="m0 28q42 9 92 0"/>
      <path id="dashed" d="M0 44H92" stroke-dasharray="33 25 34"/>
      <path id="early" d="M0 60H92"/><path id="late" d="M0 61H92"/>
      <path id="leftPiece" d="M0 76H34"/><path id="rightPiece" d="M56 76H92"/>
      <path id="css-driven" style="d:path('M0 72H92')" d="M0 80H92"/></g>
      <rect id="front" x="39" y="3" width="21" height="86" fill="black"/><rect id="transparent" x="39" y="31" width="21" height="14" fill="red" opacity=".5"/>
      <path id="top" d="M0 48H110" fill="none" stroke="red"/></svg>''',encoding='utf8')
    m=import_project(source);page=page_for(browser,m,tmp,'subpaths')
    def q(target,front):return page.evaluate('q=>studio.sourceStroke(q)',{'target':target,'foreground':front,'pixelSize':512})['strokes'][0]
    spans=lambda s:sum(len(p.get('spans',[])) for p in s['subpaths'])
    assert spans(q('compound','front'))==0 and len(q('compound','front')['subpaths'])==2
    assert spans(q('dashed','front'))==0
    assert all(spans(q(id,'front'))==0 for id in ['leftPiece','rightPiece'])
    assert 'CSS' in q('css-driven','front')['withheld']
    # A second object directly above the selected path blocks the claimed attribution.
    assert spans(q('early','front'))==0
    assert q('top','front')['withheld']
    dispatch(page,{'op':'style','id':'transparent','name':'opacity','value':'0'})
    whole=q('whole','front');assert spans(whole)==1
    project=tmp/'paint-removal.json';report=tmp/'native-orders.json';write(project,page.evaluate('studio.snapshot()'))
    subprocess.run(['node',str(HERE/'cli.mjs'),'native-orders',str(project),str(report),'--side','512'],check=True,capture_output=True)
    removal=json.loads(report.read_bytes());region=next(c for c in removal['candidates'] if c['front']=='front' and c['behind']=='whole')
    dispatch(page,{'op':'structure.nativeImport','value':removal})
    native=page.evaluate('q=>studio.sourceStroke(q)',{'localOrder':region['id'],'pixelSize':512})
    assert native['selection']=='native-paint-removal-pair' and spans(native['strokes'][0])==1 and native['strokes'][0]['subpaths']==whole['subpaths']
    dispatch(page,{'op':'style','id':'front','name':'opacity','value':'.5'})
    translucent=q('whole','front');assert spans(translucent)==0 and translucent['subpaths'][0]['states']['partial-only']==1
    page.close()
    return {'sameTargetTwoMovetos':0,'sameGroupAndColor':0,'cssGeometryWithheld':True,'unpaintedDash':0,'anotherFront':0,'wrongOrderWithheld':True,
            'opaqueIntact':1,'halfAlphaWithheld':True,'paintRemovalSeed':{'region':region['id'],'pixels':region['supportPixels'],'sourceSpans':1}}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);a=p.parse_args();out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
    protocol=json.loads((DIR/'protocol.json').read_bytes())
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(d);cases,example=study(b,tmp,protocol);write(out/'native-scores.json',cases)
        assert sum(c['complete']['correct'] for c in cases.values())==7 and all(c['complete']['false']==0 and c['cut']['false']==0 for c in cases.values())
        negative=split_controls(b,tmp);example_path,_=example
        result={'cases':cases,'negativeControls':negative,'binding':exercise(b,tmp,out,example_path,protocol),'reveal':reveal(b,tmp,example_path,protocol,out)}
        write(out/'checks.json',result);print(json.dumps(result['binding'],ensure_ascii=False));print('显露像素峰值',max(result['reveal']['changedOver8ByFrame']))
