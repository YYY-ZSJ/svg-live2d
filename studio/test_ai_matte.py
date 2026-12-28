"""A disappearing white layer is invisible on white. Preserve and compare actual alpha."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image, ImageChops

from ai_matte import on_paper, papers
from verify_cli_cost import Calls

SOURCE="""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
<rect x="0" width="100" height="200" fill="#fff" id="stay"/>
<rect x="100" width="100" height="200" fill="#fff" id="thin"/>
<rect x="200" width="200" height="200" fill="#fff" id="move"/>
</svg>"""


class ReviewBackground(unittest.TestCase):
    def test_change_measures_alpha_before_presenting_the_default_white_paper(self):
        with TemporaryDirectory() as path:
            d = Path(path)
            (d/'art.svg').write_text(SOURCE, encoding='utf8')
            cli = Calls(d, None)
            edit = dict(paint=[dict(id='move', attrs=dict(opacity='0'))], times=[0])
            request = ['ai','art.svg','do',edit,'--brief','--sheet']
            plain = cli.call(*request,'plain.png')
            gate = dict(frames=[0,0], fps=30, change=dict(minPeak=1))
            checked = cli.call(*request,'checked.png','--audit',gate)
            self.assertEqual(plain['pixels'], [0])
            self.assertEqual(checked['pixels'], [210*210])
            self.assertEqual(checked['audit']['change']['peak']['pixels'], checked['pixels'][0])
            self.assertNotIn('matte', checked)
            with Image.open(d/'plain.png') as a, Image.open(d/'checked.png') as b:
                self.assertEqual(a.size, b.size)
                self.assertIsNone(ImageChops.difference(a,b).getbbox())

    def test_alpha_and_checker(self):
        source=Image.new('RGBA',(56,28),'white')
        source.paste((255,255,255,0),(0,0,28,28))
        for key in ['checker','alpha','both','dark','white']:
            for _,paper in papers(key,source.size):
                pic=on_paper(source,paper)
                self.assertEqual(pic.getpixel((40,10)),(255,255,255))
                if key=='alpha':
                    self.assertEqual(pic.getpixel((5,10)),(0,0,0))
                if key=='checker':
                    self.assertNotEqual(pic.getpixel((5,10)),pic.getpixel((18,10)))

    def test_solid_white_translucent_white_and_empty_area(self):
        with TemporaryDirectory() as path:
            d=Path(path)
            (d/'art.svg').write_text(SOURCE,encoding='utf8')
            cli=Calls(d,None)
            change={'paint':[{'id':'thin','attrs':{'opacity':'.5'}},{'id':'move','attrs':{'opacity':'0'}}],
                    'times':[0]}
            reply=cli.call('ai','art.svg','do',change,'--matte','both','--sheet','pair.png','--out','edit.json','--brief')
            lost=reply['alpha'][0]
            self.assertEqual(lost['clear'],210*210)
            self.assertEqual(lost['partial'],105*210)
            self.assertEqual(lost['lost'],315*210)
            self.assertEqual(lost['gained'],0)
            self.assertEqual(reply['pixels'],[315*210])
            with Image.open(d/'pair.png') as im:
                self.assertEqual(im.getpixel((360,358)),(255,255,255))
                self.assertEqual(im.getpixel((360,855)),(23,35,52))
                self.assertEqual(im.getpixel((48,855)),(255,255,255))
            alpha=cli.call('ai','edit.json','see',{'times':[0]},'--sheet','alpha.png',
                           '--compare','art.svg','--matte','alpha')
            self.assertEqual(alpha['alpha'],reply['alpha'])
            with Image.open(d/'alpha.png') as im:
                self.assertEqual(im.getpixel((360,358)),(0,0,0))
                self.assertAlmostEqual(im.getpixel((170,358))[0],128,delta=1)
            cli.call('ai','art.svg','do',change,'--matte','white','--out','fail.json',fail=True)
            cli.call('ai','art.svg','see','--matte','yellow','--sheet','fail.png',fail=True)
            self.assertFalse((d/'fail.json').exists() or (d/'fail.png').exists())
            self.assertEqual((d/'art.svg').read_text(encoding='utf8'),SOURCE)
