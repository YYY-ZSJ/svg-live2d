"""Score the registered, unseen Purple girl garment without either complete fill or stroke in the solver input."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE,fixture,rule,write_report
from observe import browser_for
from test_cloth_contour import path_d
from test_cloth_exposure import player,proposal,material_at_peak,layer_metrics,saved_patch
from test_cloth_metrics import measure
from test_creation_chain import capture
from test_export_media import difference

ROOT=EVIDENCE/'third-author'
NAME='purple-skirt'
def read(path):return json.loads(path.read_text(encoding='utf8'))
def sha(data):return hashlib.sha256(data).hexdigest()

def study(browser,tmp,out,allow_current):
    freeze=read(ROOT/'freeze.json');c=freeze['case'];damaged_paths=ROOT/'damaged-paths.json'
    assert sha(damaged_paths.read_bytes())==freeze['damagedInputsSha256']
    hashes={p:sha((Path(__file__).resolve().parent/p).read_text(encoding='utf8').encode()) for p in freeze['solverLfSha256']}
    assert allow_current or hashes==freeze['solverLfSha256'],'Use the frozen solver revision or a separate --current output'
    def model(missing):return fixture(tmp,NAME,missing,case=c,asset_root=ROOT,damaged_paths=damaged_paths)
    raw=model(True);ref=model(False);input_source=json.dumps(raw['source']['svg'],ensure_ascii=False)
    for id_ in [c['material'],*c['pairedOutlines']]:assert path_d(ref['source']['svg'],id_) not in input_source
    spec=rule(NAME,'material-contour',c);view={'id':'cloth','view':c['view'],'width':c['pixels'],'height':c['pixels']}
    editor=player(browser,tmp,'strict-missing',raw,'editor');truth=player(browser,tmp,'strict-truth',ref)
    full={'id':'whole','view':ref['view'],'width':round(ref['view'][2]),'height':round(ref['view'][3])}
    _,prior=capture(editor,tmp/'prior.zip',full,[0]);_,native=capture(truth,tmp/'native.zip',full,[0])
    _,before=capture(editor,tmp/'before.zip',view,spec['times'])
    report=proposal(editor,spec)
    state=editor.evaluate('studio.snapshot()');proved=bool(report['proposal'])
    if proved:_,shade=saved_patch(browser,editor,tmp,out,NAME,view,spec,before)
    else:
        write_report(out/(NAME+'.svgrig.json'),state)
        shade,_=material_at_peak(editor,view,c)
    original,rows=material_at_peak(truth,view,c);negative=truth.evaluate('r=>studio.exposure(r)',spec)
    _,after=capture(editor,tmp/'after.zip',full,[0]);editor.close();truth.close()
    scores=measure(browser,tmp,out,NAME,state,case=c,make=model)
    result={'protocol':freeze['study'],'solverHashes':hashes,'matchesFrozenSolver':hashes==freeze['solverLfSha256'],
            'damageIncludesAllPairedOutlines':True,'sourceContainsFullFillOrFullOutline':False,
            'reviewedBy':'Codex visually selected red skirt, belt, source IDs and local range before first scoring',
            'candidate':report.get('proposal',{}).get('evidence') if proved else None,'reason':report.get('withheld'),
            'intactCandidate':negative.get('proposal'),'intactReason':negative.get('withheld'),'missingUnion':report['missingUnion'],
            'accepted':proved,'saveReopenRemoveUndo':proved,'sourceVsDamagedNeutral':difference(native[0],prior[0]),
            'sourceEditVsDamagedNeutral':difference(after[0],prior[0]),'wholeRestFromSolver':report.get('fullRestCheck'),
            'isolatedPeak':layer_metrics(shade,original,rows),'thresholds':scores['summary']['NativeContour']}
    write_report(out/'first-score.json',result)
    assert negative['proposal'] is None and np.array_equal(after[0],prior[0])
    return all(result['thresholds'][k] for k in ('withinAreaAndSoftAlphaDeficit','withinAreaAndBinaryHole'))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--current',action='store_true',help='Accept a different runtime revision, retaining the original first-score evidence.')
    args=parser.parse_args();out=args.output.resolve()
    if args.current and out==(ROOT/'first-run').resolve():parser.error('Write a comparison run to a different directory')
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        passed=study(browser,Path(tmp),out,args.current)
    if not passed:raise SystemExit('Frozen garment exceeded the registered display, binary or soft-alpha threshold; see first-score.json.')
