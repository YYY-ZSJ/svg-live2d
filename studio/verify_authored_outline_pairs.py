"""Compare full-camera native pairing with and without an authored border, retaining every abstention."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from native_strand_pairs import propose,propose_whole
from authored_outline_pairs import arc_samples
from hair_links import sample_cubic
from observe import HERE,browser_for,open_page,pack
from import_svg import import_project
from prepare_paired_paint_holdout import split_painted_outline
from score_hair_continuations import write_json
from verify_whole_native_pairs import JZA,JZA_SIDE,OPENMOJI,STUDY as ANNIE,compare,sources

STUDY=HERE/'examples/continuation-evidence/authored-outline'


def jobs(folder,holdout):
    if holdout:
        spec=json.loads((STUDY/'protocol.json').read_bytes())['independent'];src=STUDY/spec['original']
        assert hashlib.sha256(src.read_bytes()).hexdigest()==spec['sha256']
        prepared=[split_painted_outline(src,spec['registrationOnlyHairSource'],f,folder/('cut-'+str(i+1))) for i,f in enumerate(spec['fractions'])]
        return [('julio','intact',src,[],864,None)]+[('julio',p.name,p/'scene.svg',json.loads((p/'reference.json').read_bytes()),864,'front') for p in prepared]
    result=[]
    for author,base,side in [('openmoji',OPENMOJI,576),('annie',ANNIE/'results/annie-inputs',864),
                             ('ftolosa',STUDY.parent/'paired-material/results/ftolosa',864)]:
        for p in sorted(base.iterdir()):
            if p.is_dir() and (p/'reference.json').is_file():result.append((author,p.name,p/'scene.svg',json.loads((p/'reference.json').read_bytes()),side,'front'))
    for p in sorted((JZA/'full-scene').iterdir()):
        if p.is_dir():result.append(('jza',p.name,p/'scene.svg',json.loads((JZA/'prepared'/p.name/'hidden-reference.json').read_bytes()),JZA_SIDE,'screen'))
    return result+[(name,'intact',src,[],side,None) for name,src,side in [
        ('openmoji',STUDY.parent/'native-pairs/openmoji.svg',576),('annie',ANNIE/'annie.svg',864),
        ('ftolosa',STUDY.parent/'paired-material/ftolosa.svg',864),('jza',JZA/'manga-girl.svg',JZA_SIDE)]]


def score(result,truth):
    scored=compare(sources(result),truth);curves=[]
    if result:
        ids={q['id']:q['surfaceCandidate'] for q in result['visible']};g=result['grid']
        ref={tuple(sorted(('ink-'+str(i),s) for i,s in q['ends'])):np.array(q['hiddenPx']) for q in truth}
        for link in result['connections']:
            if link['hypothesis']!='inferred':continue
            pair=tuple(sorted((ids[i],s) for i,s in link['ends']));record={'pair':pair,'witnesses':link.get('outlineWitnesses',[])}
            if pair in ref:
                hidden=ref[pair];control=(np.array(link['cubic'])-[g['x'],g['y']])/g['step']
                sample=sample_cubic(control,np.linspace(0,1,max(20,2*len(hidden))))
                if link.get('outlinePath'):
                    sample,_=arc_samples((np.array(link['outlinePath'])-[g['x'],g['y']])/g['step'],.25)
                    record['guidedPolylineKnots']=len(link['outlinePath'])
                ds=np.linalg.norm(sample[:,None,:]-hidden[None,:,:],axis=2)
                record['hiddenSymmetricMaxPx']=round(float(max(ds.min(axis=0).max(),ds.min(axis=1).max())),4)
            curves.append(record)
    return {**scored,'curves':curves}


def query(page,truth,**options):
    try:raw=page.evaluate('q=>studio.sourceStroke(q)',options)
    except Exception as exc:
        return {**score(None,truth),'available':False,'reason':str(exc).split('\n')[0]}
    if options.get('discoverForegrounds'):
        scan=propose_whole(raw);out=score(scan['automatic'],truth)
        out.update(checkedMasks=raw['checkedMasks'],frontsMeasured=scan['inspectedFronts'],unmeasured=scan['unmeasuredCompetitors'])
    else:out=score(propose(raw),truth)
    return {**out,'available':True}


def without_witness(browser,work,project,side,truth,witness):
    model=json.loads(project.read_bytes());stack=[model['source']['svg']]
    while stack:
        node=stack.pop()
        if node[1].get('id')==witness:
            node[1]['style']=node[1].get('style','')+';display:none!important';break
        stack.extend(c for c in node[2:] if isinstance(c,list))
    else:raise AssertionError(witness)
    file=work/'without-witness.json';write_json(file,model);html=work/'without-witness.html';pack(file,html)
    page=open_page(browser,html,(720,640),False)
    try:q=query(page,truth,discoverForegrounds=True,authoredOutlines=True,pixelSize=side)
    finally:page.close()
    assert q['available'] and all(w['source']!=witness for r in q['curves'] for w in r['witnesses'])
    return {'removedFromDrawing':witness,'sameSourceStrokeIdsAndGeometry':True,**q}


def verify(dest,holdout):
    dest.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);cases=jobs(work,holdout);result={}
        with sync_playwright() as api,browser_for(api) as browser:
            for artist,title,scene,truth,side,front in cases:
                project=work/'project.json';write_json(project,import_project(scene));html=work/'scene.html';pack(project,html)
                page=open_page(browser,html,(720,640),False)
                try:
                    full={'discoverForegrounds':True,'pixelSize':side}
                    conditions={'native-tangent':query(page,truth,**full),'native-authored':query(page,truth,**full,authoredOutlines=True)}
                    if front:conditions['given-front']=query(page,truth,foreground=front,endpoints=True,pixelSize=side,authoredOutlines=True)
                finally:page.close()
                result[artist+'/'+title]={'sourceSha256':hashlib.sha256(scene.read_bytes()).hexdigest(),'registered':len(truth),'conditions':conditions}
                if artist=='openmoji' and title=='arc-2':
                    witness=next(w['source'] for c in conditions['native-authored']['curves'] for w in c['witnesses'])
                    result[artist+'/'+title]['removeVisibleWitness']=without_witness(browser,work,project,side,truth,witness)
                print(artist,title,{k:([c['right'],c['wrong'],c['missing']] if c['available'] else c['reason']) for k,c in conditions.items()},flush=True)
                write_json(dest/'scores.json',{'cases':result})
    totals={}
    for artist in sorted({k.split('/')[0] for k in result}):
        totals[artist]={}
        for cond in ['native-tangent','native-authored']:
            rows=[v['conditions'][cond] for k,v in result.items() if k.split('/')[0]==artist]
            right,wrong,missing=(sum(q[i] for q in rows) for i in ['right','wrong','missing'])
            recall=right/(right+missing) if right+missing else None;error=wrong/(right+wrong) if right+wrong else None
            totals[artist][cond]={'right':right,'wrong':wrong,'missing':missing,'available':sum(q['available'] for q in rows),
                'attempted':len(rows),'recall':recall,'wrongAmongAccepted':error,'pass':bool(recall is not None and recall>=.8 and error is not None and error<=.08)}
    write_json(dest/'scores.json',{'cases':result,'totals':totals})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--holdout',action='store_true')
    args=parser.parse_args();verify(args.output.resolve(),args.holdout)
