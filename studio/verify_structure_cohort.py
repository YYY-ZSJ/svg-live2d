"""Score the frozen independent-author cohort. The recognition functions never receive the reference points."""
import argparse
import collections
import hashlib
import json
import math
import subprocess
import tempfile
from pathlib import Path
from PIL import Image
from import_svg import import_project
from observe import HERE
from verify_cohort_motion import compare_motion
from verify_structure import command,visible_scores,write
from vision_capture import grab
from vision_structure import CATEGORIES,PARTS,CACHE,Models,analyze,evidence
from vision_vectorize import vectorize
from vision_review import refine

BASE=HERE/'examples/holdout/cohort-5'
CLI=['node',str(HERE/'cli.mjs')]
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def code_sha(path):return hashlib.sha256(path.read_bytes().replace(b'\r\n',b'\n')).hexdigest()

def counts(rows):
    correct=sum(r['reference']==r['prediction'] for r in rows);unknown=sum(r['prediction']=='unknown' for r in rows)
    matrix=collections.defaultdict(collections.Counter)
    for r in rows:matrix[r['reference']][r['prediction']]+=1
    return {'points':len(rows),'correct':correct,'wrong':len(rows)-correct-unknown,'abstained':unknown,'confusion':dict(matrix)}

def labels_only(model):
    js="""import {svgStructure} from './structure-svg.mjs';import {readFileSync} from 'node:fs';
      const m=JSON.parse(readFileSync(0,'utf8')),s=svgStructure(m),parts=new Map(s.parts.map(p=>[p.id,p])),out=[];
      function visit(n,kind){if(!Array.isArray(n))return;const v=parts.get(n[1].id);if(v&&v.kind!=='unknown')kind=v.kind;
        if(n[1].id)out.push({id:n[1].id,kind:kind==='strand'?'hair':kind});for(const c of n.slice(2))visit(c,kind);}
      visit(m.source.svg,'unknown');console.log(JSON.stringify({parts:out}));"""
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',js],input=json.dumps(model).encode(),cwd=HERE))

def junction_scores(scene,ref,reach=14):
    rows=[{'front':front,'behind':back,'at':[x,y],'predictions':[]} for front,back,x,y in ref['relations']]
    outside=0
    def surface(n):return CATEGORIES.get(PARTS[n],'clothing')
    for candidate in scene['junctions']:
        if candidate['status']!='supported':continue
        nearest=min(rows,key=lambda r:math.dist(r['at'],candidate['at']),default=None)
        if nearest is None or math.dist(nearest['at'],candidate['at'])>reach:outside+=1;continue
        front=surface(candidate['front']);behind=list(dict.fromkeys(surface(n) for n in candidate['behind']))
        nearest['predictions'].append({'at':candidate['at'],'front':front,'behind':behind,'matches':front==nearest['front'] and nearest['behind'] in behind})
    pred=[p for r in rows for p in r['predictions']];true=sum(p['matches'] for p in pred)
    return {'registered':len(rows),'matched':sum(any(p['matches'] for p in r['predictions']) for r in rows),
            'predictionsInRegisteredDisks':len(pred),'correctInDisks':true,'unscoredOutsideDisks':outside,'radiusPx':reach,'rows':rows}

def corrected(model_file,s,codes,ids,ref,work):
    seeds=[];assigned={}
    for kind,x,y in ref['seeds']:
        target=ids.get(int(codes[y,x]))
        if target is None:continue
        if target in assigned and assigned[target]!=kind:raise ValueError('事前确认点对同一绘图给出冲突归属 '+target)
        if target not in assigned:seeds.append({'kind':kind,'id':target,'point':[x,y]});assigned[target]=kind
    command(model_file,[{'op':'structure.import','value':s}])
    command(model_file,[{'op':'structure.confirm','id':v['id'],'value':{'kind':v['kind']},'note':'固定的局部原图判读'} for v in seeds])
    try:
        reviewed=refine(model_file);propagation='applied'
    except ValueError as exc:
        if '有充分可见像素的实色部件' not in str(exc):raise
        reviewed=json.loads(model_file.read_bytes())['structure'];propagation='no eligible flat-paint seed'
    def scores(struct):
        rows=visible_scores(struct,codes,ids,ref)['points'];return {'all':counts(rows),'outsideConfirmedObjects':counts([r for r in rows if r['target'] not in assigned])}
    return {'seeds':seeds,'before':scores(s),'after':scores(reviewed),'propagation':propagation,'exercisedAppearance':reviewed.get('localAppearanceReview'),'humanSeconds':None}

