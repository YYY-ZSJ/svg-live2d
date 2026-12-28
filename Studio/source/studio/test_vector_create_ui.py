"""Create all elements on a downloaded empty canvas through the editor, then compare with native SVG."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,truth_page,screenshot_surface

EXPECTED='''<svg xmlns="http://www.w3.org/2000/svg" width="300" height="180" viewBox="0 0 150 90">
<path d="M6 8 Q26 2 43 19 L31 32 Z" fill="#8b5e92"/>
<rect x="61" y="8" width="26" height="20" rx="3" fill="#407ba4"/>
<circle cx="111" cy="19" r="13" fill="#d37c48"/>
<text x="10" y="63" fill="#183f56" font-family="Arial" font-size="16">A &amp; B<tspan dx="4" fill="#904d65">SVG</tspan></text></svg>'''
class VectorCreateTests(unittest.TestCase):
    def test_blank_canvas_plain_shapes_text_runs_and_source_geometry_edits(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);seed=work/'seed.json'
            subprocess.run(['node',str(HERE/'cli.mjs'),'new',str(seed),'起始工程','200','120'],check=True,stdout=subprocess.DEVNULL)
            html=work/'editor.html';pack(seed,html,'editor');page=open_page(browser,html,(1320,820),False);page.set_default_timeout(7000)
            page.get_by_text('工程与画幅',exact=True).click()
            page.get_by_label('观察画幅 · x y 宽 高').fill('0 0 150 90')
            with page.expect_download() as pending:page.get_by_role('button',name='下载此尺寸的空白工程').click()
            blank=work/'empty.svgrig.json';pending.value.save_as(blank)
            page.locator('#file').set_input_files(blank);page.wait_for_function("studio.snapshot().view[2]===150")
            original=page.evaluate('studio.source()');self.assertEqual(page.evaluate('studio.snapshot().source.svg.length'),2)
            page.get_by_text('SVG 对象与资源',exact=True).click();page.get_by_text('创建与组织',exact=True).click()
            def field(name):return page.get_by_label(name,exact=True)
            def create(tag,id_,attrs,text=None,parent=''):
                field('元素类型').select_option(tag);field('新对象 ID').fill(id_)
                field('目标父 ID（留空为根）').fill(parent)
                field('初始属性（JSON）').fill(json.dumps(attrs))
                if text is not None:field('初始文字内容').fill(text)
                page.get_by_role('button',name='创建',exact=True).click()
                self.assertEqual(page.evaluate('id=>studio.inspect(id).tag',id_),tag)
            create('path','flap',{'d':'M6 8 Q26 2 43 19 L31 32 Z','fill':'#8b5e92'})
            create('rect','frame',{'x':'54','y':'8','width':'26','height':'20','rx':'3','fill':'#407ba4'})
            page.get_by_text('外观与属性',exact=True).click()
            field('SVG 属性').fill('x');field('源属性值').fill('61')
            page.get_by_role('button',name='写入属性',exact=True).click()
            create('circle','pin',{'cx':'111','cy':'19','r':'13','fill':'#d37c48'})
            create('text','caption',{'x':'10','y':'63','font-family':'Arial','font-size':'16','fill':'#183f56'},'草稿')
            field('所选文字内容').fill('A & B');page.get_by_role('button',name='写入文字内容').click()
            create('tspan','mark',{'dx':'4','fill':'#904d65'},'SV','caption')
            field('所选文字内容').fill('SVG');page.get_by_role('button',name='写入文字内容').click()
            field('对象').select_option('caption');self.assertTrue(field('所选文字内容').is_disabled())
            final=page.evaluate('studio.source()');self.assertIn('A &amp; B',final)
            with page.expect_download() as pending:page.locator('#save').evaluate('b=>b.click()')
            saved=work/'editable.json';pending.value.save_as(saved);page.close()
            pack(saved,html,'editor');again=open_page(browser,html,(1320,820),False);self.assertEqual(again.evaluate('studio.source()'),final)
            for _ in range(8):again.locator('#undo').click()
            self.assertEqual(again.evaluate('studio.source()'),original)
            for _ in range(8):again.locator('#redo').click()
            self.assertEqual(again.evaluate('studio.source()'),final)
            data=again.evaluate("async()=>Array.from(new Uint8Array(await(await studio.exportMedia({format:'png',width:300,height:180,time:0})).arrayBuffer()))")
            png=pixels(bytes(data));again.close()
            raw=work/'independent.svg';raw.write_text(EXPECTED,encoding='utf8')
            reference=browser.new_page(viewport={'width':300,'height':180});reference.goto(raw.as_uri())
            native=pixels(reference.screenshot(omit_background=True));self.assertGreater((native[:,:,3]>128).sum(),3000)
            pack(saved,html,'player');player=truth_page(browser,html,(300,180))
            errors=[difference(native,png),difference(native,screenshot_surface(player,0))]
            self.assertLessEqual(max(e['max'] for e in errors),2,errors)
            print(json.dumps({'elements':['path','rect','circle','text','tspan'],'nativeMaxPremultiplied':max(e['max'] for e in errors)}))

if __name__=='__main__':unittest.main()
