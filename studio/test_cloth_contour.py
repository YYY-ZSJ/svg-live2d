"""Compare native contour proposals from damaged SVG only with both prior methods and untouched author paint."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from cloth_reference import FROZEN,fixture,rule,write_report
from observe import browser_for
from test_cloth_exposure import player,material_at_peak,layer_metrics,confirm_in_panel,saved_patch
from test_cloth_metrics import measure
from test_creation_chain import capture


def path_d(tree,id_):
    if tree[1].get('id')==id_:return tree[1]['d']
    for child in tree[2:]:
        if isinstance(child,list):
            value=path_d(child,id_)
            if value is not None:return value


def check_case(browser,tmp,out,name):
    c=FROZEN['cases'][name];spec=rule(name,'material-contour');view={'id':'cloth','view':c['view'],'width':c['pixels'],'height':c['pixels']}
    damaged=fixture(tmp,name,True);reference=fixture(tmp,name,False);d=path_d(damaged['source']['svg'],c['material'])
    complete=path_d(reference['source']['svg'],c['material']);assert d!=complete and complete not in json.dumps(damaged)
    editor=player(browser,tmp,name+'-edit',damaged,'editor')
    initial=editor.evaluate('r=>studio.exposure(r)',spec)
    assert initial.get('proposal'),initial.get('withheld')
    assert initial['restCheck']=={'changedPixels':0,'maxError':0}
    assert initial['fullRestCheck']['changedPixels']==0
    old=initial['proposal'];assert old['beforeD']==d and old['d']!=d
    _,before=capture(editor,tmp/(name+'-before.zip'),view,spec['times'])
    confirm_in_panel(editor,spec)
    assert editor.evaluate('studio.snapshot().exposures[0].contour.d')==old['d']
    _,material=saved_patch(browser,editor,tmp,out,name,view,spec,before)
    corrected=editor.evaluate('studio.snapshot()');assert corrected['source']['svg']!=damaged['source']['svg']
    truth=player(browser,tmp,name+'-evaluate',reference)
    negative=truth.evaluate('r=>studio.exposure(r)',spec)
    assert negative['proposal'] is None
    original,rows=material_at_peak(truth,view,c)
    full={'id':'whole','view':reference['view'],'width':round(reference['view'][2]),'height':round(reference['view'][3])}
    raw=player(browser,tmp,name+'-untouched',damaged)
    _,a=capture(raw,tmp/(name+'-raw.zip'),full,[0]);_,b=capture(editor,tmp/(name+'-applied.zip'),full,[0])
    assert np.array_equal(a[0],b[0])
    raw.close();truth.close();editor.close()
    scores=measure(browser,tmp,out,name,corrected)
    report={'sourceMaterial':c['material'],'inputMaterialSha256':hashlib.sha256(d.encode()).hexdigest(),
            'solverInputs':['damaged project','reviewed material and foreground','registered ROI','17 motion times'],
            'heldOutPathAbsentFromInput':True,'manualInput':['foreground and garment IDs','contact region','motion range'],
            'candidate':old['evidence'],'restCheck':initial['restCheck'],'fullRestCheck':initial['fullRestCheck'],'fullNeutralPixelsChanged':0,
            'intactCandidate':negative.get('proposal'),'intactReason':negative.get('withheld'),'intactMissingUnion':negative['missingUnion'],
            'isolatedPeak':layer_metrics(material,original,rows),'editorApplied':True,'saveReopenUndoRemove':True,
            'rawCoordinateSpace':'material-local SVG','thresholds':scores['summary']['NativeContour']}
    write_report(out/(name+'-contour.json'),report)
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--case',choices=FROZEN['cases'])
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
        reports=[check_case(browser,Path(work),out,name) for name in ([args.case] if args.case else FROZEN['cases'])]
    assert all(row['thresholds']['withinAreaAndSoftAlphaDeficit'] and row['thresholds']['withinAreaAndBinaryHole'] for row in reports),reports
