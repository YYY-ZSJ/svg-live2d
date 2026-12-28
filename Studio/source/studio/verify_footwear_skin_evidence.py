"""Compare the frozen shoe detector and current Studio on the same unlabelled original SVGs."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import types

import numpy as np
from import_svg import import_project
from verify_structure import command, write
from vision_footwear import HERE, Models, capture_registered, review
from vision_footwear_region_benchmark import part_for_leaf, point_score, registered
from weights import CACHE

ROOT = HERE/'examples/holdout/footwear-context/barefoot-holdout'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def archived_detector(commit):
    data = subprocess.check_output(['git','-C',str(HERE),'show',commit+':studio/vision_footwear.py'])
    module = types.ModuleType('registered_footwear_baseline')
    exec(compile(data,commit+'/studio/vision_footwear.py','exec'),module.__dict__)
    return module.review


def assess(key, detection, m, ref, rgb, codes, table):
    leaves = part_for_leaf(m,detection['parts'])
    origin,scale = np.array(m['view'][:2]), np.array(m['view'][2:])/np.array(codes.shape[::-1])
    counts, rows = defaultdict(Counter), []
    for point in ref['points']:
        x,y = point['xy']
        id_ = table.get(int(codes[y,x]))
        if point['source']!=id_ or point['rgb']!=rgb[y,x].tolist():
            raise ValueError(f'登记的原图或可见绘片有变动 {key} {(x,y)}')
        part = leaves.get(id_) or {}
        result = point_score(point,part,origin+np.array([x,y])*scale)
        axes = [a['basis'] for a in part.get('anchorCandidates',[]) if a['basis'] in ('predicted-foot-ankle','reviewed-foot-ankle')]
        counts[point['label']][result['kindScore']]+=1
        rows.append({**result,'shoeAxes':axes,'witness':part.get('footwearReview',{}).get('skinPaintEvidence')})
    return {'byLabel':counts,'settings':detection['footwearReview'],'points':rows}


def compare_case(case, methods, models):
    ref = registered(case)
    raw = case/'source.svg'
    if digest(raw.read_bytes())!=ref['sourceSha256']:
        raise ValueError('输入原稿的 SHA 改变 '+str(raw))
    with tempfile.TemporaryDirectory() as work:
        p = Path(work)/'project.json'
        write(p,import_project(raw))
        command(p,[{'op':'structure.analyze'}])
        model = json.loads(p.read_bytes())
        rgb,codes,table,captures = capture_registered(p,model['view'],max(ref['imageSize']),ref['rgbSha256'])
        result = {key:assess(case.name,fn(model,rgb,codes,table,models),model,ref,rgb,codes,table) for key,fn in methods.items()}
    pairs = list(zip(result['baseline']['points'],result['current']['points']))
    result.update(sourceSha256=ref['sourceSha256'],imageSize=ref['imageSize'],captureSha256=captures,
                  lostCorrectShoes=[a['xy'] for a,b in pairs if a['label']=='shoe' and a['kindScore']=='correct' and b['kindScore']!='correct'],
                  falseShoesOnBareFeet=[b['xy'] for _,b in pairs if b['label']=='bareFoot' and (b['material']=='shoe' or b['shoeAxes'])],
                  changedPaints=sorted({b['source'] for a,b in pairs if a['material']!=b['material'] and b['source']}),
                  explicitStructureReviews=0,humanOperationSeconds=None)
    return result


def run(out):
    protocol = json.loads((ROOT/'protocol.json').read_bytes())
    if digest((ROOT/protocol['newSource']/'points.json').read_bytes())!=protocol['registeredPointsSha256']:
        raise ValueError('新原稿的登记点已变更')
    for name in ('parsing.onnx','pose.onnx'):
        if digest((CACHE/name).read_bytes())!=protocol['weightsSha256'][name]:
            raise ValueError('权重版本已变更 '+name)
    out.mkdir(parents=True,exist_ok=True)
    methods = {'baseline':archived_detector(protocol['baseline']),'current':review}
    models = Models(offline=True)
    summary = {'baseline':protocol['baseline'],'currentProgramSha256LF':digest((HERE/'vision_footwear.py').read_text('utf8').encode()),
               'cases':{}}
    for rel in protocol['cases']:
        case = (ROOT/rel).resolve()
        result = compare_case(case,methods,models)
        write(out/(case.name+'.json'),result)
        entry = {k:result[k] for k in ('lostCorrectShoes','falseShoesOnBareFeet','changedPaints')}
        entry.update({k:result[k]['byLabel'] for k in methods})
        summary['cases'][case.name]=entry
        print(case.name,entry['current'].get('bareFoot'),len(entry['lostCorrectShoes']),flush=True)
    write(out/'summary.json',summary)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    run(ap.parse_args().output)
