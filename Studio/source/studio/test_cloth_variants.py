"""Replay the saved scarf ablations with the same native SVG renderer and held-out author layer."""
import argparse
import json
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from cloth_reference import EVIDENCE,fixture,write_report
from observe import browser_for
from test_cloth_exposure import player
from test_cloth_metrics import measure
from test_creation_chain import capture
from test_export_media import difference

def audit(browser,tmp,out):
    root=EVIDENCE/'native-contour';damaged=fixture(tmp,'scarf',True)
    full={'id':'whole','view':damaged['view'],'width':round(damaged['view'][2]),'height':round(damaged['view'][3])}
    raw=player(browser,tmp,'input-ablation',damaged);_,neutral=capture(raw,tmp/'raw.zip',full,[0]);raw.close()
    result={}
    for label in ['gap-only','joined-study']:
        directory=out/label;directory.mkdir(exist_ok=True,parents=True)
        model=json.loads((root/label/'scarf.svgrig.json').read_text(encoding='utf8'))
        scene=player(browser,tmp,label,model);_,frame=capture(scene,tmp/(label+'.zip'),full,[0]);scene.close()
        metrics=measure(browser,tmp,directory,'scarf',model)['summary']['NativeContour']
        result[label]={'wholeNeutral':difference(frame[0],neutral[0]),'wholePixelsAnyChannelChanged':int((frame[0]!=neutral[0]).any(axis=2).sum()),'registered':metrics,
                       'geometricEvidence':model['exposures'][0]['contour']['evidence']}
    write_report(out/'ablation.json',result)
    assert result['gap-only']['wholePixelsAnyChannelChanged']==0 and not result['gap-only']['registered']['withinAreaAndSoftAlphaDeficit']
    assert result['joined-study']['wholePixelsAnyChannelChanged']>0 and result['joined-study']['registered']['withinAreaAndSoftAlphaDeficit']

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:audit(browser,Path(tmp),out)
