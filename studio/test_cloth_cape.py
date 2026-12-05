"""Run both frozen contacts of an unseen author's cape, retaining each result even when the other fails."""
import argparse
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE
from observe import browser_for
from test_cloth_transfer import read,study

ROOT=EVIDENCE/'cape'
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--current',action='store_true',help='Compare a newer engine in a separate output folder')
    parser.add_argument('--confirm-fold',action='store_true',help='Supply one local structural confirmation on the previously scored left fold')
    args=parser.parse_args();out=args.output.resolve()
    if args.current and out==(ROOT/'first-run').resolve():parser.error('Choose another output folder for a new solver')
    if args.confirm_fold and not args.current:parser.error('The confirmed fold is a separate condition; add --current')
    results={}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for name in read(ROOT/'freeze.json')['cases']:
            directory=out/name;directory.mkdir(parents=True,exist_ok=True)
            results[name]=study(browser,Path(tmp),directory,args.current,root=ROOT,name=name,corner=args.confirm_fold and name=='left-fold')
    print('Registered contact results',results)
    if not all(results.values()):raise SystemExit('At least one contact exceeded the frozen thresholds; both reports and replays are retained.')
