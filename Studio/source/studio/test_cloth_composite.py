"""Separate opacity applied after an SVG group is painted from the occlusion inside that group."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
from xml.dom import minidom

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from cloth_reference import fixture,rule,write_report,FROZEN,source,elements
from observe import browser_for
from test_cloth_exposure import player,material_at_peak,evidence_movie,confirm_in_panel
from test_cloth_paint_frame import index,difference
from test_cloth_pattern import TIMES,VIEW,report,spec,swatch,historical
from test_creation_chain import capture,dispatch
from verify_head import sheet

CASES={
    'back-only':(.72,1,1), 'shared':(1,.58,1), 'nested':(.72,.58,1),
    'root':(1,1,1),'anonymous':(.72,1,1),'mesh':(.72,.58,1),'fade':(.72,.58,1),
    'sheer-front':(.72,.58,.53),'blended-front':(.72,.58,1),'unpainted':(0,1,1),'filtered':(.72,.58,1),
}
PASS={'back-only','shared','nested','root','anonymous','mesh','fade','sleeve-control'}
def scene(tmp,name,damaged):
    if name=='neko-highlight':
        case={**FROZEN['cases']['scarf'],'material':'path3926','foreground':['g3938'],'frontMove':[8,-3],'backMove':[.6,.3],
              'cut':{'cx':413.75,'cy':309.75,'radius':1.25},'roi':[[410,306],[418,306],[418,314],[410,314]],
              'basis':'stilg4r 原作的半透明白色发纹覆在深色发纹上。两组保留作者各自的透明度。'}
        path=elements(minidom.parse(str(source(case))))['path3926'].getAttribute('d')
        missing=tmp/'neko-notch.json';write_report(missing,{name:path+' M412.5 309.75a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0Z'})
        m=fixture(tmp,name,damaged,case=case,damaged_paths=missing)
        return m,rule(name,'material-contour',case),{'id':'hair','view':[226,70,16,16],'width':240,'height':240},case
    if name=='sleeve-control':
        m=fixture(tmp,'sleeve',damaged)
        index(m['source']['svg'])['reviewed-garment'][1]['opacity']='.64'
        c=FROZEN['cases']['sleeve'];v={'id':'sleeve','view':c['view'],'width':c['pixels'],'height':c['pixels']}
        return m,rule('sleeve','material-contour'),v,c
    m=swatch(tmp,'box-content',damaged);nodes=index(m['source']['svg']);back,outer,front=CASES[name]
    nodes['reviewed-garment'][1]['style']=f'opacity: {back} !important'
    nodes['sewing'][1]['opacity']=str(outer);nodes['moving-detail'][1]['opacity']=str(front)
    if name=='filtered':nodes['sewing'][1]['style']='filter:blur(.5px)'
    if name=='blended-front':nodes['flap'][1]['style']='mix-blend-mode:multiply'
    if name=='root':m['source']['svg'][1]['opacity']='.69'
    if name=='anonymous':
        sewing=nodes['sewing'];sewing[2:]=[['g',{'opacity':'.58'},*sewing[2:]]]
    if name=='fade':
        m['rig']['forms'].append({'id':'garment-fade','target':'sewing','axes':[{'parameter':'slide','keys':[0,1]}],
                                  'keys':[{'at':[1],'value':{'opacity':.43}}]})
    if name=='mesh':
        verts=[[x,y] for y in (21,57,102) for x in (7,62,130)]
        cells=[[0,1,4],[0,4,3],[1,2,5],[1,5,4],[3,4,7],[3,7,6],[4,5,8],[4,8,7]]
        m['rig']['skins']=[{'id':'garment-surface','target':'reviewed-garment','mesh':{'vertices':verts,'triangles':cells}}]
        m['rig']['forms'][0]['keys'][0]['value']['offsets']=[[6,4] if i==4 else [0,0] for i in range(len(verts))]
    return m,spec(False),VIEW,{'cut':{'cx':60,'cy':55}}

def contact_alpha(page,c):
    return page.evaluate("""async ([x,y])=>{
      const {openExportFrame}=await import('studio/export-frame.mjs'),{sampleAlpha}=await import('studio/exposure-render.mjs');
      const {groupCoverage}=await import('studio/exposure-composition.mjs'),frame=await openExportFrame(studio.snapshot(),{});
      try{frame.render(0);const svg=frame.svg,back=svg.getElementById('reviewed-garment'),front=svg.getElementById('moving-detail');
        const material=back.querySelector('path'),grid={x:x-.5,y:y-.5,step:1,w:1,h:1};
        const raw=async (node,ctx)=>(await sampleAlpha(svg,back,grid,[node],[],false,null,[],ctx))[0];
        let scope;try{scope=groupCoverage(svg,material,front);}catch{return {frontDrawn:await raw(front),backDrawn:await raw(back)};}
        return {frontDrawn:await raw(front),backDrawn:await raw(back),frontInsideGroup:await raw(front,scope)};
      }finally{frame.close()}
    }""",[c['cut']['cx'],c['cut']['cy']])

def trial(browser,tmp,out,name,baseline):
    missing,specification,view,c=scene(tmp,name,True);complete,_,_,_=scene(tmp,name,False)
    broken=player(browser,tmp,name+'-missing',missing,'editor' if name=='nested' and not baseline else 'player')
    choice=report(broken,specification);active=bool(choice.get('proposal'))
    if baseline:
        broken.close();return {'candidate':active,'reason':choice.get('withheld')}
    assert active==(name in PASS),(name,choice.get('withheld'))
    truth=player(browser,tmp,name+'-complete',complete)
    _,original=capture(broken,tmp/'missing.zip',view,TIMES);_,reference=capture(truth,tmp/'authored.zip',view,TIMES)
    rest=difference(original[0],reference[0]);bad=max(difference(a,b)['pixelsOver8'] for a,b in zip(original,reference))
    result={'confirmedBy':'known source and controlled grouping','candidate':active,'reason':choice.get('withheld'),
            'authoredVsDamagedInDefaultPose':rest,'damagedPixelsOver8Peak':bad,'compositing':choice.get('compositing'),'sourceAlphaAtContact':contact_alpha(truth,c)}
    if active:
        assert not report(truth,specification).get('proposal')
        assert rest['different']==0 and bad>100,(name,rest,bad)
        if name=='nested':
            write_report(out/'nested-input.svgrig.json',missing);write_report(out/'contact.json',specification)
            confirm_in_panel(broken,specification)
        else:dispatch(broken,{'op':'exposure.apply','candidate':choice,'note':'Keep the native group transparency when repairing the covered material'})
        repaired=broken.evaluate('studio.snapshot()');write_report(out/(name+'.svgrig.json'),repaired)
        saved=player(browser,tmp,name+'-saved',repaired);_,frames=capture(saved,tmp/'save.zip',view,TIMES)
        peak=max(difference(a,b)['pixelsOver8'] for a,b in zip(frames,reference))
        raw,_=material_at_peak(saved,view,c);full,_=material_at_peak(truth,view,c)
        partial=int(np.sum((full[:,:,3]>8)&(full[:,:,3]<247)));assert partial>500
        result.update({'afterPeakPixelsOver8':peak,'frames':[difference(a,b) for a,b in zip(frames,reference)],
                       'isolatedLayerPeak':difference(raw,full),'authoredPartialAlphaPixels':partial,'intactHasNoCandidate':True,
                       'globalDefault':choice['fullRestCheck'],'all17Identical':all(np.array_equal(a,b) for a,b in zip(frames,reference))})
        if name=='fade':
            result['sampledSharedOpacity']=[next(g['opacity'] for g in s['groupOpacity'] if g['id']=='sewing') for s in choice['samples']]
            assert len(set(result['sampledSharedOpacity']))==9
        if name=='mesh':
            result['peakMaterialTriangles']=max(s.get('materialTriangles',0) for s in choice['samples']);assert result['peakMaterialTriangles']>1
        if name in ('nested','mesh','sleeve-control'):
            sheet(out/(name+'-peak.png'),[(label,Image.fromarray(ims[8].astype('uint8'))) for label,ims in
                                        [('Missing',original),('Repair',frames),('Complete',reference)]],view['width'])
            evidence_movie(out/(name+'-motion.mp4'),[original,frames,reference],8)
        dispatch(broken,{'op':'exposure.remove','id':specification['id']});assert broken.evaluate('studio.snapshot().source.svg')==missing['source']['svg']
        dispatch(broken,{'op':'undo'});assert broken.evaluate('studio.snapshot().source.svg')==repaired['source']['svg']
        saved.close()
    elif name in ('sheer-front','neko-highlight'):
        assert rest['different']>100 and 4<result['sourceAlphaAtContact']['frontInsideGroup']<251,(name,result)
        if name=='neko-highlight':
            result['confirmedBy']='Pre-existing author opacity: g3934 0.62745 and g3938 0.38824. Controlled cut and motion.'
            sheet(out/(name+'-rest.png'),[(label,Image.fromarray(ims[0].astype('uint8'))) for label,ims in [('Damaged',original),('Authored',reference)]],view['width'])
    elif name=='unpainted':assert bad==0
    for p in [truth,broken]:p.close()
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--baseline',action='store_true')
    parser.add_argument('--baseline-revision')
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    if args.baseline_revision:
        historical(args.baseline_revision,out,__file__);raise SystemExit(0)
    with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
        result={k:trial(browser,Path(work),out,k,args.baseline) for k in [*CASES,'sleeve-control','neko-highlight']}
    here=Path(__file__).resolve().parent
    runtime=['exposure.mjs','exposure-render.mjs','exposure-contour-dom.mjs','exposure-composition.mjs']
    write_report(out/'results.json',result);write_report(out/'runtime.json',{s:hashlib.sha256((here/s).read_text(encoding='utf8').encode()).hexdigest()
                   for s in runtime if (here/s).exists()})
    for k,r in result.items():print(k,r['candidate'],r['reason'],r.get('afterPeakPixelsOver8'))
    if not args.baseline:
        assert all(result[k]['all17Identical'] for k in PASS-{'sleeve-control'})
        assert all(result[k]['afterPeakPixelsOver8']==0 and result[k]['isolatedLayerPeak']['different']==0 for k in PASS)
