"""Measure the contour extractor on many alpha/tone combinations, preserving exact SVG paths."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import sys
import time

import numpy as np
from observe import HERE
from vision_vectorize import paint_contours

BASE='d1b8a6c'


def run(out):
    previous={}
    code=subprocess.check_output(['git','show',BASE+':studio/vision_vectorize.py'],cwd=HERE.parent)
    exec(compile(code,'<frozen-vectorizer>','exec'),previous)
    size=384;y,x=np.mgrid[:size,:size]
    paints=(x*255//(size-1)+(y//48)*256).astype(np.uint16)
    mask=(x+y>=31)&((x-size//2)**2+(y-size//2)**2>16**2)
    inks=np.unique(paints[mask])
    def baseline():return [(int(i),previous['boundary_path'](mask&(paints==i),(0,0))) for i in inks]
    results={};signature=None
    for name,generate in [('baseline',baseline),('current',lambda:list(paint_contours(mask,paints,(0,0))))]:
        times=[]
        for _ in range(3):
            start=time.perf_counter();paths=generate();times.append(time.perf_counter()-start)
        digest=hashlib.sha256(json.dumps(paths).encode()).hexdigest()
        if signature is not None:assert digest==signature
        signature=digest;results[name]=times
    record={'baseline':BASE,'size':[size,size],'paints':len(inks),'visibleCells':int(mask.sum()),'polygonListSha256':signature,
            'seconds':results,'processor':platform.processor(),'platform':platform.platform(),'python':sys.version.split()[0],'numpy':np.__version__}
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(record,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);run(parser.parse_args().out)
