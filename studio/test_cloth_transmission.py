"""Probe actual composited paint behind another translucent piece after the known front moves."""
import argparse
import hashlib
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from cloth_reference import FROZEN, fixture, rule, write_report
from observe import browser_for
from test_cloth_composite import scene as group_scene
from test_cloth_exposure import confirm_in_panel, evidence_movie, player
from test_cloth_paint_frame import difference, index
from test_cloth_pattern import TIMES, VIEW, historical, report, spec, swatch
from test_creation_chain import capture, dispatch
from verify_head import sheet

CASES = ('one-veil','moving-veils','gradient','pattern','selector','mesh','alpha-only','same-paint','near-opaque',
         'small-window','opaque','translucent-front','clip-hole','sleeve-control')
ACCEPT = {'one-veil','moving-veils','gradient','pattern','selector','mesh','alpha-only','sleeve-control'}


def scene(tmp, name, damaged):
    if name == 'sleeve-control':
        model = fixture(tmp, 'sleeve', damaged)
        cloth = FROZEN['cases']['sleeve']
        viewport = {'id':'sleeve', 'view':cloth['view'], 'width':cloth['pixels'], 'height':cloth['pixels']}
        m = model['view']
        model['source']['svg'].append(['rect', {'id':'overlay-veil','x':str(m[0]),'y':str(m[1]),
                                          'width':str(m[2]),'height':str(m[3]),'fill':'#68869e','opacity':'.42'}])
        return model, rule('sleeve','material-contour'), viewport
    model = (group_scene(tmp,'mesh',damaged)[0] if name=='mesh' else
             swatch(tmp, 'gradient' if name=='gradient' else 'box-content', damaged and name!='clip-hole'))
    nodes = index(model['source']['svg'])
    if name not in ('gradient','pattern'):
        nodes['silk'][1].update({'fill': '#edf0e9' if name == 'same-paint' else '#903f6a', 'fill-opacity':'.82'})
    if name == 'translucent-front':
        nodes['flap'][1]['opacity'] = '.65'
    if name == 'clip-hole' and damaged:
        defs = next(n for n in model['source']['svg'][2:] if isinstance(n,list) and n[0]=='defs')
        defs.append(['clipPath',{'id':'preserved-tailoring'},['path',{'d':'M0 0H150V110H0Z M51 49V64H68V49Z','clip-rule':'evenodd'}]])
        nodes['silk'][1]['clip-path'] = 'url(#preserved-tailoring)'
    opacity = {'near-opaque':'.98', 'opaque':'1'}.get(name,'.42')
    garment = nodes['sewing']
    garment.append(['path',{'id':'overlay-veil','d':'M36 29Q75 26 89 38V89H36Z','fill':'#68869e','opacity':opacity}])
    if name == 'alpha-only':
        nodes['paper'][1]['fill']='none'
        garment[-1][1]['fill']=nodes['silk'][1]['fill']='#000000'
    if name == 'selector':
        garment[-1][1]['opacity']='1'
        model['source']['svg'].append(['style',{'id':'veil-paint'},'#sewing > #overlay-veil {opacity:.42 !important}'])
        model['rig']['bone']={'roll':'slide','pivot':[51,42],'members':['overlay-veil']}
    if name == 'small-window':
        garment.append(['path',{'id':'weave','d':'M34 28H92V90H34Z M57 50V60H61V50Z','fill-rule':'evenodd',
                                'fill':'#626581','opacity':'.955'}])
    if name == 'moving-veils':
        garment.append(['path',{'id':'crossing-veil','d':'M30 36L59 33 66 78 29 83Z','fill':'#eeb4cc','opacity':'.42'}])
        model['rig']['forms'].append({'id':'veil-fold','target':'crossing-veil','axes':[{'parameter':'slide','keys':[0,1]}],
                                     'keys':[{'at':[1],'value':{'move':[12,3]}}]})
    return model, spec(False), VIEW


