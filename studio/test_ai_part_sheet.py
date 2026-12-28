"""同页的原画、拆件和回执按当前修订和查询顺序对应。"""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from ai_part_sheet import PREPARE, capture, detail, fit, layout
from import_svg import import_project
from verify_cli_cost import Calls, compact, HERE
from vision_capture import source_page

ART = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 0 240 144" xmlns:xlink="http://www.w3.org/1999/xlink">
<defs>
  <clipPath id="crop"><rect x="30" y="20" width="50" height="30"/></clipPath>
  <linearGradient id="sun"><stop stop-color="#f05013"/><stop offset="1" stop-color="#ffbc3e"/></linearGradient>
</defs>
<rect id="paper" fill="#faf8f4" width="155" height="144" x="-30"/>
<g id="veil" fill="url(#sun)" transform="translate(12 2)" opacity=".6" clip-path="url(#crop)">
  <rect id="gold" width="50%" height="48" x="0" y="10"/>
  <circle id="blue" fill="#4488ff" cx="68" cy="42" r="10"/>
</g>
<circle id="bead" cx="0" cy="66" r="12" fill="#354790"/>
<use id="twin" xlink:href="#bead" x="142" y="34"/>
<g id="hidden" display="none"><rect id="back" fill="#f00" width="90" height="130"/></g>
<g id="friends" transform="translate(23 79)"><path d="M-2 4L10 4 15 25Z" fill="red"/><circle fill="green" r="9" cx="40" cy="18"/></g>
</svg>'''


class PartSheet(unittest.TestCase):
    def test_source_regions(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            svg, project = root/'original.svg',root/'original.json'
            svg.write_text(ART,encoding='utf8')
            model = import_project(svg)
            project.write_text(compact(model),encoding='utf8')
            with source_page(project,model['view'],1200,offline=True,white_background=False) as (page,_,_):
                page.evaluate(PREPARE)
                client = page.context.new_cdp_session(page)
                client.send('Emulation.setDefaultBackgroundColorOverride', {'color':dict(r=0,g=0,b=0,a=0)})
                initial = page.evaluate('document.documentElement.outerHTML')
                original = capture(client)

                def show(id_):
                    page.evaluate('only',dict(id=id_))
                    return capture(client)

                gold = show('gold')
                self.assertEqual(gold.getchannel('A').getbbox(),(360,110,610,260))
                self.assertEqual(gold.getpixel((410,180))[3],153)
                self.assertGreater(gold.getpixel((580,180))[1],gold.getpixel((410,180))[1])
                self.assertEqual(show('blue').getchannel('A').getbbox(), (500,170,600,260))
                self.assertEqual(show('veil').getpixel((550,204)),(67,135,255,153))
                self.assertIsNone(show('back').getchannel('A').getbbox())
                bead = show('bead')
                twin,box = detail(client,232)
                self.assertEqual(box,(90,270,210,390))
                self.assertGreater(twin.width,bead.crop(box).width)
                self.assertLess(sum(twin.getchannel('A').histogram()[1:-1]),6*twin.width)
                copy = show('twin')
                self.assertEqual(copy.getchannel('A').getbbox(),(800,440,920,560))
                # Compare the same occurrence before and after isolation. The
                # original circle and its reuse can antialias differently.
                rect=(800,440,920,560)
                self.assertEqual(original.crop(rect).tobytes(),copy.crop(rect).tobytes())
                self.assertEqual(bead.getpixel((150,330)),copy.getpixel((860,500)))
                self.assertEqual(page.evaluate('document.documentElement.outerHTML'),initial)

    def test_sheet_or_empty_page(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'art.svg').write_text(ART,encoding='utf8')
            calls = Calls(root,None)
            query=dict(ids=['blue','veil','absent','twin','hidden'],detail='table')
            result=calls.call('ai','art.svg','find',query,'--sheet','parts.png')
            self.assertEqual(result.pop('sheet'),'parts.png')
            self.assertEqual(result,calls.call('ai','art.svg','find',query))
            self.assertEqual(result['missing'],['absent'])
            with Image.open(root/'parts.png') as pic:
                self.assertEqual(pic.format,'PNG')
                pic.verify()
            before=(root/'parts.png').read_bytes()
            calls.call('ai','art.svg','find',query,'--sheet','parts.png',fail=True)
            self.assertEqual(before,(root/'parts.png').read_bytes())
            empty=calls.call('ai','art.svg','find',dict(ids=['absent']),'--sheet','empty.png','--brief')
            self.assertEqual(empty['ids'],[])
            self.assertIsNone(empty['sheet'])
            self.assertFalse((root/'empty.png').exists())
            for opts in [('--brief',),('--sheet','no.svg'),('--sheet','no.png','--brief','--brief')]:
                calls.call('ai','art.svg','find',query,*opts,fail=True)
            calls.call('ai','art.svg','find',dict(kind='bones'),'--sheet','no.png',fail=True)
            self.assertFalse((root/'no.png').exists())
            self.assertEqual((root/'art.svg').read_text(encoding='utf8'),ART)

    def test_unnamed_identify(self):
        with TemporaryDirectory() as tmp:
            calls=Calls(Path(tmp),None)
            source=str(HERE/'examples/ai-arm.svgrig.json')
            parts=dict(parts='armature',unnamed=True,limit=1,cursor=1)
            result=calls.call('ai',source,'find',parts,'--brief','--sheet','原画.png')
            self.assertEqual(result['rows'],[[[1],'circle']])
            at,tag=result['rows'][0]
            op=dict(revision=result['revision'],identify=[dict(parent=result['parts'],at=at,tag=tag,id='pivotRing')])
            calls.call('ai',source,'do',op,'--out','renamed.json','--brief')
            found=calls.call('ai','renamed.json','find',dict(ids=['pivotRing']))
            self.assertEqual(found['items'][0]['tag'],tag)
            self.assertEqual(found['revision'],result['revision']+1)

    def test_layout(self):
        for count in range(1,49):
            cols,rows,span,_=layout(count)
            self.assertGreaterEqual(min(cols,rows),span)
            self.assertGreaterEqual(cols*rows-span*span,count)
        self.assertEqual(fit(Image.new('RGBA',(1200,1)),176,140).size,(176,1))


if __name__=='__main__':
    unittest.main()
