"""Post-hoc local correction of the archived bare-foot failure using one explicitly reviewed paint."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from verify_structure import command,write
from vision_anime_assets import SPEC
from vision_anime_editor_check import live_server
from vision_anime_refine import optional_expert,review as review_limb
from vision_anime_structure import infer_files,proposal,visible_labels
from vision_footwear import capture_registered

CASE=HERE/'examples/holdout/footwear-context/liftarn-latinbooker'


def initialize(project,work,cache):
    model=import_project(CASE/'source.svg')
    write(project,model)
    ref=json.loads((CASE/'reference.json').read_bytes())
    rgb,codes,ids,captures=capture_registered(project,model['view'],max(ref['rasterSize']),ref['rgbSha256'])
    logits=cache/(SPEC['weightSha256'][:16]+'-'+captures[-1]+'.npz')
    if not logits.exists():
        cache.mkdir(parents=True,exist_ok=True)
        source=work/'input.png'
        Image.fromarray(rgb).save(source)
        infer_files([{'image':str(source),'output':str(logits)}])
    with np.load(logits) as a:
        assert str(a['weightSha256'])==SPEC['weightSha256'] and str(a['rgbSha256'])==captures[-1]
        fine,kind=visible_labels(a['logits'])
        timing={k:float(a[k]) for k in ('seconds','loadSeconds','verifySeconds')}
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    first=proposal(model,fp,rgb,codes,ids,fine,kind,timing)
    old,expert=optional_expert(model,rgb,codes,ids)
    assert old is not None
    previous=review_limb(model,first,old,rgb,codes,ids,expert=expert)
    command(project,[{'op':'structure.import','value':previous}])
    return {p['sourceId'] for p in ref['samples'] if p['label']=='bareFoot'},model['source']


def run_footwear(project,target,foot_ids):
    subprocess.run(['node',str(HERE/'cli.mjs'),'review-footwear',str(project),str(target)],check=True,stdout=subprocess.DEVNULL)
    s=json.loads(target.read_bytes())
    command(project,[{'op':'structure.import','value':s}])
    return {p['id']:p for p in s['parts'] if p['id'] in foot_ids}


def check_editor(project, observed, work, out):
    with live_server(project,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as browser:
        page=browser.new_page(viewport={'width':1280,'height':900},accept_downloads=True)
        page.goto(url);page.wait_for_function('!!window.studio')
        panel=page.locator('details').filter(has=page.locator('[data-anime]'))
        panel.locator(':scope > summary').click()
        panel.locator('[data-footwear]').click()
        page.wait_for_function('!!studio.snapshot().structure.footwearReview',timeout=120000)
        for id_,expected in observed.items():
            panel.locator('[data-part]').select_option(id_)
            evidence=expected['footwearReview']['skinPaintEvidence']
            result=panel.locator('[data-footwear-result]')
            assert evidence['id'] in result.inner_text() and '待局部确认' in result.inner_text()
            assert page.evaluate('id=>studio.snapshot().structure.parts.find(p=>p.id===id).footwearReview',id_)==expected['footwearReview']
        panel.locator('[data-footwear-result]').screenshot(path=str(out/'visible-evidence.png'))
        page.locator('#undo').click();page.wait_for_function('!studio.snapshot().structure.footwearReview')
        page.locator('#redo').click();page.wait_for_function('!!studio.snapshot().structure.footwearReview')
        saved=work/'unconfirmed.saved.json'
        with page.expect_download() as dl:page.locator('#save').evaluate('button=>button.click()')
        dl.value.save_as(saved);page.close()
        entry=work/'unconfirmed.editor.html';pack(saved,entry,'editor')
        reopened=open_page(browser,entry,(720,640))
        parts={p['id']:p for p in reopened.evaluate('studio.snapshot().structure.parts')};reopened.close()
        assert all(parts[id_]['footwearReview']==expected['footwearReview'] for id_,expected in observed.items())


def run(out,cache):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder)
        project=work/'karate.svgrig.json'
        foot_ids,source=initialize(project,work,cache)
        initial=work/'initial.json';initial.write_bytes(project.read_bytes())
        raw=run_footwear(project,work/'raw.json',foot_ids)
        for p in raw.values():
            r=p['footwearReview']
            assert r['decision']=='unknown' and r['reason']=='matches-inferred-upper-skin'
            assert r['skinPaintEvidence']['basis']=='inferred-visible-upper-skin' and r['skinPaintEvidence']['deltaE76']<=1
            assert not any(a['basis']=='predicted-foot-ankle' for a in p.get('anchorCandidates',[]))
        check_editor(initial,raw,work,out)
        hand='path4853'
        command(project,[{'op':'structure.confirm','id':hand,'value':{'kind':'skin'},'note':'后验局部确认，可见画面右侧手掌的浅肤色。'}])
        assisted=run_footwear(project,work/'assisted.json',foot_ids)
        for p in assisted.values():
            r=p['footwearReview']
            assert r['decision']=='unknown' and r['reason']=='matches-confirmed-skin'
            assert r['skinPaintEvidence']['id']==hand and r['skinPaintEvidence']['deltaE76']<=1
            assert all(a['basis']!='predicted-foot-ankle' for a in p.get('anchorCandidates',[]))
        command(project,[{'op':'structure.confirm','id':i,'value':{'kind':'skin'},'note':'后验逐脚对照趾部、脚背及裤脚边界。'} for i in sorted(foot_ids)])
        final=json.loads(project.read_bytes())
        assert final['source']==source
        packed=work/'reopened.html'
        pack(project,packed,'editor')
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,packed,(800,620))
            saved=page.evaluate('studio.snapshot().structure')
            assert all(p['kind']=='skin' and p['status']=='confirmed' for p in saved['parts'] if p['id'] in foot_ids|{hand})
            page.close()
        def results(items):
            return {id:{k:p['footwearReview'].get(k) for k in ('decision','reason','sideHypothesis','skinPaintEvidence')} for id,p in items.items()}
        write(out/'result.json',{'sample':'previously seen after independent first pass','sampledBareFeet':12,
              'automatic':results(raw),'oneReviewedHand':results(assisted),'hand':hand,
              'explicitlyConfirmedFeet':sorted(foot_ids),'unchangedNativeSVG':True,'reopened':True,
              'visibleCounterevidenceUndoRedoSaveReopen':True,
              'subsequentLocalDecisions':3,'humanOperationSeconds':None})
        with zipfile.ZipFile(out/'corrected-project.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
            z.write(project,project.name)
            z.writestr('CREDITS.txt','Karate girl, liftarn / original SVG credit latinbooker. CC0. https://openclipart.org/detail/324238/karate-girl\n')


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('out',type=Path)
    ap.add_argument('--cache',type=Path,required=True)
    args=ap.parse_args()
    run(args.out,args.cache)
