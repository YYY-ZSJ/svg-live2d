"""Drag source handles at magnification during a nonaffine pose; compare native, editor, and saved player."""
import json
import math
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import pixels,difference

D='M8 29 C18 6 36 4 47 21 S66 33 73 25 A12 9 20 0 1 91 35 L75 54 L20 57 Z'
RAW='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 125 85" width="250" height="170"><g transform="translate(10 6) rotate(6)"><g id="mesh" transform="scale(1 .93)"><path id="trim" fill="#47899a" d="GEOMETRY"/></g></g></svg>'
SIZE=(250,170)
def image(page,t):
    data=page.evaluate("async t=>Array.from(new Uint8Array(await(await studio.exportMedia({format:'png',time:t,width:250,height:170})).arrayBuffer()))",t)
    return pixels(bytes(data))

def fixture(tmp):
    svg=tmp/'rest.svg';svg.write_text(RAW.replace('GEOMETRY',D),encoding='utf8')
    m=import_project(svg);m['rig']['parameters']={'bend':{'min':0,'max':1}};m['pose']={'bend':0}
    m['rig']['skins']=[{'id':'warp','target':'mesh','mesh':{'vertices':[[0,0],[105,0],[105,73],[0,73],[50,36]],'triangles':[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]}}]
    m['rig']['forms']=[{'id':'bend-patch','target':'mesh','axes':[{'parameter':'bend','keys':[0,1]}],
                        'keys':[{'at':[1],'value':{'offsets':[[0,0],[0,0],[0,0],[0,0],[17,-8]]}}]}]
    m['animation']={'duration':1,'loop':True,'tracks':{'bend':[[0,0,'linear'],[.5,1,'linear'],[1,0]]}}
    src=tmp/'initial.json';src.write_text(json.dumps(m),encoding='utf8');return src

