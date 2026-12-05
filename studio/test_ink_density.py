"""Compare Studio against a separate native-SVG renderer at all pre-registered visible ink landmarks."""
import argparse
import json
from pathlib import Path
import tempfile

from playwright.sync_api import sync_playwright
from ink_affine_observation import observe
from observe import browser_for
from test_visible_ink_motion import AREA,PAINT,observe_ink


def run(output,render=None,full=False):
    spec=json.loads((AREA/'ink-position-protocol.json').read_bytes())
    side=json.loads((AREA/'ink-density-protocol.json').read_bytes())['cropSidePixels']
    rows=[]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for id_ in spec['testedPaths']:
            work=Path(tmp)/id_;work.mkdir()
            def score(*args):return observe(browser,work,*args,side,PAINT if full else None)
            row=observe_ink(browser,work,spec,id_,score,render);rows.append(row)
            print(id_,row['phase'],row['withinTriangleAlphaDifference'],flush=True)
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps({'registration':'05d95f0' if render else '021f310','nativeViewport':'full' if full else 'tile','results':rows},separators=(',',':'))+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--render',choices=['path']);p.add_argument('--full',action='store_true');args=p.parse_args();run(args.output,args.render,args.full)
