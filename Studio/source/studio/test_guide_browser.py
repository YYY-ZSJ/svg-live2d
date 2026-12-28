"""实际拖动多骨路径控制点，比较保存后的播放器和重开的工程。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from rig_browser import fixture, saved_release, snapshot
from observe import HERE, browser_for, open_page, pack, sync_playwright


class WeightedGuide(unittest.TestCase):
    def test_drawing(self):
        script="import {riverDragon} from './example-river.mjs';console.log(JSON.stringify(riverDragon()))"
        project=subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE)
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            src,work=root/'start.json',root/'work.html'
            src.write_bytes(project)
            pack(src,work,'editor')
            p=open_page(browser,work,(1400,920),False)
            p.set_default_timeout(5000)
            p.evaluate("studio.seek(.5)")
            p.get_by_text('参数形状、骨骼与附件',exact=True).click()
            p.get_by_label('建模类别').select_option('constraint')
            p.get_by_label('建模条目',exact=True).select_option('swim')
            p.get_by_text('沿 SVG 路径放置骨骼',exact=True).click()
            p.get_by_label('舞台拖点写入当前路径帧').check()
            self.assertEqual(p.locator('[data-guide-point]').count(),7)
            self.assertEqual(p.get_by_label('导向形状').input_value(),'cubic')
            initial=p.evaluate('studio.observe().modeling.paths.swim')
            i=p.locator('[data-guide-point="3"]')
            def center():
                box=i.bounding_box()
                return [box['x']+box['width']/2,box['y']+box['height']/2]
            def drag(dx,dy,cancel=False):
                x,y=center()
                p.mouse.move(x,y);p.mouse.down()
                p.mouse.move(x+dx,y+dy,steps=12)
                if cancel:
                    p.keyboard.press("Escape")
                p.mouse.up()
            drag(10,22,True)
            self.assertEqual(initial,p.evaluate('studio.observe().modeling.paths.swim'))
            rev=p.evaluate('studio.snapshot().revision')
            x,y=center()
            drag(15,23)
            self.assertEqual(p.evaluate('studio.snapshot().revision'),rev+1,p.locator('#msg').inner_text())
            u,v=center()
            self.assertLess(abs(u-x-15)+abs(v-y-23),.2)
            self.assertEqual(p.evaluate("studio.snapshot().animation.propertyTracks.find(r=>r.id==='wave').keys.length"),6)
            self.assertEqual(p.get_by_label('导向控制点',exact=True).input_value(),'3')
            p.get_by_label('引导骨',exact=True).select_option('wake')
            p.get_by_label('当前点的权重').fill('.7')
            p.get_by_role('button',name='调整此点权重').click()
            p.get_by_label('静止 X',exact=True).fill('198')
            p.get_by_role('button',name='保存路径约束').click()
            guide=p.evaluate('studio.snapshot().rig.constraints[0].guide')
            self.assertEqual(guide['weights'][3]['wake'],.7)
            self.assertEqual(guide['vertices'][3][0],198)
            pose=p.evaluate('studio.seek(.5).modeling.paths.swim')
            with p.expect_download() as dl:
                p.locator('#save').click()
            saved=root/'edited.json';dl.value.save_as(saved)
            self.assertNotIn('data-guide-point',json.dumps(json.loads(saved.read_bytes())['source']))
            p.locator('#undo').click();p.locator('#undo').click()
            self.assertEqual(initial,p.evaluate('studio.seek(.5).modeling.paths.swim'))
            replay=root/'player.html';pack(saved,replay)
            r=open_page(browser,replay,(940,550),True)
            self.assertEqual(r.evaluate('studio.seek(.5).modeling.paths.swim'),pose)
            self.assertEqual(r.locator('[data-guide-point]').count(),0)

    def test_loop(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            fixture(root, 'dial', starter=True)
            p = open_page(browser, root / 'editor.html', (1366, 896), False)
            p.set_default_timeout(5000)
            p.get_by_text('参数形状、骨骼与附件', exact=True).click()
            p.get_by_label('建模类别').select_option('constraint')
            p.get_by_text('沿 SVG 路径放置骨骼', exact=True).click()
            p.get_by_label('路径约束 ID').fill('loop')
            p.get_by_label('沿路径的骨骼顺序').fill('["dial"]')
            p.get_by_role('button', name='新建闭环').click()
            save = p.get_by_role('button', name='保存路径约束')
            save.click()
            p.wait_for_function("studio.observe().modeling.paths?.loop?.closed")
            p.get_by_label('舞台拖点写入当前路径帧').check()
            points = p.locator('[data-guide-point]')
            self.assertEqual(points.count(), 24)
            p.get_by_label('导向控制点').select_option('0')
            self.assertIn('手柄', p.get_by_label('导向控制点').locator('option:checked').inner_text())
            before = p.evaluate('studio.observe().modeling.paths.loop')
            handle = p.locator('[data-guide-point="0"]')
            box = handle.bounding_box()
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            p.mouse.move(x, y)
            p.mouse.down()
            p.mouse.move(x - 15, y + 21, steps=8)
            p.mouse.up()
            p.wait_for_function("studio.snapshot().animation.propertyTracks?.some(r=>r.kind==='path'&&r.target==='loop')")
            after = p.evaluate('studio.observe().modeling.paths.loop')
            self.assertNotEqual(before['points'][0], after['points'][0])
            self.assertEqual(before['points'][1:], after['points'][1:])
            self.assertNotAlmostEqual(before['length'], after['length'])
            snapshot(p, "loop")
            p.get_by_label('闭合导向').uncheck()
            p.get_by_label('沿线速度').select_option('setup')
            p.get_by_label('路径排布方式').select_option('display')
            p.get_by_label('纵向跟随量').fill('0.5')
            save.click()
            opened = p.evaluate('studio.observe().modeling.paths.loop')
            self.assertFalse(opened['closed'])
            grouped = p.evaluate('studio.snapshot().rig.constraints.find(c=>c.id==="loop")')
            self.assertEqual(grouped["space"], "display")
            self.assertEqual(grouped["translateMixY"], .5)
            self.assertLess(opened['length'], after['length'])
            self.assertEqual(opened['points'], after['points'])
            p.locator('#undo').click()
            self.assertEqual(p.evaluate("studio.observe().modeling.paths.loop"), after)
            saved_release(p, root)
            self.assertEqual(p.evaluate("svgLive2D.actor.observe().modeling.paths.loop"), after)


if __name__=='__main__':
    unittest.main()
