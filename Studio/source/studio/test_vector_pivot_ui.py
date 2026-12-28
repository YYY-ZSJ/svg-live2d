"""Place a pivot on the real art, transform, and compare Chrome pixels with native SVG transform lists."""
import json
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference,pixels,screenshot_surface,truth_page

ART='''<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 120 80">
<g id="world"><g transform="translate(28 19) rotate(18) scale(1.25 .8)"><path id="leaf" transform="skewX(-11)"
d="M3 4Q20 -8 36 9Q35 26 12 32L4 20Z" fill="#286c81" stroke="#edb469" stroke-width="1.4"/></g></g></svg>'''
def png(page):
    data=page.evaluate("async()=>Array.from(new Uint8Array(await(await studio.exportMedia({format:'png',width:240,height:160,time:0})).arrayBuffer()))")
    return pixels(bytes(data))

class PivotUI(unittest.TestCase):
    def test_click_pivot_then_apply_local_and_root_transform(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);svg=work/'original.svg';svg.write_text(ART,encoding='utf8')
            src=work/'source.json';src.write_text(json.dumps(import_project(svg)),encoding='utf8')
            html=work/'studio.html';pack(src,html,'editor')
            for space in ['root','local']:
                with self.subTest(space=space):
                    reference=browser.new_page(viewport={'width':240,'height':160});reference.goto(svg.as_uri())
                    edit=open_page(browser,html,(1320,820),False);edit.set_default_timeout(6000);edit.evaluate("studio.select('leaf')")
                    old=edit.evaluate('studio.source()');snapshot=png(edit)
                    edit.get_by_text('SVG 对象与资源',exact=True).click();edit.get_by_text('枢轴与对象变换',exact=True).click()
                    diagram=edit.locator('svg[aria-label="源对象枢轴画布"]');diagram.scroll_into_view_if_needed()
                    xy=diagram.evaluate("""el=>{el.addEventListener('click',e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(el.getScreenCTM().inverse());
                      window.pivotClick=[p.x,p.y];},{capture:true});const p=new DOMPoint(49,40).matrixTransform(el.getScreenCTM());return [p.x,p.y];}""")
                    edit.mouse.click(*xy);click=edit.evaluate('window.pivotClick')
                    self.assertEqual(difference(snapshot,png(edit))['max'],0)
                    edit.get_by_label('变换轴系',exact=True).select_option(space)
                    for name,value in [('旋转角度',23),('水平缩放',1.28),('垂直缩放',.74),('平移 X',4),('平移 Y',-2)]:
                        edit.get_by_label(name,exact=True).fill(str(value))
                    edit.get_by_role('button',name='围绕枢轴应用变换').click()
                    reference.evaluate("""([space,x,y])=>{
                      const svg=document.documentElement,leaf=document.getElementById('leaf');
                      const origin=new DOMPoint(x,y);
                      const p=space==='root'?origin:origin.matrixTransform(svg.getScreenCTM()).matrixTransform(leaf.getScreenCTM().inverse());
                      const change='translate(4 -2) translate('+p.x+' '+p.y+') rotate(23) scale(1.28 .74) translate('+(-p.x)+' '+(-p.y)+')';
                      if(space==='root')document.getElementById('world').setAttribute('transform',change);
                      else leaf.setAttribute('transform',leaf.getAttribute('transform')+' '+change);
                    }""",[space,*click])
                    native=pixels(reference.screenshot(omit_background=True));error=difference(native,png(edit))
                    self.assertLessEqual(error['max'],2,error);self.assertGreater(difference(snapshot,native)['over8'],400)
                    with edit.expect_download() as pending:edit.locator('#save').evaluate('b=>b.click()')
                    saved=work/(space+'.json');pending.value.save_as(saved);saved_xml=edit.evaluate('studio.source()');edit.close()
                    player_html=work/(space+'.html');pack(saved,player_html,'player');player=truth_page(browser,player_html,(240,160))
                    self.assertLessEqual(difference(screenshot_surface(player,0),native)['max'],2)
                    player.close();pack(saved,player_html,'editor');again=open_page(browser,player_html,(1320,820),False)
                    self.assertEqual(again.evaluate('studio.source()'),saved_xml)
                    for _ in range(2):again.locator('#undo').click()
                    self.assertEqual(again.evaluate('studio.source()'),old)
                    for _ in range(2):again.locator('#redo').click()
                    self.assertEqual(again.evaluate('studio.source()'),saved_xml)
                    print(json.dumps({'space':space,'pivotPlacementMaxPixelChange':0,'nativeMaxChannelError':error['max']}))
                    reference.close();again.close()

if __name__=='__main__':unittest.main()
