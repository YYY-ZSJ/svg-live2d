"""Post-hoc blind-to-label inference on all five previously scored character drawings."""
import argparse
from collections import Counter,defaultdict
import hashlib
import json
from pathlib import Path
import tempfile
import zipfile

import numpy as np
from PIL import Image
from import_svg import import_project
from verify_cohort_motion import compare_motion
from verify_structure import visible_scores,write
from vision_anime_structure import HERE,SPEC,KINDS,infer_files,visible_labels,proposal,records
from vision_capture import grab
from vision_vectorize import vectorize

BASE=HERE/'examples'/'holdout'/'cohort-5'
PALETTE=np.uint8([[244,243,239],[122,84,159],[234,184,47],[235,148,142],[228,184,146],[66,117,162],[93,144,92]])


def tally(rows):
    confusion=defaultdict(Counter)
    for q in rows:confusion[q['reference']][q['prediction']]+=1
    correct=sum(c[k] for k,c in confusion.items());refused=sum(c['unknown'] for c in confusion.values())
    return {'points':len(rows),'correct':correct,'wrong':len(rows)-correct-refused,'abstained':refused,'confusion':dict(confusion)}


def score(name,ref,m,old,rgb,codes,ids,rawfile,picture,out,previous_rows=None):
    with np.load(rawfile) as raw:
        assert str(raw['weightSha256'])==SPEC['weightSha256'] and str(raw['rgbSha256'])==hashlib.sha256(rgb.tobytes()).hexdigest()
        fine,kind=visible_labels(raw['logits']);timing={k:float(raw[k]) for k in ('seconds','loadSeconds','verifySeconds')}
    s=proposal(m,old['sourceFingerprint'],rgb,codes,ids,fine,kind,timing);out.mkdir()
    overlay=np.rint(.60*rgb+.40*PALETTE[kind]).astype(np.uint8);Image.fromarray(overlay).save(out/'visible.png')
    if previous_rows is None:previous_rows=json.loads((BASE/'first-pass'/name/'result.json').read_bytes())['rows']
    native=visible_scores(s,codes,ids,ref)['points']
    raster,regions,rt=vectorize(picture,rgb,np.where(kind>0,fine,255).astype(np.uint8),kind)
    parts=records(regions,rt,fine,kind,raster['view'])
    rebuilt=visible_scores({'parts':parts},regions,rt,ref)['points']
    pixel=[{**q,'target':None,'prediction':KINDS[kind[q['xy'][1],q['xy'][0]]]} for q in native]
    conditions={'previousNative':previous_rows['consensusNative'],'animeNative':native,'previousRebuild':previous_rows['rgbAlone'],
                'animeRebuild':rebuilt,'animePixels':pixel}
    motion=compare_motion(m,{'A':old,'B':s,'C':s},ref,codes,ids,out)
    result={'sourceRgbSha256':s['reference']['rgbSha256'],'weightsSha256':SPEC['weightSha256'],'timingSeconds':timing,
            'methods':{k:tally(v) for k,v in conditions.items()},'rows':conditions,'motion':motion,
            'visibleHairFragments':len(s['hairTracks']['visible']),'inferredConnections':s['hairTracks']['inferred'],
            'inferredSourceLinks':s['connections'],'candidateKinds':dict(Counter(p['kind'] for p in s['parts'])),
            'hiddenTruth':None,'humanOperationSeconds':None}
    write(out/'result.json',result);return result


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);a=ap.parse_args()
    reg=json.loads((BASE/'freeze.json').read_bytes());out=a.output;out.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as folder,zipfile.ZipFile(BASE/'first-pass'/'editable-projects.zip') as archive:
        t=Path(folder);cases={};jobs=[]
        for name,item in reg['cases'].items():
            case=BASE/name;src=case/item['original'];ref=json.loads((case/'reference.json').read_bytes())
            assert hashlib.sha256(src.read_bytes()).hexdigest()==item['originalSha256']
            assert hashlib.sha256((case/'reference.json').read_bytes()).hexdigest()==item['referenceSha256']
            m=import_project(src);previous=json.loads(archive.read(name+'/C.svgrig.json'))
            if m['source']['sha256']!=previous['source']['sha256'] or m['view']!=previous['view']:raise ValueError('首测工程原图不符')
            # Byte serialization of namespace declarations changed after the original cohort.
            # All three players use the very same frozen source tree and its actual fingerprint.
            m['source']=previous['source'];p=t/(name+'.json');write(p,m);rgb,codes,table=grab(p,m['view'],max(ref['rasterSize']),offline=True)
            assert hashlib.sha256(rgb.tobytes()).hexdigest()==item['rgbSha256']
            pic=t/(name+'.png');Image.fromarray(rgb).save(pic);raw=t/(name+'.npz')
            jobs.append({'image':str(pic),'output':str(raw)})
            old=previous['structure']
            cases[name]=(ref,m,old,rgb,codes,table,raw,pic)
        infer_files(jobs);results={}
        for name,case in cases.items():
            row=score(name,*case,out/name);results[name]=row['methods'];print(name,{k:(v['correct'],v['wrong'],v['abstained']) for k,v in row['methods'].items()},flush=True)
    means={method:{key:sum(r[method][key]/r[method]['points'] for r in results.values())/len(results) for key in ('correct','wrong','abstained')}
           for method in next(iter(results.values()))}
    write(out/'summary.json',{'cohort':'previously analyzed five-author development regression','equalAuthorMean':means,'counts':results})


if __name__=='__main__':main()
