"""Compare fixed visible paint with an independently authored bounding-box reference on the same moving garment."""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from cloth_reference import write_report
from observe import browser_for
from test_cloth_exposure import confirm_in_panel,evidence_movie,material_at_peak,player
from test_cloth_pattern import ROOF,TIMES,VIEW,report,spec,swatch
from test_creation_chain import capture,dispatch
from test_export_media import difference as display_difference
from verify_head import sheet


def index(root):
    found={}
    def visit(n):
        if isinstance(n,list):
            if 'id' in n[1]:found[n[1]['id']]=n
            for c in n[2:]:visit(c)
    visit(root);return found


def model(tmp,mode,damaged,fixed_truth=False):
    m=swatch(tmp,'gradient' if mode=='radial-mixed' else mode,damaged,True);nodes=index(m['source']['svg']);silk=nodes['silk'][1]
    if mode=='radial-mixed':
        defs=next(n for n in m['source']['svg'][2:] if isinstance(n,list) and n[0]=='defs')
        nodes['base'][0]='radialGradient';nodes['base'][1].update({'cx':'.18','cy':'.28','r':'.71','fx':'.28','fy':'.3'})
        defs.append(['linearGradient',{'id':'intermediate','href':'#base'}])
        nodes['cloth-paint'][0]='radialGradient';nodes['cloth-paint'][1]['href']='#intermediate'
    if mode=='box-content':
        silk.pop('fill');silk['style']='fill: url(#cloth-paint) !important; stroke: none'
    if mode=='gradient':
        silk.pop('fill');silk['class']='tested-cloth'
        m['source']['svg'].append(['style',{'id':'cloth-style'},'.tested-cloth { fill: url(#cloth-paint) !important; }'])
    if not fixed_truth:return m
    # Keep objectBoundingBox in the independent reference. Convert the original visible coordinates
    # into the coordinate system of the complete authored triangle. The production path uses a local paint server.
    old_y,old_h=62,37
    new_y=56+2/11;new_h=99-new_y
    base=nodes['base'][1]
    sy=old_h/new_h;dy=(old_y-new_y)/new_h
    if mode in ('gradient','radial-mixed'):
        base['gradientTransform']=f'matrix(1 0 0 {sy} 0 {dy}) '+base['gradientTransform']
    elif mode=='box-tile':
        base.update({'y':str(dy),'height':str(.23*sy)})
    else:
        tile=nodes['base'][2][1]
        tile['transform']=f'scale(1 {sy}) '+tile['transform']
    return m


def difference(a,b):
    diff=np.abs(a.astype('int16')-b.astype('int16')).max(axis=2)
    return {'pixelsOver8':int((diff>8).sum()),'different':int((diff>0).sum()),'max':int(diff.max())}


