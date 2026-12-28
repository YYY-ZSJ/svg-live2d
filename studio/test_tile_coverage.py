"""检查任意设备像素倍率下，半透明和实色蒙皮内部是否漏绘或重绘。"""
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from observe import CAPTURE_CSS, CHROME_FLAGS, HERE, browser_for, pack, screenshot, sync_playwright

MODEL = """import {regularCage} from './keyforms.mjs';
import {blankProject} from './project-settings.mjs';
const m=blankProject('半透明织物',320,240),{rig}=m;
rig.parameters.flow={min:-1,max:1};m.pose.flow=0;
rig.bones=[{id:'root',x:152,y:110,length:32,angle:0}];rig.skins=[];rig.forms=[];
for(const [id,x,alpha] of [['opaque',14,1],['half',172,.5]]){
  const mesh=regularCage(x,17,134,206,6,8);
  const group=['g',{id,transform:'rotate(3.7 '+(x+67)+' 120)'},
    ['rect',{x:String(x),y:'17',width:'134',height:'206',fill:'#166660','fill-opacity':String(alpha)}]];
  m.source.svg.push(group);
  rig.skins.push({id,target:id,mesh,weights:{root:1}});
  const keys=[-1,1].map(g=>({at:[g],value:{offsets:mesh.vertices.map((p,i)=>
    i%7&&i%7<6&&i>=7&&i<56?[5*g*Math.sin(i),4*g*Math.cos(i*.71)]:[0,0])}}));
  rig.forms.push({id,target:id,axes:[{parameter:'flow',keys:[-1,0,1]}],keys});
}
console.log(JSON.stringify(m));"""


def check_image(page, flow, editor):
    folds = page.evaluate("flow=>studio.preview({flow}).modeling.folded", flow)
    assert not folds
    png = np.asarray(Image.open(io.BytesIO(screenshot(page))).convert("RGB"), dtype=np.int16)
    h, w, _ = png.shape
    x, y = 0, 0
    x0, y0, x1, y1 = 0, 0, w, h
    if editor:
        box = page.locator('#drawing>svg').bounding_box()
        stage = page.locator('.canvas').first.bounding_box()
        scale = page.evaluate('devicePixelRatio')
        x, y, w, h = [round(box[k]*scale) for k in ('x', 'y', 'width', 'height')]
        # Leave the viewport outline out of the measurement when zoomed in.
        x0, y0 = [round(stage[k]*scale) + 2 for k in ('x', 'y')]
        x1 = round((stage['x']+stage['width'])*scale) - 2
        y1 = round((stage['y']+stage['height'])*scale) - 2
    summary = []
    for left, right in [(.10, .41), (.59, .90)]:
        region = png[max(y0,y+int(h*.16)):min(y1,y+int(h*.84)), max(x0,x+int(w*left)):min(x1,x+int(w*right))]
        assert region.shape[0] and region.shape[1], (x, y, w, h)
        expected = np.median(region, axis=(0, 1))
        diff = np.abs(region-expected).max(axis=2)
        summary.append([expected.tolist(), int(diff.max()), int((diff>2).sum()), int(diff.size)])
    return summary


WINDOWS = [(1360, 890, 1), (1280, 827, 1), (1366, 768, 1.25),
           (1475, 1001, 1.5), (1544, 864, 1.75), (1287, 746, 2)]


def probe(output, editor=False, hardware=False, zoom=False):
    def browser(api):
        if not hardware:
            return browser_for(api)
        return api.chromium.launch(channel='chrome', args=[v for v in CHROME_FLAGS if v != '--disable-gpu'])

    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser(api) as b:
        root = Path(tmp)
        src = root / 'coverage.json'
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',MODEL], cwd=HERE))
        html = root / 'coverage.html'
        pack(src, html, 'editor' if editor else 'player')
        results = []
        cases = WINDOWS if editor else [(428, 321, scale) for scale in (1, 1.25, 1.5, 2)]
        for w, h, scale in cases:
            p = b.new_page(viewport=dict(width=w, height=h), device_scale_factor=scale)
            p.goto(html.as_uri())
            p.wait_for_function("!!window.studio")
            p.evaluate("studio.pause()")
            if editor:
                p.add_style_tag(content='#handles{display:none}')
            else:
                p.evaluate("document.body.classList.add('capture')")
                p.add_style_tag(content=CAPTURE_CSS+"body.capture #board{background:white!important}")
            if zoom:
                board = p.locator('#board').bounding_box()
                cx, cy = round(board['x']+board['width']*.45), round(board['y']+board['height']*.54)
                p.mouse.move(cx, cy)
                p.mouse.wheel(0, -280)
                p.wait_for_function("document.querySelector('[data-view=fit]').textContent!=='100%'")
                p.mouse.down(button='middle')
                p.mouse.move(cx+12, cy-19)
                p.mouse.up(button='middle')
            for flow in [0, .27, -.73, 1, -1, .27]:
                results.append(dict(viewport=[w,h], scale=scale, value=flow, channels=check_image(p, flow, editor)))
            p.close()
    if output:
        Path(output).write_text(json.dumps(results, indent=2), encoding="utf8")
    return results


class Coverage(unittest.TestCase):
    def test_opacity(self):
        self.check_samples(probe(None))

    def test_fractional_editor(self):
        self.check_samples(probe(None, editor=True))

    def test_zoomed_editor(self):
        self.check_samples(probe(None, editor=True, zoom=True))

    def check_samples(self, rows):
        for row in rows:
            for channel, expected in zip(row["channels"], [(22, 102, 96), (139, 179, 176)]):
                self.assertLessEqual(max(abs(a-b) for a,b in zip(channel[0], expected)), 1)
                self.assertEqual(channel[2], 0, row)


if __name__ == "__main__":
    unittest.main()
