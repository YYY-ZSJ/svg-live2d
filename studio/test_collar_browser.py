"""体验课例全程，读取真实像素与切换姿态后的可见接缝。"""
import io
import json
import math
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from observe import browser_for, open_page, pack, screenshot, sync_playwright
from rig_browser import fixture, snapshot

TRACE = """([yaw,pitch])=>{
  const {pose,modeling:r}=studio.preview({yaw,pitch},{inspectGeometry:true});
  const [a,b]=[r.meshes.neck.surfaceMap.svg,r.meshes.stand.surfaceMap.svg];
  return {strength:pose.fasten,report:r.sharedEdges.lapel,neck:a.slice(27,36),stand:b.slice(0,9),
    folds:Object.keys(r.folded)};
}"""


def inspect_seam(p):
    p.get_by_text("参数形状、骨骼与附件", exact=True).click()
    p.get_by_label("建模类别").select_option("seam")
    panel = p.get_by_text("绑定两片表面的共享边", exact=True).locator("..")
    panel.locator("summary").click()
    return panel


def lining(png, geometry, region):
    # The backing has a distinct constant plum fill. Test along the middle of the
    # physical gap, including the closed part. Avoid antialiasing near outer ends.
    frame = Image.open(io.BytesIO(png)).convert('RGB')
    rgb = (114, 52, 70)
    samples = 0
    for j in region:
        a, b = geometry["neck"], geometry["stand"]
        for tick in range(2, 19):
            t = tick/20
            xy = [((a[j][k]+b[j][k])*(1-t)+(a[j+1][k]+b[j+1][k])*t)/2 for k in (0, 1)]
            coords = tuple(math.floor(v*d/w) for v,d,w in zip(xy, frame.size, (400,468)))
            samples += math.dist(frame.getpixel(coords), rgb) <= 12
    return samples


class StandingCollar(unittest.TestCase):
    def test_fit(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as b:
            root = Path(tmp)
            fixture(root, 'collar')
            player = root / "preview.html"
            pack(root / 'collar.svgrig.json', player)
            for scale in (1, 2):
                p = open_page(b, player, (400*scale, 468*scale))
                neutral = None
                for i, pose in enumerate([[0, 0], [.8, 1], [0, .6], [-.8, -1], [0, -1], [0, 0]]):
                    geo = p.evaluate(TRACE, pose)
                    self.assertEqual(geo['folds'], [])
                    gap = [math.dist(a,b) for a,b in zip(geo["neck"],geo["stand"])]
                    self.assertLess(max(gap[:3]), .00005)
                    self.assertLess(geo["report"]["residualErrorPx"], .00005)
                    png = screenshot(p)
                    self.assertEqual(lining(png, geo, range(2)), 0)
                    if pose[1] >= 0:
                        self.assertLess(max(gap), .00005)
                        self.assertEqual(lining(png, geo, range(8)), 0)
                    else:
                        self.assertGreater(gap[-1], 8)
                        self.assertGreater(lining(png, geo, range(6, 8)), 28)
                    if pose[1] == 0:
                        if neutral:
                            self.assertEqual(neutral, png)
                        neutral = png
                    if i in (1, 3):
                        snapshot(p, f"collar-{scale}-{i}")
                p.close()

    def test_live_pairing(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as b:
            root = Path(tmp)
            fixture(root, 'collar', starter=True)
            p = open_page(b, root / 'editor.html', (1350, 928), False)
            p.set_default_timeout(4900)
            p.evaluate("studio.dispatch({op:'skin.topology',id:'neck',action:'splitEdge',edge:[29,30],t:.25})")
            p.evaluate('void studio.seek(2.5)')
            revision = p.evaluate("studio.snapshot().revision")
            panel = inspect_seam(p)
            panel.get_by_label("接缝 ID").fill("lapel")
            panel.get_by_label("双向胶合").check()
            panel.get_by_role("button", name="自动配对静止外边").click()
            self.assertEqual(panel.get_by_label("来源边点序号").input_value(), "[27,28,29,36,30,31,32,33,34,35]")
            self.assertEqual(panel.get_by_label("跟随边点序号").input_value(), "[0,1,2,36,3,4,5,6,7,8]")
            self.assertIn("将补 1 个顶点", panel.inner_text())
            panel.get_by_label("强度参数 ID（可选）").fill("fasten")
            panel.get_by_label("松开时保留权重").fill("[1,1,1,0.98,0.92,0.74,0.52,0.27,0.08,0]")
            panel.get_by_label("邻近材料影响半径").fill("42")
            trial = panel.get_by_role("button", name="试摆接缝")
            trial.click()
            output = panel.get_by_label("当前接缝误差")
            self.assertIn("目标残差 0 px", output.inner_text())
            self.assertEqual(p.evaluate("studio.snapshot().revision"), revision)
            self.assertGreater(p.evaluate("studio.observe().modeling.sharedEdges.lapel.finalGapPx"), 5)
            panel.get_by_role("button", name="退出接缝试摆").click()
            self.assertFalse(p.evaluate("!!studio.observe().modeling.sharedEdges.lapel"))
            trial.click()
            snapshot(p, 'pair')
            panel.get_by_role("button", name="保存共享边").click()
            self.assertEqual(p.evaluate("studio.snapshot().revision"), revision+1)
            self.assertEqual(p.evaluate("studio.snapshot().rig.skins[1].mesh.vertices.length"), 37)
            p.locator("#undo").click()
            self.assertEqual(p.evaluate("studio.snapshot().rig.skins[1].mesh.vertices.length"), 36)
            self.assertFalse(p.evaluate("!!studio.snapshot().rig.sharedEdges?.length"))
            p.locator("#redo").click()
            with p.expect_download() as dl:
                p.locator("#save").click()
            path = root / "saved.svgrig.json"
            dl.value.save_as(path)
            self.assertEqual(json.loads(path.read_bytes())['rig']['skins'][1]['mesh']['refinements'][0]['vertex'], 36)
            preview = root / "player.html"
            pack(path, preview)
            other = open_page(b, preview, (1350,928), False)
            for i in range(41):
                pose = [math.sin(i*.2), math.cos(i*.33)]
                own, saved = [tab.evaluate(TRACE, pose) for tab in (p,other)]
                for key in ['neck','stand']:
                    for left, right in zip(own[key],saved[key]):
                        self.assertLess(math.dist(left,right),.0001)


if __name__ == '__main__':
    unittest.main()