class HandlesUI(unittest.TestCase):
    def test_parallel_revision_aborts_drag_and_an_implicit_smooth_handle_is_editable(self):
        with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(temp);html=work/'editor.html';pack(fixture(work),html,'editor')
            page=open_page(browser,html,(1320,820),False);page.set_default_timeout(6000)
            page.evaluate("studio.select('trim')");page.get_by_text('SVG 对象与资源',exact=True).click()
            page.get_by_text('路径节点与分段',exact=True).click();page.get_by_label('所选路径段').select_option('2')
            h=page.locator('svg[aria-label="路径分段画布"] [data-handle="c1"]')
            def press():
                h.scroll_into_view_if_needed();b=h.bounding_box();x,y=b['x']+b['width']/2,b['y']+b['height']/2
                page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+7,y+3);return x,y
            x,y=press();page.evaluate("studio.dispatch({op:'style',id:'trim',name:'fill',value:'#752f52'})")
            page.mouse.move(x+11,y+8);page.mouse.up()
            self.assertEqual(page.evaluate("studio.inspect('trim').attrs.d"),D)
            self.assertIn('源路径已变化',page.locator('#msg').inner_text())
            x,y=press();page.mouse.move(x+14,y+6);page.mouse.up()
            self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),2)
            self.assertEqual(page.evaluate("async()=>{const {pathSegments}=await import('studio/path-data.mjs');return pathSegments(studio.inspect('trim').attrs.d)[2].type}"),'C')
            page.locator('#undo').click();self.assertEqual(page.evaluate("studio.inspect('trim').attrs.d"),D)

    def test_actual_handles_from_zoomed_source_while_mesh_bends(self):
        with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(temp);src=fixture(work);html=work/'editor.html';pack(src,html,'editor')
            page=open_page(browser,html,(1380,850),False);page.set_default_timeout(6000)
            page.evaluate("studio.select('trim')");page.get_by_text('SVG 对象与资源',exact=True).click()
            page.get_by_text('路径节点与分段',exact=True).click()
            original=page.evaluate('studio.source()');original_animated=image(page,.5)
            page.evaluate('studio.seek(.5)')
            self.assertEqual(page.evaluate('studio.observe().pose.bend'),1)
            diagram=page.locator('svg[aria-label="路径分段画布"]')
            zoom=page.get_by_label('静止路径缩放',exact=True);zoom.fill('2')
            def drag(selector,dx,dy):
                handle=diagram.locator(selector);diagram.scroll_into_view_if_needed()
                screen=handle.evaluate("""(h,[dx,dy])=>{const b=h.getBBox(),s=h.ownerSVGElement;
                  const x=b.x+b.width/2,y=b.y+b.height/2,ss=s.getScreenCTM();
                  return [[x,y],[x+dx,y+dy]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(ss);return [p.x,p.y]})}""",[dx,dy])
                rev=page.evaluate('studio.snapshot().revision')
                page.mouse.move(*screen[0]);page.mouse.down();page.mouse.move(*screen[1],steps=6)
                self.assertEqual(page.evaluate('studio.snapshot().revision'),rev)
                page.mouse.up();page.wait_for_function('n=>studio.snapshot().revision===n+1',arg=rev)
                self.assertIn('画布',page.get_by_label('源控制点坐标').inner_text())
            drag('[data-handle="c1"]',3,8)
            d=page.evaluate("studio.inspect('trim').attrs.d")
            x,y=map(float,d.split('C')[1].split(' S')[0].split()[:2])
            self.assertLess(math.hypot(x-21,y-14),.7)
            self.assertEqual(page.evaluate('studio.snapshot().workspace.point'),1)
            page.get_by_label('所选路径段').select_option('2');zoom.fill('1.5')
            drag('[data-node="2"]',-3,2)
            # The source checker for the neutral pose uses an independent native SVG,
            # including the original nested transforms and the actually selected float coordinates.
            s=page.evaluate("""async()=>{const {pathSegments}=await import('studio/path-data.mjs');return pathSegments(studio.inspect('trim').attrs.d)}""")
            ex,ey=s[2]['end'];self.assertLess(math.hypot(ex-70,ey-27),.75)
            page.get_by_label('所选路径段').select_option('3')
            page.get_by_label('椭圆水平半径').fill('15');page.get_by_label('椭圆轴角度').fill('35')
            page.get_by_role('button',name='应用椭圆参数').click()
            self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),3)
            expected=f'M8 29C{x} {y} 36 4 47 21S66 33 {ex} {ey}A15 9 35 0 1 91 35L75 54L20 57Z'
            native=work/'edited.svg';native.write_text(RAW.replace('GEOMETRY',expected),encoding='utf8')
            ref=browser.new_page(viewport={'width':250,'height':170});ref.goto(native.as_uri())
            rgb=pixels(ref.screenshot(omit_background=True));neutral=image(page,0);peak=image(page,.5)
            self.assertLessEqual(difference(rgb,neutral)['max'],2)
            self.assertGreater(difference(peak,neutral)['over8'],300);self.assertGreater(difference(peak,original_animated)['over8'],100)
            with page.expect_download() as pending:page.locator('#save').evaluate('b=>b.click()')
            saved=work/'saved.json';pending.value.save_as(saved);authored=page.evaluate('studio.source()')
            for _ in range(3):page.locator('#undo').click()
            self.assertEqual(page.evaluate('studio.source()'),original)
            for _ in range(3):page.locator('#redo').click()
            self.assertEqual(page.evaluate('studio.source()'),authored)
            pack(saved,html,'player');p=open_page(browser,html,(1200,800),False)
            self.assertEqual(difference(peak,image(p,.5))['max'],0)
            print(json.dumps({'edits':3,'neutralNativeMax':difference(rgb,neutral)['max'],'movingPoseChangedPixels':difference(peak,original_animated)['over8'],'savedPlayerMax':0}))
if __name__=='__main__':unittest.main()
