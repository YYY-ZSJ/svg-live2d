"""Post-hoc material diagnosis for the frozen OpenMoji hair outline and the author's separate fill."""
import argparse
import json
from pathlib import Path
import tempfile

import cv2
import numpy as np
from playwright.sync_api import sync_playwright
from observe import browser_for,pack
from replay_native_pairs import original_and_mask,paint_effect,source_and_reference
from score_hair_continuations import write_json
from test_export_media import screenshot_surface,truth_page


def check(root):
    out=root/'openmoji'
    chosen=json.loads((root/'scores.json').read_bytes())['openmoji']['selectedForLocalReview']
    scene,_,_,size,_=source_and_reference('openmoji',root,chosen)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        _,fill=original_and_mask(browser,scene,size,'hair')
        distance=cv2.distanceTransform(np.uint8(~fill),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
        html=Path(tmp)/'player.html';pack(out/'reviewed.svgrig.json',html)
        page=truth_page(browser,html,size)
        result=[];baseline=None
        # The original 2-unit stroke extends 8px outwards at 576/72. Include 1px for antialiasing.
        limit=9
        for t in (0,.5,1.5):
            full=screenshot_surface(page,t)
            ink=np.zeros(fill.shape,bool)
            for target in chosen['parts']:
                ink|=np.abs(paint_effect(page,full,target)).max(axis=2)>8
            outside=ink&(distance>limit)
            if baseline is None:baseline=outside.copy()
            result.append({'time':t,'maxDistanceFromOriginalFillPx':float(distance[ink].max()),
                           'outsideStrokeAllowance':int(outside.sum()),'newOutsideAtPose':int((outside&~baseline).sum())})
        page.close()
    write_json(out/'material-check.json',{'basis':'post-hoc: separate source fill group hair, author paint #F4AA41, open black contour',
        'size':size,'originalStrokeWidthPx':16,'outsideAllowancePx':limit,'poses':result,
        'status':'separated' if any(r['newOutsideAtPose'] for r in result) else 'no outward separation measured'})
    print(result)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);check(parser.parse_args().out.resolve())
