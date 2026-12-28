"""多网格预览、取消和 Chromium 触控笔输入。"""
from pathlib import Path
import subprocess
import tempfile
import unittest
from observe import HERE,browser_for,open_page,pack,sync_playwright
from rig_browser import snapshot
from test_skin_weights_editor import handles

SOURCE = """import {anchoredElbow} from './test_elbow_fixture.mjs';
console.log(JSON.stringify(anchoredElbow()));"""
SKINS = "studio.snapshot().rig.skins.filter(s=>s.mesh)"


class WeightStroke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        src, cls.html = Path(cls.temp.name)/'elbow.json', Path(cls.temp.name)/'editor.html'
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',SOURCE],cwd=HERE))
        pack(src,cls.html,'editor')
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def setUp(self):
        self.p = p = open_page(self.browser,self.html,(1390,940),False)
        self.addCleanup(p.close)
        p.set_default_timeout(5000)
        self.errors = []
        p.on('pageerror',lambda err:self.errors.append(str(err)))
        self.ui = ui = p.locator('details').filter(has=p.get_by_label('建模类别')).first
        ui.locator('summary').first.click()
        ui.get_by_label('建模类别').select_option('skin')
        ui.get_by_label('建模条目').select_option('woven')
        ui.get_by_text('图上编辑骨点与网格',exact=True).click()
        ui.get_by_label('权重骨骼').select_option('shade')
        ui.get_by_label('画布工具').select_option('set')
        ui.get_by_label('笔刷权重',exact=True).fill('.8')
        ui.get_by_label('笔刷半径（源坐标）').fill('3')
        ui.get_by_label('柔边比例').fill('.5')
        ui.get_by_role('button',name='展开骨点与网格大图').click()
        self.area = p.locator('.detail-board')
        self.before = p.evaluate(SKINS)
        self.start = p.evaluate('studio.snapshot().revision')

    def tearDown(self):
        self.assertEqual(self.errors,[])

    def multiple(self,protected):
        p,ui = self.p,self.ui
        gate = ui.get_by_label('保护防翻固定点与接缝')
        self.assertTrue(gate.is_checked())
        if not protected:
            gate.uncheck()
        ui.get_by_text('勾选同步网格',exact=True).click()
        for name in ('lining','trim'):
            ui.get_by_label(name+' · '+name,exact=True).check()
        a,b = handles(self.area,[22,32])
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b,steps=24)
        note = self.area.get_by_label('笔下权重')
        self.area.get_by_text('改动 27 点' if protected else '改动 30 点').wait_for()
        if protected:
            self.assertIn('固定边 3 点',note.inner_text())
        self.assertIn('锁定 3 点',note.inner_text())
        self.assertIn('80%',note.inner_text())
        self.assertEqual(p.evaluate(SKINS),self.before)
        snapshot(p,'ink-fixed' if protected else 'ink-three')
        p.mouse.up()
        self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start+1)
        for skin in p.evaluate(SKINS):
            moved = [i for i,row in enumerate(skin['vertexWeights']) if row.get('shade',0)>.79]
            self.assertEqual(moved,list(range(23,32 if protected else 33)))
        p.get_by_role('button',name='返回舞台').click()
        p.evaluate("studio.dispatch({op:'pose',values:{turn:-30,bend:120}})")
        ui.get_by_text('编辑网格拓扑与诊断翻折',exact=True).click()
        diagnosis = ui.get_by_label('网格翻折诊断')
        diagnosis.scroll_into_view_if_needed()
        text = diagnosis.inner_text()
        self.assertIn('当前 0 处翻折',text)
        self.assertNotIn('未达到面积',text)
        self.assertEqual('联合修复' in text,not protected)
        snapshot(p,'ink-bent-fixed' if protected else 'ink-bent-anchored')
        p.keyboard.press('Control+z')
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate(SKINS),self.before)

    def trial(self,protected=False):
        p,ui = self.p,self.ui
        if not protected:
            ui.get_by_label('保护防翻固定点与接缝').uncheck()
        ui.get_by_label('落笔前试刷主轴').check()
        ui.get_by_label('同步笔刷到蒙皮 ID（逗号分隔）').fill('lining,trim')
        a,b = handles(self.area,[22,32])
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b,steps=16)
        p.mouse.up()
        ui.get_by_role('button',name='按建议落笔').wait_for()
        report = ui.get_by_label('主轴试刷报告').inner_text()
        print('review',protected,report)
        self.assertIn('3 张网格',report)
        self.assertIn('翻面 0 处',report)
        self.assertEqual(p.evaluate(SKINS),self.before)
        self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start)
        return report

    def test_limited_stroke(self):
        p,ui = self.p,self.ui
        self.trial()
        ui.get_by_role('img',name='原笔迹').wait_for()
        ui.get_by_role('img',name='建议笔迹').wait_for()
        snapshot(p,'ink-preview')
        ui.get_by_role('button',name='按建议落笔').click()
        self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start+1)
        rows = [s['vertexWeights'] for s in p.evaluate(SKINS)]
        self.assertEqual(rows,[rows[0]]*3)
        print('applied',rows[0][32])
        self.assertGreater(rows[0][32]['shade'],0)
        self.assertLess(rows[0][32]['shade'],.1)
        self.assertEqual(rows[0][22],self.before[0]['vertexWeights'][22])
        p.get_by_role('button',name='返回舞台').click()
        p.evaluate("studio.dispatch({op:'pose',values:{turn:-30,bend:120}})")
        ui.get_by_text('编辑网格拓扑与诊断翻折',exact=True).click()
        diagnosis = ui.get_by_label('网格翻折诊断')
        diagnosis.scroll_into_view_if_needed()
        self.assertNotIn('联合修复',diagnosis.inner_text())
        snapshot(p,'ink-limited')
        p.keyboard.press('Control+z')
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate(SKINS),self.before)

    def test_trial_invalidated(self):
        self.trial(True)
        self.p.evaluate("studio.dispatch({op:'pose',values:{turn:-20,bend:60}})")
        self.ui.get_by_label('主轴试刷报告').wait_for(state='hidden')
        self.assertEqual(self.p.evaluate(SKINS),self.before)
        self.assertEqual(self.p.evaluate('studio.snapshot().revision'),self.start+1)

    def test_unrestricted(self):
        ui,p = self.ui,self.p
        ui.get_by_label('笔刷权重',exact=True).fill('0.01')
        ui.get_by_label('落笔前试刷主轴').check()
        a = handles(self.area,[25])[0]
        p.mouse.click(*a)
        ui.get_by_role('button',name='按建议落笔').wait_for()
        self.assertIn('100%',ui.get_by_label('主轴试刷报告').inner_text())
        self.assertFalse(ui.get_by_role('button',name='按原笔迹落笔').is_visible())
        ui.get_by_role('button',name='按建议落笔').click()
        self.assertAlmostEqual(p.evaluate(SKINS+'[0].vertexWeights[25].shade'),.01)

    def test_cancel_and_original(self):
        self.trial(True)
        self.p.keyboard.press('Escape')
        self.ui.get_by_label('主轴试刷报告').wait_for(state='hidden')
        self.trial(True)
        self.ui.get_by_role('button',name='按原笔迹落笔').click()
        for skin in self.p.evaluate(SKINS):
            self.assertAlmostEqual(skin['vertexWeights'][31]['shade'],.8)
            self.assertEqual(skin['vertexWeights'][32],self.before[0]['vertexWeights'][32])

    def test_protected(self):
        self.multiple(True)

    def test_multiple(self):
        self.multiple(False)

    def test_escape_and_blur(self):
        p = self.p
        a,b = handles(self.area,[23,31])
        note = self.area.get_by_label('笔下权重')
        for reason in ('escape','blur'):
            p.mouse.move(*a)
            p.mouse.down()
            p.mouse.move(*b,steps=7)
            note.wait_for()
            if reason=='escape':
                p.keyboard.press('Escape')
            else:
                p.evaluate("window.dispatchEvent(new Event('blur'))")
            p.mouse.up()
            self.assertTrue(self.area.is_visible())
            self.assertTrue(note.is_hidden())
            self.assertEqual(p.evaluate(SKINS),self.before)
            self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start)

    def pen(self):
        cdp = self.p.context.new_cdp_session(self.p)
        self.addCleanup(cdp.detach)
        def send(kind,point,force):
            cdp.send('Input.dispatchMouseEvent',dict(type=kind,x=point[0],y=point[1],button='left',
                     buttons=int(kind!='mouseReleased'),clickCount=1,pointerType='pen',force=force))
        return send

    def test_zero_contact(self):
        p,send = self.p,self.pen()
        x,y = handles(self.area,[27])[0]
        dot = self.area.locator('circle[data-handle="27"]')
        original = dot.get_attribute('aria-label')
        send('mousePressed',(x+3,y),.875)
        self.area.get_by_text('改动 1 点').wait_for()
        self.assertIn('70%',dot.get_attribute('aria-label'))
        send('mouseMoved',(x+.1,y),0)
        self.area.get_by_text('改动 0 点').wait_for()
        self.assertEqual(dot.get_attribute('aria-label'),original)
        p.keyboard.press('Escape')
        send('mouseReleased',(x,y),0)
        self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start)
        self.assertEqual(p.evaluate(SKINS),self.before)

        self.ui.get_by_label('同步笔刷到蒙皮 ID（逗号分隔）').fill('lining,trim')
        a,b,c,d = handles(self.area,[22,27,30,32])
        send('mousePressed',a,.875)
        send('mouseMoved',b,0)
        send('mouseMoved',c,.5)
        send('mouseReleased',d,0)
        self.assertEqual(p.evaluate('studio.snapshot().revision'),self.start+1)
        after = p.evaluate(SKINS)
        for skin,base in zip(after,self.before):
            rows = skin['vertexWeights']
            for i in (22,32):
                self.assertEqual(rows[i],base['vertexWeights'][i])
            for i,expected in [(23,.56),(27,0),(30,.4),(31,.4)]:
                self.assertAlmostEqual(rows[i].get('shade',0),expected,delta=.001)
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate(SKINS),self.before)
        p.keyboard.press('Control+y')
        self.assertEqual(p.evaluate(SKINS),after)

    def test_virtual_pen(self):
        p,send = self.p,self.pen()
        for enabled in (True,False):
            if not enabled:
                self.ui.get_by_label('触控笔压控制力度').uncheck()
            a,b = handles(self.area,[23,31])
            for kind,point,force in [('mousePressed',a,.25),('mouseMoved',b,.75),('mouseReleased',b,0)]:
                send(kind,point,force)
            rows = p.evaluate(SKINS+"[0].vertexWeights")
            samples = [rows[i].get('shade',0) for i in (23,27,31)]
            print('virtual pen',enabled,samples)
            for v,expected in zip(samples,[.2,.4,.6] if enabled else [.8]*3):
                self.assertAlmostEqual(v,expected,delta=.004)
            p.keyboard.press('Control+z')
            self.assertEqual(p.evaluate(SKINS),self.before)


if __name__=='__main__':
    unittest.main()
