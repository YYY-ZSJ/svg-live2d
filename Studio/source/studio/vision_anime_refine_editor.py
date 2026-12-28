"""Verify that local axis/material proposals can be inspected, accepted, undone and reopened in the production UI."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for
from verify_structure import write
from vision_anime_editor_check import live_server,playback,read,track
from vision_anime_refine_study import motion_request


def run(project,out):
    ref=read(HERE/'examples/holdout/anime-parser-2/wuhon/reference.json');m=read(project)
    req=motion_request(ref['motion']['referencePaintId'],m,ref);target=req['id']
    out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()):raise ValueError('验收应输出到空目录')
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);draft=t/'source.json';shutil.copyfile(project,draft);report=t/'cli.json'
        subprocess.run(['node',str(HERE/'cli.mjs'),'review-anime',str(draft),str(report),'--part='+target,'--region',*map(str,req['region'])],check=True)
        predicted=read(report);original=m['structure'];axis=predicted['animeReview']['axis']['axis']
        if axis is None:raise ValueError('回归动画的登记部件未得到可用局部轴')
        with live_server(draft,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(viewport={'width':1440,'height':980},accept_downloads=True);page.goto(url);page.wait_for_function('!!window.studio')
            panel=page.locator('details').filter(has=page.locator('[data-anime]'));panel.locator(':scope > summary').click()
            panel.locator('[data-part]').select_option(target);page.wait_for_function('id=>studio.getSelection().includes(id)',arg=target)
            panel.locator('[data-region]').fill(' '.join(map(str,req['region'])));panel.locator('[data-refine]').click()
            page.wait_for_function('id=>studio.snapshot().structure.animeReview?.axisTarget===id',arg=target,timeout=90000)
            live=page.evaluate('studio.snapshot().structure')
            assert live['animeReview']==predicted['animeReview'] and live['parts']==predicted['parts']
            candidate=next(p for p in live['parts'] if p['id']==target)
            assert 'axis' not in candidate and '局部轴' in panel.locator('[data-axis-review]').inner_text()
            changed=next((p for p in live['parts'] if p.get('materialReview')),None)
            if changed:
                panel.locator('[data-part]').select_option(changed['id'])
                page.wait_for_function('id=>studio.getSelection().includes(id)',arg=changed['id'])
                panel.locator('[data-material]').wait_for();assert changed['materialReview']['reason'] in panel.locator('[data-material]').inner_text()
                panel.locator('[data-part]').select_option(target)
                page.wait_for_function('id=>studio.getSelection().includes(id)',arg=target)
            panel.locator(':scope > label > [data-axis]').select_option(label=axis['basis'])
            panel.locator(':scope > label > [data-note]').fill('核对当前动作窗口，对照原画采用截面轴')
            panel.locator(':scope > [data-confirm]').click()
            has_axis='id=>studio.snapshot().structure.parts.find(p=>p.id===id).axis?.basis==="visible-motion-window-terminal-sections"'
            page.wait_for_function(has_axis,arg=target);page.locator('#undo').click()
            page.wait_for_function('id=>!('+has_axis+')(id)',arg=target);page.locator('#redo').click();page.wait_for_function(has_axis,arg=target)
            panel.locator(':scope > [data-bind]').click()
            page.wait_for_function('id=>(studio.snapshot().rig.skins??[]).some(s=>s.target===id)',arg=target)
            page.evaluate('cmd=>studio.dispatch(cmd)',{'op':'batch','commands':track()})
            with page.expect_download() as dl:page.locator('#save').click()
            saved=t/'wuhon-reviewed.svgrig.json';dl.value.save_as(saved);page.close()
            frames=playback(browser,saved,t,out,'confirmed');browser_version=browser.version
        assert read(saved)['source']==m['source']
        with zipfile.ZipFile(out/'reviewed-project.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
            z.write(saved,saved.name);z.writestr('CREDITS.txt','570711 by wuhon, CC0: https://openclipart.org/detail/218284/570711\n')
        write(out/'results.json',{'target':target,'axis':axis,'originalFaceOrLimbCandidates':len(original['parts']),
              'suggestedMaterials':live['animeReview']['suggested'],'originalVsProposalVisible':changed is not None,
              'browser':browser_version,'CLIAndUIEqual':True,'requiresAuthorAcceptance':True,'undoRedoAxis':True,
              'preservedSource':True,'replay':frames,'humanSeconds':None})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('output',type=Path)
    a=ap.parse_args();run(a.project,a.output)