def trial(browser,tmp,out,mode):
    broken=model(tmp,mode,True);editor=player(browser,tmp,mode+'-editor',broken,'editor')
    rule=spec(True);default=report(editor,rule);assert not default.get('proposal')
    rules={**rule,'paintFrame':'keep-visible'};candidate=report(editor,rules)
    assert candidate.get('proposal') and candidate['fullRestCheck']['changedPixels']==0,(mode,candidate.get('withheld'),candidate.get('fullRestCheck'))
    _,old=capture(editor,tmp/'old.zip',VIEW,TIMES)
    if mode=='box-content':
        write_report(out/'box-content-input.svgrig.json',broken);write_report(out/'rule.json',rules)
        preview=confirm_in_panel(editor,rules);assert '修前的材质坐标' in preview
    else:
        dispatch(editor,{'op':'exposure.apply','candidate':candidate,'note':'Keep the pattern visible before the corner was completed'})
    repaired=editor.evaluate('studio.snapshot()');write_report(out/(mode+'.svgrig.json'),repaired);saved=player(browser,tmp,mode+'-saved',repaired)
    want=player(browser,tmp,mode+'-truth',model(tmp,mode,False,True));unfixed=player(browser,tmp,mode+'-unpinned',model(tmp,mode,False))
    segmented=model(tmp,mode,False,True)
    index(segmented['source']['svg'])['silk'][1]['d']='M14 86 L47 62 L55 56.18181818181818 L63 62 L96 86 L96 99 L14 99 Z'
    aligned=player(browser,tmp,mode+'-material-only',segmented)
    _,new=capture(saved,tmp/'fixed.zip',VIEW,TIMES);_,target=capture(want,tmp/'truth.zip',VIEW,TIMES)
    _,control=capture(aligned,tmp/'paint-only.zip',VIEW,TIMES)
    _,moving=capture(unfixed,tmp/'unpinned.zip',VIEW,TIMES)
    rows=[{'time':t,'toUnsplitAuthorContour':difference(a,b),'paintOnIndependentSegmentedContour':difference(a,e),
           'toUnpinnedComplete':difference(a,c),'toDamaged':difference(a,d)} for t,a,b,c,d,e in zip(TIMES,new,target,moving,old,control)]
    isolated,_=material_at_peak(saved,VIEW,{'cut':{'cx':55,'cy':64}});original,_=material_at_peak(want,VIEW,{'cut':{'cx':55,'cy':64}})
    segmented_paint,_=material_at_peak(aligned,VIEW,{'cut':{'cx':55,'cy':64}})
    material={'unsplitReferenceRaw':difference(isolated,original),'unsplitReferencePremultiplied':display_difference(isolated,original),
              'segmentedReferenceRaw':difference(isolated,segmented_paint),'segmentedReferencePremultiplied':display_difference(isolated,segmented_paint)}
    assert rows[8]['toDamaged']['pixelsOver8']>100 and rows[8]['toUnpinnedComplete']['pixelsOver8']>100,(mode,rows[8])
    exact_saved=editor.evaluate('studio.snapshot().source.svg')
    dispatch(editor,{'op':'exposure.remove','id':'textile'});assert editor.evaluate('studio.snapshot().source.svg')==broken['source']['svg']
    dispatch(editor,{'op':'undo'});assert editor.evaluate('studio.snapshot().source.svg')==exact_saved
    dispatch(editor,{'op':'redo'});assert editor.evaluate('studio.snapshot().source.svg')==broken['source']['svg']
    index(repaired['source']['svg'])['silk'][1]['d']=ROOF
    joined=player(browser,tmp,mode+'-joined-boundary',repaired)
    whole={'id':'whole','view':[0,0,150,110],'width':150,'height':110}
    _,raw_neutral=capture(editor,tmp/'prior.zip',whole,[0]);_,joined_neutral=capture(joined,tmp/'joined.zip',whole,[0])
    shape_tradeoff=difference(raw_neutral[0],joined_neutral[0])
    sheet(out/(mode+'-peak.png'),[(label,Image.fromarray(frames[8].astype('uint8'))) for label,frames in
         [('Missing',old),('Bbox follows shape',moving),('Fixed visible UV',new),('Independent reference',target)]],VIEW['width'])
    evidence_movie(out/(mode+'-motion.mp4'),[old,moving,new,target],8)
    for p in [editor,saved,want,unfixed,aligned,joined]:p.close()
    entry=repaired['exposures'][0]['contour']['fixedPaint']
    return {'defaultWithheld':default.get('withheld'),'oldSourceBox':entry['sourceBox'],'generatedResource':entry['node'],
            'appliedThrough':'editor' if mode=='box-content' else 'command','fullRest':candidate['fullRestCheck'],'sourceStyle':entry['attribute'],
            'sourceRestoredAfterRemovalUndoRedo':True,'isolatedPeakReference':material,'defaultChangesIfJoinedToAuthorBoundary':shape_tradeoff,
            'passesZeroPixelsOver8AgainstFullUnsplitArtwork':all(f['toUnsplitAuthorContour']['pixelsOver8']==0 for f in rows),'frames':rows}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        result={k:trial(browser,Path(d),out,k) for k in ('box-tile','box-content','gradient','radial-mixed')}
    write_report(out/'results.json',result)
    for mode,r in result.items():
        print(mode,max(f['toUnsplitAuthorContour']['pixelsOver8'] for f in r['frames']),
              max(f['paintOnIndependentSegmentedContour']['max'] for f in r['frames']),r['isolatedPeakReference'],r['defaultChangesIfJoinedToAuthorBoundary'])
    assert all(max(f['paintOnIndependentSegmentedContour']['pixelsOver8'] for f in r['frames'])==0 and
               r['isolatedPeakReference']['segmentedReferenceRaw']['pixelsOver8']==0 for r in result.values())
