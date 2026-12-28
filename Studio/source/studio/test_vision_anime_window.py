"""Use real drag events on the rest SVG, then send the resulting range through the live analysis service."""
import argparse
import os
from pathlib import Path
import shutil
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from observe import browser_for,HERE
from verify_structure import write
from vision_anime_editor_check import live_server,read
from vision_anime_refine_study import motion_request


def drag(page,stage,start,end):
    stage.scroll_into_view_if_needed()
    def coord(point):
        return stage.evaluate('(e,p)=>{const q=new DOMPoint(...p).matrixTransform(e.getScreenCTM());return [q.x,q.y]}',point)
    a,b=coord(start),coord(end);page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=5);page.mouse.up()


def run(source,output):
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        model=read(source);ref=read(HERE/'examples/holdout/anime-parser-2/wuhon/reference.json')
        req=motion_request(ref['motion']['referencePaintId'],model,ref);p=Path(folder)/'editable.json';shutil.copyfile(source,p)
        with live_server(p,os.environ.copy()) as url:
            page=browser.new_page(viewport={'width':1500,'height':1050});page.goto(url);page.wait_for_function('!!window.studio')
            panel=page.locator('details').filter(has=page.locator('[data-anime]'));panel.locator(':scope > summary').click()
            panel.locator('[data-part]').select_option(req['id']);page.wait_for_function('id=>studio.getSelection().includes(id)',arg=req['id'])
            page.get_by_text('在原画上拖选动作范围',exact=True).click();stage=page.get_by_label('原画上的动作范围')
            drag(page,stage,req['region'][:2],req['region'][2:])
            rect=list(map(float,panel.locator('[data-region]').input_value().split()))
            scale=stage.evaluate('e=>e.getScreenCTM().a')
            assert np.max(np.abs(np.array(rect)-req['region']))*scale<=2
            panel.locator('[data-drag-mode]').select_option('direction');x,y,r,b=rect
            drag(page,stage,[(x+r)/2,y],[(x+r)/2,b])
            arrow=list(map(float,panel.locator('[data-direction]').input_value().split()));np.testing.assert_allclose(arrow,[0,1],atol=.03)
            rest_revision=page.evaluate('studio.snapshot().revision');assert rest_revision==model['revision']
            stage.screenshot(path=str(output.with_suffix('.png')))
            panel.locator('[data-refine]').click();page.wait_for_function('id=>studio.snapshot().structure.animeReview?.axisTarget===id',arg=req['id'],timeout=60000)
            result=page.evaluate('studio.snapshot().structure.animeReview.axis')
            assert result['axis'] and result['region']==rect and result['direction']==arrow
            next_id=next(k['id'] for k in model['structure']['parts'] if k['id']!=req['id'])
            panel.locator('[data-part]').select_option(next_id);page.wait_for_function('id=>studio.getSelection().includes(id)',arg=next_id)
            assert not panel.locator('[data-region]').input_value()
            panel.locator('[data-part]').select_option(req['id']);page.wait_for_function('id=>studio.getSelection().includes(id)',arg=req['id'])
            assert list(map(float,panel.locator('[data-region]').input_value().split()))==rect
            write(output,{'source':req['id'],'expected':req['region'],'dragged':rect,'direction':arrow,
                          'maxScreenPixelError':float(np.max(np.abs(np.array(rect)-req['region']))*scale),
                          'draftKeptRevision':True,'review':result,'restoredByPart':True,'humanOperationSeconds':None})
            print(rect,arrow)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('output',type=Path)
    a=ap.parse_args();run(a.project,a.output)
