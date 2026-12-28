"""Replay known paint/axis corrections. This is neither blind inference nor a human trial."""
import argparse
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from review_study import COHORT,prepare,read,write,sha
from score_review_motion import quality
from test_structure_pin import display_point,drag,panel_on
from test_review_study import download

FIRST=COHORT/'first-pass'
CASES=('automatic','paint','axis','drag')
NOTE='自动化回放预登记坐标与材质，不计真人作业'


def controlled(page,folder,prior,motion,root,tip):
    # Hold the original yaw track fixed. In each diagnostic change just one input.
    for branch in ('paint','axis'):
        target=motion['referencePaintId'] if branch=='paint' else prior
        options=dict(target=target,replace=prior,kind=motion['kind'],root=root,tip=tip,
                     parameter='registered-sway',note=NOTE,reviewer='agent')
        page.evaluate("""async ([opts,branch])=>{
          if(branch==='paint'){
            const {boundsAxis}=await import('studio/structure-commands.mjs');
            Object.assign(opts,boundsAxis(studio.reviewStructure(opts.target).bounds));
          }
          return studio.dispatch(studio.pinPlan(opts));
        }""",[options,branch])
        download(page,page.locator('#save'),folder/(branch+'.json'))
        page.locator('#undo').click()


def repin(browser,folder,ref):
    src=folder/'automatic.json';m=read(src);motion=ref['motion']
    x,y,w,h=m['view'];rw,rh=ref['rasterSize']
    def point(key):
        u,v=motion[key];return [x+w*u/rw,y+h*v/rh]
    root,tip=point('root'),point('tip')
    prior=m['rig']['skins'][0]['target']
    html=folder/'editor.html';pack(src,html,'editor')
    page=open_page(browser,html,(1536,1040),False);page.set_default_timeout(12000)
    controlled(page,folder,prior,motion,root,tip)
    # Use a freshly opened automatic document for the actual interactive repair.
    page.close();page=open_page(browser,html,(1536,1040),False)
    page.evaluate("note=>document.querySelector('[data-pin]').parentNode.querySelector('[data-note]').value=note",NOTE)
    box,svg=panel_on(page)
    box.locator('[data-old]').select_option(prior)
    page.mouse.click(*display_point(svg,point('paintSeed')))
    name=box.locator('[data-name]').inner_text()
    if name!='原稿 · '+motion['referencePaintId']:raise AssertionError((folder.name,name,motion['referencePaintId']))
    box.locator('[data-kind]').select_option(motion['kind'])
    box.locator('[data-focus]').click()
    drag(page,svg,root,tip)
    button=box.locator('[data-apply]')
    assert button.is_enabled(),box.locator('[data-info]').inner_text()
    box.locator('[data-range]').press('Home')
    assert page.evaluate('studio.snapshot().revision')==m['revision']
    button.click()
    final=folder/'drag.json'
    download(page,page.locator('#save'),final)
    page.locator('#undo').click()
    for key in ('animation','rig','structure'):
        assert page.evaluate('k=>studio.snapshot()[k]',key)==m[key],key
    page.locator('#redo').click()
    out=read(final)
    assert page.evaluate('studio.snapshot().rig')==out['rig']
    assert out['animation']==m['animation'] and out['source']==m['source']
    assert out['history']['cursor']==m['history']['cursor']+1
    assert [s['target'] for s in out['rig']['skins']]==[motion['referencePaintId']]
    record=next(p for p in out['structure']['parts'] if p['id']==motion['referencePaintId'])
    assert record['confirmation']['note']==NOTE
    page.close()
    return dict(automatic=prior,paint=record['id'],paintSeed=motion['paintSeed'],requestedRoot=root,
                requestedTip=tip,axis=record['axis'],edits=1,undo=True,redo=True)


def replay(output):
    source=FIRST/'editable-projects.zip'
    assert sha(source)==read(FIRST/'media.json')['projectArchiveSha256']
    kit=output/'kit';prepare(kit,['P01','P02','P03'])
    with sync_playwright() as api,browser_for(api) as browser,zipfile.ZipFile(source) as z:
        for name in read(kit/'schedule.json')['cases']:
            folder=output/name;folder.mkdir()
            (folder/'automatic.json').write_bytes(z.read(name+'/C.svgrig.json'))
            result=repin(browser,folder,read(COHORT/name/'reference.json'))
            print(name,result['automatic'],result['paint'],flush=True)
            write(folder/'edit.json',result)


def score(output):
    kit=output/'kit';jobs=read(kit/'schedule.json')
    report=dict(browserInputs='registered paint seed, root and tip; automated playback only',
                originalSha256=sha(FIRST/'editable-projects.zip'),humanCorrectionSeconds=None,cases={})
    for name in jobs['cases']:
        folder=output/name
        trial=next(j['trialId'] for j in jobs['trials'] if j['caseId']==name and j['condition']=='assisted')
        case=report['cases'][name]=dict(input=read(folder/'edit.json'),branches={})
        for branch in CASES:
            result=quality(kit,trial,folder/(branch+'.json'))
            case['branches'][branch]=result
            write(output/'results.json',report)
            print(name,branch,round(result['maxRoiErrorFraction']*100,4),result['localVisibleMotionPassed'],flush=True)
    assert all(c['branches']['drag']['localVisibleMotionPassed'] for c in report['cases'].values())


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--phase',choices=['replay','score','both'],default='both')
    args=parser.parse_args()
    if args.phase!='score':replay(args.output)
    if args.phase!='replay':score(args.output)
