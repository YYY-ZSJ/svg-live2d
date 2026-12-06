"""Compare stage-by-stage hair evidence on full original artwork with the frozen hand placements."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image

from import_svg import import_project
from observe import HERE
from prepare_full_strand_scene import STUDY, SIDE
from score_hair_continuations import CASE_DIR, infer, score, write_json
from vision_anime_structure import infer_files, KINDS, proposal, visible_labels
from vision_capture import grab


def in_fixture(values, local, matrix):
    width,height=local['pixels']
    x,y,w,h=local['view']
    yy,xx=np.indices((height,width));x=x+(xx+.5)*w/width;y=y+(yy+.5)*h/height
    a,b,c,d,e,f=matrix
    col=np.floor(a*x+c*y+e).astype(int);row=np.floor(b*x+d*y+f).astype(int)
    valid=(col>=0)&(col<values.shape[1])&(row>=0)&(row<values.shape[0])
    crop=np.zeros((height,width),dtype=values.dtype)
    crop[valid]=values[row[valid],col[valid]]
    return crop


def source_pairs(candidate, known_ids, reference):
    truth={tuple(sorted('ink-'+str(i) for i,_ in row['ends'])) for row in reference}
    result={}
    for include_alternatives in (False,True):
        offered=[c for c in candidate['connections'] if include_alternatives or c['hypothesis']=='inferred']
        pairs={tuple(sorted([c['part'],c['owner']])) for c in offered}
        here={pair for pair in pairs if known_ids.intersection(pair)}
        result['withAlternatives' if include_alternatives else 'accepted']={
            'right':len(here&truth),'wrong':len(here-truth),'missing':len(truth-here),
            'matched':sorted(here&truth),'wrongRegistered':sorted(here-truth),
            'unscoredBothUnregistered':sorted(pairs-here)}
    return result


def measure_case(name, layout, project, fp, rgb, codes, table, logits, protocols, out):
    source,study=protocols
    with np.load(logits) as cache:
        assert str(cache['rgbSha256'])==hashlib.sha256(rgb.tobytes()).hexdigest()
        fine,classes=visible_labels(cache['logits'])
    prep=STUDY/'prepared'/name
    truth=json.loads((prep/'hidden-reference.json').read_bytes())
    visible=json.loads((prep/'visible.json').read_bytes());known={v['target'] for v in visible}
    hair=KINDS.index('hair');predicted=(classes!=0)&(classes!=hair)
    mask=in_fixture(predicted,source,layout['layerToAnalysisPixels'])
    actual=np.asarray(Image.open(prep/'occluder.png'))>=source['maskAlpha']
    agreement={'truthArea':int(actual.sum()),'predictedArea':int(mask.sum()),'intersection':int((mask&actual).sum()),
               'iou':float((mask&actual).sum()/(mask|actual).sum())}
    cropped=in_fixture(classes,source,layout['layerToAnalysisPixels'])
    agreement['materialOnOccluder']={k:int((cropped[actual]==i).sum()) for i,k in enumerate(KINDS)}
    comparisons={}
    for cond in study['conditions']:
        rule,gap=cond['rule'],cond['maxGapPx']
        _,guess=infer(prep,{**source,'maxGapPx':gap},single_interval=rule=='single-interval',mask=mask)
        counts=score(guess,truth)
        comparisons[f'{rule}/{gap}']={'eligibleEnds':guess['eligibleEnds'],'accepted':counts['ordered'],
                                     'withAlternatives':counts['orderedPlusAlternatives']}
    results={}
    for mode in ('sampled-fraction','single-interval','single-interval-wide'):
        report=proposal(project,fp,rgb,codes,table,fine,classes,{},mode)
        tracks=report['hairTracks'];sources={p['id']:p for p in report['parts']}
        results[mode]={'longSide':max(rgb.shape[:2]),'maxGapPx':tracks['maxGapPx'],'visibleTraces':len(tracks['visible']),
                       'tracedToRegistered':sum(f.get('surfaceCandidate') in known for f in tracks['visible']),
                       'rawGenerated':len(tracks['inferred']),'rawAlternatives':len(tracks['alternatives']),
                       'withSourceOwners':len(report['connections']),'registeredMaterials':{
                           i:{'kind':sources[i]['kind'],'visibleIdPixels':sources[i]['observations']['pixels']} for i in sorted(known)},
                       **source_pairs(report,known,truth)}
        if name=='hand-right' and mode=='single-interval-wide':
            input_file=out/'input.svgrig.json';write_json(input_file,project)
            cmd={'op':'structure.import','expectRevision':project['revision'],'value':report}
            with tempfile.TemporaryDirectory() as tmp:
                working=Path(tmp)/'model.json';working.write_bytes(input_file.read_bytes())
                subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(working),'-'],input=json.dumps(cmd).encode(),check=True,stdout=subprocess.DEVNULL)
                (out/'character.svgrig.json').write_bytes(working.read_bytes())
    original=np.asarray(Image.open(STUDY/'full-scene'/name/'screen-alpha.png'))>=source['maskAlpha']
    overlay=rgb.copy()
    for m,color in [(original&predicted,(0,150,110)),(original&~predicted,(245,60,45))]:
        overlay[m]=(.3*overlay[m]+.7*np.array(color)).astype('uint8')
    thumb=Image.fromarray(overlay);thumb.thumbnail((432,317));thumb.save(out/(name+'.png'))
    return {'registeredTruth':len(truth),'closeupMask':agreement,'givenFragmentsPredictedOccluder':comparisons,'fullRgb':results}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    layouts=json.loads((STUDY/'full-scene/inputs.json').read_bytes())
    protocols=tuple(json.loads(f.read_bytes()) for f in [STUDY/'protocol.json',CASE_DIR/'bridge-protocol.json'])
    jobs=[];captures={}
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        for name,layout in layouts.items():
            folder=STUDY/'full-scene'/name
            for filename,digest in layout['files'].items():
                if hashlib.sha256((folder/filename).read_bytes()).hexdigest()!=digest:raise ValueError('封存输入发生变化 '+name+'/'+filename)
            project=import_project(folder/'scene.svg')
            file=work/(name+'.json');write_json(file,project)
            fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(file)]))['sha256']
            rgb,codes,table=grab(file,project['view'],SIDE,offline=True)
            raster=work/(name+'.png');Image.fromarray(rgb).save(raster)
            output=work/(name+'.npz');jobs.append({'image':str(raster),'output':str(output)})
            captures[name]=(project,fp,rgb,codes,table,output)
        infer_files(jobs)
        cases={name:measure_case(name,layout,*captures[name],protocols,out) for name,layout in layouts.items()}
    totals={mode:{k:sum(c['fullRgb'][mode]['accepted'][k] for c in cases.values()) for k in ('right','wrong','missing')}
            for mode in next(iter(cases.values()))['fullRgb']}
    write_json(out/'scores.json',{'experiment':'jza-full-scene-hair-endpoints-v1','cases':cases,'autoAccepted':totals})
    print(totals)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path)
    verify(p.parse_args().out.resolve())
