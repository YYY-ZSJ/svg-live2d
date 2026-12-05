"""Check native SVG pattern-phase, soft alpha and bounds changes on controlled animated cloth swatches."""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from cloth_reference import write_report
from import_svg import import_project
from observe import browser_for
from test_cloth_exposure import player,material_at_peak,evidence_movie,confirm_in_panel
from test_creation_chain import capture,dispatch
from verify_head import sheet

TIMES=[i/8 for i in range(17)]
VIEW={'id':'swatch','view':[4,24,132,81],'width':396,'height':243}
MODES=['box-tile','box-content','viewbox-content','local','gradient']
OUTER='M14 32H120V92H14Z'
HOLE=' M51 49V64H68V49Z'
ROOF='M14 86L55 56.1818181818182L96 86V99H14Z'
DAMAGED_ROOF='M14 86L47 62L47 69L63 69L63 62L96 86V99H14Z'

def pattern(mode):
    if mode=='gradient':
        return '<linearGradient id="base" gradientUnits="objectBoundingBox" gradientTransform="rotate(-13 .4 .5)"><stop stop-color="#d18a73" stop-opacity=".22"/><stop offset=".54" stop-color="#354c85"/><stop offset="1" stop-color="#69b9b2" stop-opacity=".42"/></linearGradient><linearGradient id="cloth-paint" href="#base"/>'
    attributes={'box-tile':'patternUnits="objectBoundingBox" width=".16" height=".23" viewBox="0 0 12 16" preserveAspectRatio="none"',
                'box-content':'patternUnits="userSpaceOnUse" width="17" height="13" patternContentUnits="objectBoundingBox"',
                'viewbox-content':'patternUnits="userSpaceOnUse" width="12" height="16" viewBox="0 0 12 16" patternContentUnits="objectBoundingBox"',
                'local':'patternUnits="userSpaceOnUse" width="12" height="16" patternContentUnits="userSpaceOnUse"'}[mode]
    transform='scale(.012 .017)' if mode=='box-content' else 'scale(1)'
    textile='<rect width="12" height="16" fill="#344579" fill-opacity=".53"/><path d="M-2 8Q2 4 6 8T14 8" fill="none" stroke="#f8ce84" stroke-width="2.6"/><circle cx="5.8" cy="3.1" r="1.8" fill="#54dfc7" opacity=".7"/>'
    return f'<pattern id="base" {attributes}><g transform="{transform}">{textile}</g></pattern><pattern id="cloth-paint" href="#base" patternTransform="rotate(-11) skewX(4)"/>'

def swatch(tmp,mode,damaged,roof=False,rotated=False):
    d=(DAMAGED_ROOF if damaged else ROOF) if roof else OUTER+(HOLE if damaged else '')
    front='M43 50H71V75H43Z' if roof else 'M44 42Q59 39 76 42V71Q59 76 44 70Z'
    xml=f'''<svg xmlns="http://www.w3.org/2000/svg" id="root" viewBox="0 0 150 110">
      <defs>{pattern(mode)}</defs><rect id="paper" width="150" height="110" fill="#edf0e9"/>
      <g id="sewing" transform="translate(3 1){' rotate(4 72 62)' if rotated else ''}">
      <g id="reviewed-garment"><path id="silk" d="{d}" fill="url(#cloth-paint)" fill-opacity=".82"/></g>
      <g id="moving-detail"><path id="flap" d="{front}" fill="#78495d"/></g></g></svg>'''
    p=tmp/f'{mode}-{roof}-{damaged}.svg';p.write_text(xml,encoding='utf8')
    m=import_project(p);m['rig']['parameters']={'slide':{'min':0,'max':1,'default':0}}
    m['rig']['forms']=[{'id':s+'-move','target':s,'axes':[{'parameter':'slide','keys':[0,1]}],
                      'keys':[{'at':[1],'value':{'move':v}}]} for s,v in [('reviewed-garment',[-1,3]),('moving-detail',[34,-14])]]
    m['animation']={'duration':2,'tracks':{'slide':[[0,0],[1,1],[2,0]]}};m['pose']={'slide':0};return m

def spec(roof):
    return {'id':'textile','back':'reviewed-garment','front':'moving-detail','material':'silk','coverage':'material-contour',
      'roi':([[45,54],[65,54],[65,72],[45,72]] if roof else [[47,45],[72,45],[72,68],[47,68]]),'resolution':150,'times':TIMES,
      'evidence':'Code-authored swatch: folded tab covers named cloth. Compare original paint coordinates in motion.',
      **({'contourMode':'corner'} if roof else {})}

def report(page,rule):
    return page.evaluate("async r=>{try{return await studio.exposure(r)}catch(e){return {proposal:null,withheld:e.message}}}",rule)

