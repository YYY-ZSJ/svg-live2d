"""Repeat wall-clock measurements separately when a frozen accuracy run omitted timing output."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from time import perf_counter


def run(studio,output):
    # Point at an unpacked, fixed Git archive so all measured inference functions are from that version.
    sys.path.insert(0,str(studio.resolve()))
    import numpy as np
    from PIL import Image
    from import_svg import import_project
    from verify_structure import write
    from vision_anime_refine import optional_expert,review
    from vision_anime_structure import infer_files,proposal,visible_labels
    from vision_capture import grab
    from vision_anime_refine_study import motion_request
    base=studio/'examples/holdout/material-axis-2';frozen=json.loads((base/'freeze.json').read_bytes())
    report={}
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);jobs=[];loaded=[]
        for name in frozen['cases']:
            path=base/name;ref=json.loads((path/'reference.json').read_bytes());m=import_project(path/'source.svg')
            file=t/(name+'.json');write(file,m);start=perf_counter();rgb,codes,table=grab(file,m['view'],max(ref['rasterSize']),offline=True);capture=perf_counter()-start
            if sha256(rgb.tobytes()).hexdigest()!=ref['rgbSha256']:raise ValueError('参考渲染不同 '+name)
            start=perf_counter();old,_=optional_expert(m,rgb,codes,table);old_elapsed=perf_counter()-start
            fp=json.loads(subprocess.check_output(['node',str(studio/'cli.mjs'),'fingerprint',str(file)]))['sha256']
            raw=t/(name+'.npz');pic=t/(name+'.png');Image.fromarray(rgb).save(pic)
            jobs.append({'image':str(pic),'output':str(raw)});loaded.append((name,raw,ref,m,rgb,codes,table,old,fp))
            report[name]={'sourceCaptureSeconds':capture,'naturalLoadAndAnalysisSeconds':old_elapsed}
        start=perf_counter();infer_files(jobs);worker=perf_counter()-start
        for name,raw,ref,m,rgb,codes,table,old,fp in loaded:
            with np.load(raw) as a:
                fine,kind=visible_labels(a['logits'])
                times={k:float(a[k]) for k in ('seconds','loadSeconds','verifySeconds')}
            first=proposal(m,fp,rgb,codes,table,fine,kind,times)
            req=motion_request(ref['motion']['referencePaintId'],m,ref)
            start=perf_counter();review(m,first,old,rgb,codes,table,expert='registered-natural',axis_request=req);refine=perf_counter()-start
            report[name].update(animeForwardSeconds=times['seconds'],batchLoadSeconds=times['loadSeconds'],
                                batchVerifySeconds=times['verifySeconds'],materialAndAxisSeconds=refine)
    write(output,{'kind':'separate repeated run after the frozen first accuracy result','batchAnimeSubprocessSeconds':worker,
                  'cases':report,'humanOperationSeconds':None});print(report)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('frozen_studio',type=Path);ap.add_argument('output',type=Path)
    a=ap.parse_args();run(a.frozen_studio,a.output)
