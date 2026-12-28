"""A resized review viewport must be in effect on the first sampled pose."""
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image
from playwright.sync_api import Error as BrowserError

from ai_matte import isolate_artwork
from ai_proof import capture,difference
from import_svg import import_project
from test_export_display import export_bytes
from observe import HERE,browser_for,open_page,pack,sync_playwright


class AIProof(unittest.TestCase):
    def test_margin_paint_stops_at_both_edges_and_full_view_restores(self):
        model = json.loads((HERE/'examples/ai-arm.svgrig.json').read_bytes())
        model['view'] = [-100,-100,200,200]
        # Each outer pair touches the green tile without crossing its edge.
        def tile(name, color, x, y, w, h):
            return ['rect', dict(id=name, fill=color, x=str(x), y=str(y), width=str(w), height=str(h))]
        model['source']['svg'][2:] = [
            tile('corner','white',-100,-100,4,4),
            tile('inside','#00ff00',-12.5,-12.5,25,25),
            tile('above','red',-8,-20,16,7.5), tile('below','red',-8,12.5,16,7.5),
            tile('left','blue',-20,-8,7.5,16), tile('right','blue',12.5,-8,7.5,16)]
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            src = Path(tmp)/'crop.json'
            src.write_text(json.dumps(model), encoding='utf8')
            entry = src.with_suffix('.html')
            pack(src, entry)
            page = open_page(browser, entry, (420,120), offline=True)
            isolate_artwork(page)
            for width,height,region,excluded,visible in [
                (420,120,[-80,-12.5,160,25],'R','B'),
                (120,390,[-12.5,-80,25,160],'B','R')]:
                page.set_viewport_size(dict(width=width,height=height))
                pic = capture(page, region, 0, transparent=True)
                self.assertIsNone(pic.getchannel(excluded).getbbox())
                self.assertIsNotNone(pic.getchannel(visible).getbbox())
                self.assertEqual(pic.getpixel((width//2,height//2)), (0,255,0,255))
                self.assertEqual(pic.getpixel((0,0))[3], 0)
            with self.assertRaisesRegex(BrowserError, '完整像素'):
                capture(page, [0,0,.1,160], 0, transparent=True)
            # 512 * .3 / .1 is one floating point step short of 1536.
            for width,margin in [(1536,0),(1556,10)]:
                page.set_viewport_size(dict(width=width,height=512))
                pic=capture(page,[-.15,-.05,.3,.1],0,transparent=True)
                self.assertEqual(pic.getbbox(),(margin,0,width-margin,512))
            page.set_viewport_size(dict(width=200,height=200))
            full = capture(page, None, None, transparent=True)
            explicit = capture(page, model['view'], None, transparent=True)
            self.assertTrue(full.tobytes()==explicit.tobytes())
            self.assertEqual(full.getbbox(), (0,0,120,120))
            self.assertEqual(full.getpixel((0,0)), (255,255,255,255))

    def test_root_transform_and_clip_stay_inside_the_camera(self):
        size=(240,120)
        view=[0,0,120,30]
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            src=Path(tmp)/'scope.svg'
            data=src.with_suffix('.json')
            html=src.with_suffix('.html')
            for crop,right in [('',230),('clip-path="url(#cut)"',106)]:
                src.write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 30"
                  transform="translate(0 8)" {crop}>
                  <style>svg svg .ink {{fill:red}}</style>
                  <defs><clipPath id="cut"><rect width="106" height="120"/></clipPath></defs>
                  <rect x="5" y="-50" width="110" height="150" fill="#168099"/>
                  <rect class="ink" x="10" y="10" width="20" height="10" fill="lime"/>
                  <svg x="35" y="10" width="14" height="10"><rect class="ink" width="14" height="10"/></svg>
                  <rect id="mark" x="22" y="28" width="6" height="4" fill="blue"/>
                </svg>""",encoding='utf8')
                data.write_text(json.dumps(import_project(src)),encoding='utf8')
                pack(data,html)
                page=open_page(browser,html,size,offline=True)
                isolate_artwork(page)
                full=capture(page,None,0,True)
                expected=capture(page,view,0,True)
                self.assertEqual(expected.getbbox(),(10,30,right,90))
                self.assertEqual(expected.getpixel((36,63)),(0,255,0,255))
                self.assertEqual(expected.getpixel((78,63)),(255,0,0,255))
                self.assertTrue(full.tobytes()==capture(page,None,0,True).tobytes())
                opts=dict(width=size[0],height=size[1],view=view)
                for samples in [1,2,4]:
                    shot=export_bytes(page,dict(opts,time=0,supersample=samples))
                    actual=Image.open(io.BytesIO(shot)).convert('RGBA')
                    self.assertTrue(actual.tobytes()==expected.tobytes(),(crop,samples,actual.getbbox()))
                spec=dict(schema=1,times=[0],commands=[],views=[dict(opts,id='local')],
                          audit=dict(watch=dict(ids=['mark'],minPixels=1)))
                audit=page.evaluate('spec=>studio.auditMotion(spec)',spec)
                self.assertFalse(audit['passed'])
                self.assertEqual(audit['watch']['items'][0]['pixels'],0)
                page.close()

    def test_first_mesh_capture_matches_repeat(self):
        js="import {seamFixture} from './test_modeling_seam_fixture.mjs';console.log(JSON.stringify(seamFixture()))"
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            src=Path(tmp)/'waist.json'
            src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',js],cwd=HERE,timeout=20))
            entry=Path(tmp)/'waist.html'
            pack(src,entry)
            page=open_page(browser,entry,(420,239))
            region=[25,28,100,57]
            first=capture(page,region,.8)
            again=capture(page,region,.8)
            self.assertEqual(difference(first,again),0)
            self.assertGreater(difference(first,capture(page,region,2.1)),1000)
            self.assertEqual(difference(first,capture(page,region,.8)),0)


if __name__=='__main__':
    unittest.main()
