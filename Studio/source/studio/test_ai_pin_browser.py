"""从双姿态原画配对、试算、撤销、重开，用独立 SVG 做连续时刻参照。"""
import io
import json
import math
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image, ImageChops
from observe import HERE, browser_for, open_page, screenshot, sync_playwright
from ai_proof import difference


def command(folder, *args, fail=False):
    p = subprocess.run(['node', str(HERE/'cli.mjs'), 'ai', *args], cwd=folder, capture_output=True)
    if fail:
        assert p.returncode and not p.stdout
        return json.loads(p.stderr)
    assert p.returncode == 0 and not p.stderr, p.stderr.decode('utf-8')
    return json.loads(p.stdout)


class TwoDrawings(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        d = cls.folder = Path(cls.tmp.name)
        art = d/'drawings'
        art.mkdir()
        for name, state in [('rest', 'false'), ('open', 'true')]:
            js = "import {owlSource} from './example-owl.mjs';process.stdout.write(owlSource("+state+"))"
            data = subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=HERE)
            (art/(name+'.svg')).write_bytes(data)
        (art/'pin.json').write_text('{"pin":{"posed":"open.svg","kind":"accessory","at":1}}', encoding='utf-8')
        cls.source = 'drawings/rest.svg'
        cls.original = (d/cls.source).read_bytes()
        cls.answer = command(d, cls.source, 'do', 'drawings/pin.json', '--out', 'owl.json', '--player', 'player.html')

    def test_read_only_and_comparison(self):
        d = self.folder
        self.assertEqual(self.answer['pin']['count'], 5)
        still = command(d, self.source, 'see', '--sheet', 'still.png')
        self.assertEqual(still['times'], [None])
        self.assertNotIn('changedPixels', still)
        crop = '{"times":[0,1],"focus":["flightL","flightR"],"padding":50}'
        result = command(d, 'owl.json', 'see', crop, '--compare', 'drawings/open.svg',
                         '--sheet', 'pair.png', '--report', 'pair.json')
        self.assertGreater(result['changedPixels'][0], 100)
        self.assertEqual(result['changedPixels'][1], 0)
        self.assertEqual(result['peakAt'], 0)
        self.assertEqual(json.loads((d/'pair.json').read_bytes())['region'], result['region'])
        self.assertEqual((d/self.source).read_bytes(), self.original)
        self.assertFalse((d/(self.source+'.bak')).exists())

    def test_see_rejects_destructive_options(self):
        d = self.folder
        for opt in [('--apply',), ('--out', 'raw.json'), ('--sheet', 'owl.json'), ('--commands', 'ops.json')]:
            command(d, 'owl.json', 'see', '--sheet', 'bad.png', *opt, fail=True)
        command(d, self.source, 'see', '{"times":[100]}', '--sheet', 'bad.png', fail=True)
        self.assertFalse((d/'bad.png').exists())
        self.assertFalse((d/'raw.json').exists())

    def test_all_five_motions_against_authored_transforms(self):
        d = self.folder
        with sync_playwright() as api:
            browser = browser_for(api)
            try:
                page = open_page(browser, d/'player.html', [640, 480])
                ref = browser.new_page(viewport={'width': 640, 'height': 480})
                ref.goto((d/'drawings/open.svg').as_uri())
                for p in [page, ref]:
                    p.context.set_offline(True)
                ref.evaluate("""() => {
                    const poses = [...document.querySelectorAll('[transform]')].map(node=>{
                        const match = /^rotate\\(([-.0-9]+) ([-.0-9]+) ([-.0-9]+)\\)$/.exec(node.getAttribute('transform'));
                        return match && [node,...match.slice(1).map(Number)];
                    }).filter(Boolean);
                    if(poses.length!==5)throw Error('independent pose count');
                    window.pose = k=>poses.forEach(([n,a,x,y])=>n.setAttribute('transform','rotate('+k*a+' '+x+' '+y+')'));
                }""")
                errors = []
                positions = """() => ['chain','flightL','flightR','hour','minute'].flatMap(id=>{
                    const p=(document.querySelector('#drawing svg')??document.documentElement).getElementById(id),b=p.getBBox(),m=p.getScreenCTM();
                    return [[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height]].flatMap(([x,y])=>{
                        const hit=new DOMPoint(x,y).matrixTransform(m);
                        return [hit.x,hit.y];
                    });
                })"""
                travel = 0
                for i in range(49):
                    t = .75+.25*i/24 if i<=24 else 1+.30*(i-24)/24
                    factor = .5-.5*math.cos(math.pi*i/24)
                    ref.evaluate('v=>window.pose(v)', factor)
                    page.evaluate('t=>studio.seek(t)', t)
                    expected, actual = [p.evaluate(positions) for p in (ref, page)]
                    travel = max(travel, max(abs(x-y) for x,y in zip(expected,actual)))
                    a, b = [Image.open(io.BytesIO(screenshot(p))).convert('RGB') for p in (ref, page)]
                    errors.append([difference(a,b), max(hi for _,hi in ImageChops.difference(a,b).getextrema())])
                print('49 frames, peak position, changed pixel count, peak channel, non-identical frames',
                      travel, max(e[0] for e in errors), max(e[1] for e in errors), sum(e[1]>0 for e in errors))
                self.assertLess(travel, .0001)
                self.assertEqual([errors[0],errors[-1]], [[0,0]]*2)
                # Chrome rounds nested SVG rotations and equivalent matrices independently at subpixel edges.
                self.assertLessEqual(max(e[0] for e in errors), 2)
                self.assertLessEqual(max(e[1] for e in errors), 8)
            finally:
                browser.close()
