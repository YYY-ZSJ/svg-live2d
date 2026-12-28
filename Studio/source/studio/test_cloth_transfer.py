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
from test_cloth_exposure import player,proposal,material_at_peak,layer_metrics,saved_patch,confirm_in_panel
from test_cloth_metrics import measure
from test_creation_chain import capture
from test_export_media import difference

ROOT=EVIDENCE/'third-author'
NAME='purple-skirt'
def read(path):return json.loads(path.read_text(encoding='utf8'))
def sha(data):return hashlib.sha256(data).hexdigest()

def study(browser,tmp,out,allow_current,outline=False,*,root=ROOT,name=NAME,corner=False,confirm_ui=False,source_span=False):
    freeze=read(root/'freeze.json');c=freeze['cases'][name] if 'cases' in freeze else freeze['case'];damaged_paths=root/'damaged-paths.json'
    assert sha(damaged_paths.read_bytes())==freeze['damagedInputsSha256']
    hashes={p:sha((Path(__file__).resolve().parent/p).read_text(encoding='utf8').encode()) for p in freeze['solverLfSha256']}
    assert allow_current or hashes==freeze['solverLfSha256'],'Use the frozen solver revision or a separate --current output'
    def model(missing):return fixture(tmp,name,missing,case=c,asset_root=root,damaged_paths=damaged_paths)
    raw=model(True);ref=model(False);input_source=json.dumps(raw['source']['svg'],ensure_ascii=False)
    for id_ in [c['material'],*c.get('pairedOutlines',[])]:assert path_d(ref['source']['svg'],id_) not in input_source
    spec=rule(name,'material-contour',c);view={'id':'cloth','view':c['view'],'width':c['pixels'],'height':c['pixels']}
    if outline:spec['outline']=c['pairedOutlines'][0]
    if corner:spec['contourMode']='corner'
    if source_span:spec['contourMode']='source-span'
    editor=player(browser,tmp,'strict-missing',raw,'editor');truth=player(browser,tmp,'strict-truth',ref)
    full={'id':'whole','view':ref['view'],'width':round(ref['view'][2]),'height':round(ref['view'][3])}
    _,prior=capture(editor,tmp/'prior.zip',full,[0]);_,native=capture(truth,tmp/'native.zip',full,[0])
    _,before=capture(editor,tmp/'before.zip',view,spec['times'])
    if outline or corner or confirm_ui:
        report=editor.evaluate('r=>studio.exposure(r)',spec)
        if report['proposal']:confirm_in_panel(editor,spec)
    else:report=proposal(editor,spec)
    state=editor.evaluate('studio.snapshot()');proved=bool(report['proposal'])
    if proved:_,shade=saved_patch(browser,editor,tmp,out,name,view,spec,before,c)
    else:
        write_report(out/(name+'.svgrig.json'),state)
        shade,_=material_at_peak(editor,view,c)
    original,rows=material_at_peak(truth,view,c);negative=truth.evaluate('r=>studio.exposure(r)',spec)
    _,after=capture(editor,tmp/'after.zip',full,[0]);editor.close();truth.close()
    scores=measure(browser,tmp,out,name,state,case=c,make=model)
    result={'protocol':freeze['study'],'solverHashes':hashes,'matchesFrozenSolver':hashes==freeze['solverLfSha256'],
            'materialDependencies':{p:sha((Path(__file__).resolve().parent/p).read_text(encoding='utf8').encode()) for p in ['exposure-grid.mjs','exposure-outline.mjs','exposure-span-mask.mjs','exposure-verification.mjs'] if (Path(__file__).resolve().parent/p).exists()},
            'damageIncludesAllPairedOutlines':True,'sourceContainsFullFillOrFullOutline':False,
            'reviewedBy':'Codex selected source IDs, contact and local motion range from original artwork before first scoring. '+c['basis'],
            'candidate':report.get('proposal',{}).get('evidence') if proved else None,'reason':report.get('withheld'),
            'intactCandidate':negative.get('proposal'),'intactReason':negative.get('withheld'),'missingUnion':report['missingUnion'],
            'condition':'confirmed common cubic span' if source_span else 'confirmed shared outline' if outline else 'confirmed corner' if corner else 'named fill only',
            'pairedOutline':({k:v for k,v in report['proposal']['outline'].items() if k not in ['beforeD','d']}
                             if proved and outline else None),
            'accepted':proved,'acceptedInEditor':proved and (outline or corner or confirm_ui),'saveReopenRemoveUndo':proved,'sourceVsDamagedNeutral':difference(native[0],prior[0]),
            'sourceEditVsDamagedNeutral':difference(after[0],prior[0]),'wholeRestFromSolver':report.get('fullRestCheck'),
            'isolatedPeak':layer_metrics(shade,original,rows),'thresholds':scores['summary']['NativeContour']}
    if proved and report['proposal'].get('spanWindow'):
        result['localSpan'] = {'window': report['proposal']['spanWindow'], 'rejected': report['rejectedRepresentation'],
                               'sourcePathRetained': path_d(state['source']['svg'], c['material']) == path_d(raw['source']['svg'], c['material'])}
        assert result['localSpan']['sourcePathRetained']
    write_report(out/'first-score.json',result)
    assert negative['proposal'] is None and np.array_equal(after[0],prior[0])
    return all(result['thresholds'][k] for k in ('withinAreaAndSoftAlphaDeficit','withinAreaAndBinaryHole'))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--current',action='store_true',help='Accept a different runtime revision, retaining the original first-score evidence.')
    parser.add_argument('--outline',action='store_true',help='Supply one additional local confirmation of the paired outline.')
    args=parser.parse_args();out=args.output.resolve()
    if args.outline and not args.current:parser.error('The paired outline is a separate post-freeze condition; add --current')
    if args.current and out==(ROOT/'first-run').resolve():parser.error('Write a comparison run to a different directory')
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        passed=study(browser,Path(tmp),out,args.current,args.outline)
    if not passed:raise SystemExit('Frozen garment exceeded the registered display, binary or soft-alpha threshold; see first-score.json.')