def compare(browser,tmp,out,mode,baseline):
    before=swatch(tmp,mode,True);source=swatch(tmp,mode,False)
    ui=mode=='box-content' and not baseline
    broken=player(browser,tmp,mode+'-damaged',before,'editor' if ui else 'player');rule=spec(False);choice=report(broken,rule)
    if baseline:
        broken.close();return {'candidate':bool(choice.get('proposal')),'withheld':choice.get('withheld')}
    assert choice.get('proposal'),(mode,choice.get('withheld'));truth=player(browser,tmp,mode+'-original',source)
    _,old=capture(broken,tmp/'old.zip',VIEW,TIMES);_,expected=capture(truth,tmp/'source.zip',VIEW,TIMES)
    if ui:
        preview=confirm_in_panel(broken,rule);assert 'cloth-paint' in preview and '对象包围框' in preview
    else:
        dispatch(broken,{'op':'exposure.apply','candidate':choice,'note':'Retain the original referenced paint and repair the occluded geometry'})
    project=broken.evaluate('studio.snapshot()');write_report(out/(mode+'.svgrig.json'),project)
    assert project['exposures'][0]['contour']['paintBinding']==choice['proposal']['paintBinding']
    reopen=player(browser,tmp,mode+'-saved',project)
    _,new=capture(reopen,tmp/'new.zip',VIEW,TIMES);assert all(np.array_equal(a,b) for a,b in zip(new,expected))
    comp=lambda x:np.abs(x.astype(float)-expected[8].astype(float)).max(axis=2)
    matched=int(np.sum(comp(old[8])>8));assert matched>300
    case={'cut':{'cx':60,'cy':55}};isolated,_=material_at_peak(reopen,VIEW,case);goal,_=material_at_peak(truth,VIEW,case)
    assert np.array_equal(isolated,goal);partial=int(np.sum((goal[:,:,3]>8)&(goal[:,:,3]<247)));assert partial>900
    dispatch(broken,{'op':'exposure.remove','id':'textile'});_,removed=capture(broken,tmp/'removed.zip',VIEW,[1]);assert np.array_equal(removed[0],old[8])
    dispatch(broken,{'op':'undo'});_,undone=capture(broken,tmp/'undone.zip',VIEW,[1]);assert np.array_equal(undone[0],new[8])
    sheet(out/(mode+'-peak.png'),[(label,Image.fromarray(pic[8].astype('uint8'))) for label,pic in [('Damaged',old),('Applied',new),('Complete',expected)]],VIEW['width'])
    evidence_movie(out/(mode+'-motion.mp4'),[old,new,expected],8)
    for p in [broken,truth,reopen]:p.close()
    return {'beforePeakPixelsOver8':matched,'afterAll17RawRgbaEqual':True,'isolatedPeakRawRgbaEqual':True,'partialAlphaPixels':partial,
            'sourcePaint':choice['proposal']['paintBinding'],'appliedThrough':'editor' if ui else 'command','savedReopenedRemovedUndone':True,'neutral':choice['fullRestCheck']}

def changing_bounds(browser,tmp,mode,baseline):
    p=player(browser,tmp,mode+'-bbox',swatch(tmp,mode,True,True));choice=report(p,spec(True));p.close()
    valid=bool(choice.get('proposal'))
    if not baseline:assert valid==(mode in ('local','viewbox-content')),(mode,choice.get('withheld'))
    return {'accepted':valid,'withheld':choice.get('withheld')}

def rotated_guard(browser,tmp,mode):
    m=swatch(tmp,mode,True,rotated=True);raw=player(browser,tmp,mode+'-rotated',m)
    complete=player(browser,tmp,mode+'-rotated-source',swatch(tmp,mode,False,rotated=True))
    v={'id':'whole','view':m['view'],'width':150,'height':110}
    _,a=capture(raw,tmp/'a.zip',v,[0]);_,b=capture(complete,tmp/'b.zip',v,[0]);delta=np.abs(a[0]-b[0]).max(axis=2)
    choice=report(raw,spec(False));raw.close();complete.close()
    return {'candidate':bool(choice.get('proposal')),'reason':choice.get('withheld'),'local':choice.get('restCheck'),'whole':choice.get('fullRestCheck'),
            'authoredVsMissingNeutralPixelsDifferent':int((delta>0).sum()),'authoredVsMissingNeutralMax':int(delta.max())}

def historical(revision,out,script=__file__):
    root=Path(__file__).resolve().parent.parent
    with tempfile.TemporaryDirectory() as scratch:
        folder=Path(scratch);tar=folder/'studio.tar'
        subprocess.run(['git','archive','-o',str(tar),revision,'studio'],cwd=root,check=True)
        with tarfile.open(tar) as files:files.extractall(folder,filter='data')
        test=folder/'studio'/Path(script).name;shutil.copyfile(script,test)
        subprocess.run([sys.executable,str(test),str(out),'--baseline'],cwd=test.parent,check=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--baseline',action='store_true')
    parser.add_argument('--baseline-revision',help='Run the same fixture against an archived Git revision without changing the checkout')
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    if args.baseline_revision:
        historical(args.baseline_revision,out);sys.exit(0)
    with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(work);row={mode:{'stableBounds':compare(browser,tmp,out,mode,args.baseline),'rotatedSilhouette':rotated_guard(browser,tmp,mode),
                                 'changingBounds':changing_bounds(browser,tmp,mode,args.baseline)} for mode in MODES}
    write_report(out/'pattern.json',row);print(json.dumps(row,ensure_ascii=False))
    here=Path(__file__).resolve().parent
    write_report(out/'runtime.json',{p:hashlib.sha256((here/p).read_text(encoding='utf8').encode()).hexdigest()
                                 for p in ['exposure.mjs','exposure-contour.mjs','exposure-contour-dom.mjs','exposure-paint.mjs','exposure-commands.mjs']})