def score_case(case,registered,models,out,motion):
    ref=json.loads((case/'reference.json').read_bytes());src=case/registered['original'];model=import_project(src)
    assert sha(src)==ref['sourceSha256']==registered['originalSha256'] and sha(case/'reference.json')==registered['referenceSha256']
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder);project=work/'project.json';write(project,model)
        rgb,codes,ids=grab(project,model['view'],max(ref['rasterSize']));assert list(rgb.shape[1::-1])==ref['rasterSize']
        assert hashlib.sha256(rgb.tobytes()).hexdigest()==registered['rgbSha256']
        fingerprint=json.loads(subprocess.check_output([*CLI,'fingerprint',str(project)]))['sha256']
        scene,arrays=analyze(rgb,models)
        fine=evidence(model,rgb,codes,ids,scene,arrays,'fine-only')
        consensus=evidence(model,rgb,codes,ids,scene,arrays,'material-consensus')
        for s in [fine,consensus]:s['sourceFingerprint']=fingerprint
        opaque={i:'draw-'+str(j) for j,i in enumerate(ids)}
        # No SVG tree, original labels or names cross this branch. Coverage is identical to the native paint pass.
        geometric=evidence({'view':model['view'],'source':{'sha256':model['source']['sha256']},'revision':0},rgb,codes,opaque,scene,arrays,'material-consensus')
        image=work/'original.png';Image.fromarray(rgb).save(image)
        rebuilt,regions,rt=vectorize(image,rgb,arrays[2],arrays[1])
        raster=evidence(rebuilt,rgb,regions,rt,scene,arrays,'material-consensus')
        methods={};details={}
        for label,s,c,t in [('sourceLabels',labels_only(model),codes,ids),('fineNative',fine,codes,ids),('consensusNative',consensus,codes,ids),
                             ('anonymousGeometry',geometric,codes,opaque),('rgbAlone',raster,regions,rt)]:
            rows=visible_scores(s,c,t,ref)['points'];methods[label]=counts(rows);details[label]=rows
        review=corrected(project,consensus,codes,ids,ref,work)
        result={'sourceSha256':sha(src),'referenceSha256':sha(case/'reference.json'),'methods':methods,'rows':details,'localReview':review,
                'junctions':junction_scores(scene,ref),'hairContinuations':len(consensus['connections']),'inferredHairBridges':len(consensus['hairTracks']['inferred']),
                'nativeDrawables':len(ids),'rgbDerivedRegions':len(rt),'hiddenCompletionTruth':None,'humanCorrectionSeconds':None}
        if motion:result['motion']=compare_motion(model,{'A':fine,'B':consensus,'C':consensus},ref,codes,ids,out)
    (out/'result.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8',newline='\n')
    return result

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--case',action='append')
    ap.add_argument('--points-only',action='store_true',help='只执行静止归属、局部纠正和遮挡关系');args=ap.parse_args()
    reg=json.loads((BASE/'freeze.json').read_bytes())
    for path,value in reg['codeSha256'].items():
        if code_sha(HERE/path)!=value:raise ValueError('评分或识别代码有变，请使用预登记提交 '+path)
    for key,value in reg['weightsSha256'].items():
        if sha(CACHE/key)!=value:raise ValueError('模型权重与预登记不符 '+key)
    selected=args.case or list(reg['cases']);models=Models(portrait=True,depth=False);total={}
    for name in selected:
        result=score_case(BASE/name,reg['cases'][name],models,args.output/name,not args.points_only);total[name]=result['methods']
        print(name,{kind:(d['correct'],d['wrong'],d['abstained']) for kind,d in total[name].items()},flush=True)
    averages={k:{v:sum(r[k][v]/r[k]['points'] for r in total.values())/len(total) for v in ['correct','wrong','abstained']} for k in next(iter(total.values()))}
    write(args.output/'summary.json',{'registered':list(reg['cases']),'exercised':list(total),'motion':not args.points_only,'perAuthor':total,'equalAuthorMean':averages})

if __name__=='__main__':main()