def trial(browser,tmp,out,name,baseline):
    damaged,specification,view = scene(tmp,name,True)
    complete,_,_ = scene(tmp,name,False)
    editor = player(browser,tmp,name+'-damaged',damaged,'editor' if name=='one-veil' and not baseline else 'player')
    answer = report(editor,specification)
    accepted = bool(answer.get('proposal'))
    if baseline:
        editor.close()
        return {'candidate':accepted,'reason':answer.get('withheld'),'directUnion':answer['missingUnion']}
    assert accepted == (name in ACCEPT),(name,answer.get('transmission'),answer.get('withheld'))
    truth = player(browser,tmp,name+'-source',complete)
    _,old = capture(editor,tmp/'broken.zip',view,TIMES)
    _,exact = capture(truth,tmp/'authored.zip',view,TIMES)
    residual = [difference(a,b) for a,b in zip(old,exact)]
    result = {'candidate':accepted, 'reason':answer.get('withheld'), 'transmission':answer.get('transmission'),
              'damagedToAuthored':residual, 'inputReference':'Complete layer used for scoring only'}
    if accepted:
        assert not report(truth,specification).get('proposal')
        assert not residual[0]['different'] and max(row['pixelsOver8'] for row in residual)>75,(name,residual)
        if name == 'one-veil':
            write_report(out/'one-veil-input.svgrig.json',damaged)
            write_report(out/'contact.json',specification)
            confirm_in_panel(editor,specification)
        else:
            dispatch(editor,{'op':'exposure.apply','candidate':answer,'note':'Confirm local cloth continuation after the overlying veil remains visible'})
        repaired = editor.evaluate('studio.snapshot()')
        assert repaired['exposures'][0]['transmission']==answer['transmission']
        saved = player(browser,tmp,name+'-reopen',repaired)
        _,after = capture(saved,tmp/'reopened.zip',view,TIMES)
        score = [difference(a,b) for a,b in zip(after,exact)]
        assert max(row['pixelsOver8'] for row in score)==0,(name,score)
        result.update({'repairToAuthored':score,'fullNeutral':answer['fullRestCheck'],'addedCells':answer['proposal']['evidence'],
                       'correctlySkippedIntactInput':True})
        if name == 'alpha-only':
            # At peak the front has moved away. Both layers paint pure black on a transparent canvas.
            before,full=old[8][98,175],exact[8][98,175]
            assert list(before[:3])==list(full[:3])==[0,0,0] and full[3]-before[3]>8
            result['peakRgbaAtInterior']=[before.tolist(),full.tolist()]
        if name in ('one-veil','sleeve-control'):
            write_report(out/(name+'-repaired.svgrig.json'),repaired)
            sheet(out/(name+'-peak.png'),[(label,Image.fromarray(x[8].astype('uint8'))) for label,x in
                                        [('Damaged',old),('Applied',after),('Complete source',exact)]],view['width'])
            evidence_movie(out/(name+'-motion.mp4'),[old,after,exact],8)
        dispatch(editor,{'op':'exposure.remove','id':specification['id']})
        assert editor.evaluate('studio.snapshot().source.svg')==damaged['source']['svg']
        dispatch(editor,{'op':'undo'})
        assert editor.evaluate('studio.snapshot().exposures[0].transmission')==answer['transmission']
        saved.close()
    elif name=='translucent-front':
        assert residual[0]['different']>0
    elif name=='clip-hole':
        assert max(row['pixelsOver8'] for row in residual)>100
    elif name=='small-window':
        t=answer['transmission']
        assert 0<t['additionalCells']<t['possibleCells']/2 and t['peakDelta']>8
    elif name in ('same-paint','near-opaque','opaque'):
        assert max(row['pixelsOver8'] for row in residual)==0,(name,residual)
    for page in (truth,editor):page.close()
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--baseline',action='store_true');parser.add_argument('--baseline-revision')
    parser.add_argument('--case',choices=CASES,nargs='+')
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    if args.baseline_revision:
        historical(args.baseline_revision,out,__file__);raise SystemExit(0)
    with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
        results={}
        for name in args.case or CASES:
            results[name]=trial(browser,Path(work),out,name,args.baseline)
            print(name,results[name]['candidate'],results[name]['reason'],flush=True)
    write_report(out/'results.json',results)
    here=Path(__file__).resolve().parent
    modules=['exposure.mjs','exposure-grid.mjs','exposure-verification.mjs','exposure-transmission.mjs',
             'exposure-contour-dom.mjs','exposure-render.mjs','vector-runtime-css.mjs','export-frame.mjs']
    write_report(out/'runtime.json',{s:hashlib.sha256((here/s).read_text(encoding='utf8').encode()).hexdigest()
                                     for s in modules if (here/s).exists()})
