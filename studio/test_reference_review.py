"""Check source-only ground-truth review without feeding references into the editable document."""
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels


class ReferenceReview(unittest.TestCase):
    def test_import_filter_png_identity_and_export(self):
        base=HERE/'examples/holdout/material-blind-5';case=base/'lovelylovely22'
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            w=Path(tmp);src=w/'original.json';src.write_text(json.dumps(import_project(case/'original.svg')),encoding='utf8')
            html=w/'studio.html';pack(src,html,'editor');p=open_page(browser,html,(1420,880),False)
            before=p.evaluate('JSON.stringify(studio.snapshot())')
            box=p.locator('details').filter(has=p.get_by_text('原画参考点复核',exact=True)).last
            box.locator('summary').click()
            files=box.locator('input[type=file]')
            files.set_input_files([case/'reference.json',case/'original.png'])
            p.wait_for_function("document.querySelector('[data-image] svg')?.querySelectorAll('circle').length>50")
            self.assertIn('54',box.locator('output').inner_text())
            box.locator('select').select_option('skin')
            with p.expect_download() as dl:box.get_by_text('导出当前标注 SVG').click()
            out=w/'reference.svg';dl.value.save_as(out)
            q=browser.new_page(viewport={'width':640,'height':611});q.goto(out.as_uri())
            self.assertEqual(q.locator('g[data-review-layer="skin"] circle:visible').count(),12)
            self.assertEqual(q.locator('g[data-review-layer="hair"] circle:visible').count(),0)
            png=pixels(q.screenshot(omit_background=True));ref=pixels((case/'original.png').read_bytes())
            self.assertGreater(difference(png,ref)['over8'],70)
            self.assertEqual(png[50,10].tolist(),ref[50,10].tolist());q.close()
            wrong=w/'wrong.png';im=Image.open(case/'original.png').convert('RGB');im.putpixel((10,50),(0,0,0));im.save(wrong)
            files.set_input_files([case/'reference.json',wrong])
            p.wait_for_function("document.querySelector('#msg').textContent.includes('RGB 摘要不同')")
            self.assertEqual(p.evaluate('JSON.stringify(studio.snapshot())'),before)
            p.locator('#file').set_input_files(base/'peileppe/original.svg')
            p.wait_for_function("!document.querySelector('[data-image] svg')")
            p.close()


if __name__=='__main__':unittest.main()
