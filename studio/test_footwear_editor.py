"""Run the public footwear CLI and the live button on the same original shoe paint, then reopen and play it."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from verify_structure import command,write
from vision_anime_editor_check import live_server,playback,read,track


def run(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        src=HERE/'examples/holdout/material-axis-2/doodleguy/source.svg'
        project=folder/'input.json'
        candidate=folder/'footwear.json'
        write(project,import_project(src))
        command(project,[{'op':'structure.analyze'}])
        subprocess.run(['node',str(HERE/'cli.mjs'),'review-footwear',str(project),str(candidate)],check=True)
        expected=read(candidate)
        target='path3018'
        with live_server(project,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(viewport={'width':1440,'height':980},accept_downloads=True)
            page.goto(url)
            page.wait_for_function('!!window.studio')
            panel=page.locator('details').filter(has=page.locator('[data-anime]'))
            panel.locator(':scope > summary').click()
            panel.locator('[data-footwear]').click()
            page.wait_for_function('!!studio.snapshot().structure.footwearReview',timeout=120000)
            live=page.evaluate('studio.snapshot().structure')
            assert live['parts']==expected['parts']
            panel.locator('[data-part]').select_option(target)
            page.wait_for_function('id=>studio.getSelection().includes(id)',arg=target)
            assert '右脚' in panel.locator('[data-footwear-result]').inner_text()
            panel.locator(':scope > label > [data-axis]').select_option(label='predicted-foot-ankle')
            panel.locator(':scope > label > [data-note]').fill('开发回归：核对角色右鞋附着位置。')
            panel.locator(':scope > [data-confirm]').click()
            confirmed='id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"'
            page.wait_for_function(confirmed,arg=target)
            panel.locator(':scope > [data-bind]').click()
            bound='id=>studio.snapshot().rig.skins?.some(s=>s.target===id)'
            page.wait_for_function(bound,arg=target)
            page.locator('#undo').click()
            page.wait_for_function('id=>!('+bound+')(id)',arg=target)
            page.locator('#redo').click()
            page.wait_for_function(bound,arg=target)
            page.evaluate('ops=>studio.dispatch({op:"batch",commands:ops})',track())
            saved=folder/'doodleguy-shoe.svgrig.json'
            with page.expect_download() as download:
                page.locator('#save').click()
            download.value.save_as(saved)
            page.close()
            frames=playback(browser,saved,folder,out,'shoe')
            assert read(saved)['source']==read(project)['source']
            final=next(p for p in read(saved)['structure']['parts'] if p['id']==target)
            assert final['confirmation']['note'] and final['axis']['basis']=='predicted-foot-ankle'
            with zipfile.ZipFile(out/'editable.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
                z.write(saved,saved.name)
                z.writestr('CREDITS.txt','School Girl, doodleguy, CC0. https://openclipart.org/detail/288882/school-girl\n')
            write(out/'editor.json',{'source':target,'browser':browser.version,'cliAndServiceAgree':True,'confirmed':True,
                                     'undoRedoBinding':True,'sourceUnchanged':True,'playback':frames,'humanOperationSeconds':None})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    run(ap.parse_args().output)
