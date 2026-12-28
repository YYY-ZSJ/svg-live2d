"""用实际编辑器绑定循环角度和同级图层，再从独立播放器读取。"""
import json
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import fixture, saved_release, snapshot


class TurnPanelTest(unittest.TestCase):
    source='lantern'

    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        fixture(self.root,self.source)
        api=sync_playwright().start()
        self.addCleanup(api.stop)
        browser=browser_for(api)
        self.addCleanup(browser.close)
        p=self.p=open_page(browser,self.root/'editor.html',(1440,932),False)
        p.context.set_offline(True)
        p.set_default_timeout(6000)
        self.errors=[]
        p.on('pageerror',lambda e:self.errors.append(str(e)[:160]))
        p.fill('#toolSearch','整圈转身')
        p.get_by_role('button',name='整圈转身与多段绘序').first.click()
        self.ui('layer').select_option('nose')

    def ui(self, name):
        return self.p.locator(f'[data-turn="{name}"]')

    def sort(self, name):
        return self.p.locator(f'[data-sort="{name}"]')

    def direction(self, label):
        self.ui('poses').get_by_text(label,exact=True).click()


class TurnTest(TurnPanelTest):
    def test_edit(self):
        p=self.p
        before=p.evaluate('studio.snapshot().rig')
        self.ui('depth').fill('75')
        self.ui('preview').click()
        self.direction('朝右')
        self.assertEqual(p.evaluate("studio.observe().pose.turn"),90)
        self.assertEqual(before,p.evaluate('studio.snapshot().rig'))
        self.ui('cancel').click()
        self.ui('apply').click()
        self.assertIn('已写入',self.ui('status').inner_text())
        snapshot(p,'turn-binding')
        self.assertTrue(p.evaluate('studio.snapshot().rig.parameters.turn.repeat'))
        self.sort('parent').select_option('face')
        self.sort('layers').select_option('nose')
        self.sort('up').click()
        self.sort('write').click()
        current=p.evaluate('studio.snapshot().rig.orders[0]')
        self.assertEqual(current['stops'][0]['at'],90)
        original=current['targets'].index('nose')
        self.assertEqual(current['stops'][0]['targets'].index('nose'),original+1)
        self.direction('背面')
        self.sort('layers').select_option('nose')
        self.sort('down').click()
        self.sort('write').click()
        self.assertEqual(p.evaluate("studio.snapshot().rig.orders[0].stops.length"),2)
        self.direction('正面')
        self.assertEqual(self.sort('layers').locator('option').all_text_contents(),current['targets'])
        self.sort('stops').select_option('90')
        self.assertEqual(self.sort('layers').locator('option').all_text_contents(),current['stops'][0]['targets'])
        snapshot(p,'turn-ordering')
        self.sort('delete').click()
        self.assertEqual(p.evaluate("studio.snapshot().rig.orders[0].stops.length"),1)
        p.click('#undo')
        self.assertEqual(p.evaluate("studio.snapshot().rig.orders[0].stops.length"),2)
        self.ui('unbind').click()
        self.assertFalse(p.evaluate('studio.snapshot().rig.forms.some(f=>f.turn)'))
        p.click('#undo')
        saved=saved_release(p,self.root)
        reopened=json.loads(saved.read_bytes())
        self.assertTrue(any(f.get('turn') for f in reopened['rig']['forms']))
        self.assertEqual(reopened['rig']['orders'][0]['stops'][0],current['stops'][0])
        self.assertEqual(self.errors,[])

class TurnKeyTest(TurnPanelTest):
    source='turn'

    def key(self, name):
        return self.p.locator(f'[data-tkey="{name}"]')

    def edit_angle(self, n):
        self.ui('angle').fill(str(n))
        self.ui('angle').press('Enter')
        self.p.wait_for_function('n=>studio.observe().pose.turn===n',arg=n)

    def test_regenerate(self):
        self.ui('layer').select_option('knot')
        self.edit_angle(172)
        self.key('mx').fill('30')
        self.key('write').click()
        self.key('lock').click()
        self.assertTrue(self.key('write').is_hidden())
        self.ui('depth').fill('100')
        self.ui('apply').click()
        self.assertIn('保留手修 1 格',self.ui('status').inner_text())
        self.key('lock').click()
        self.assertEqual(self.key('mx').input_value(),'30')
        self.edit_angle(180)
        self.key('my').fill('11')
        self.key('write').click()
        self.key('stops').select_option('172')
        self.key('reset').click()
        self.assertIn('插入',self.key('write').inner_text())
        self.key('stops').select_option('180')
        self.assertEqual(self.key('my').input_value(),'11')
        self.p.click('#undo')
        self.key('stops').select_option('172')
        self.assertEqual(self.key('mx').input_value(),'30')
        self.assertFalse(self.errors)

    def test_stage_and_seam(self):
        p=self.p
        self.ui('layer').select_option('eyeR')
        self.edit_angle(323)
        self.assertTrue(self.ui('bind').is_hidden())
        self.assertIn('插入',self.key('write').inner_text())
        self.key('handle').check()
        dot=p.get_by_label('拖动当前朝向')
        self.assertTrue(dot.is_visible(),self.key('report').inner_text())
        pos="""()=>{
          const m=document.querySelector('#drawing #eyeR').getScreenCTM();
          return [m.e,m.f,studio.snapshot().revision,m.a];
        }"""
        start=p.evaluate(pos)
        self.assertLess(start[3],0)
        snapshot(p,'turn-key-stage')
        for escape in (True,False):
            p.mouse.move(*start[:2])
            p.mouse.down()
            p.mouse.move(start[0]+13,start[1]-7,steps=4)
            if escape:
                p.keyboard.press('Escape')
            p.mouse.up()
            if escape:
                self.assertEqual(p.evaluate(pos),start)
        p.wait_for_function('r=>studio.snapshot().revision===r+1',arg=start[2])
        end=p.evaluate(pos)
        for i,delta in enumerate([13,-7]):
            self.assertAlmostEqual(end[i]-start[i],delta,delta=.02)
        self.assertEqual(self.key('stops').input_value(),'323')
        p.click('#undo')
        self.assertFalse(p.evaluate("studio.snapshot().rig.forms.find(f=>f.id==='orbit-eyeR').axes[0].keys.includes(323)"))
        self.key('handle').uncheck()
        self.direction('正面')
        self.key('my').fill('3')
        self.key('write').click()
        self.key('stops').select_option('360')
        self.assertEqual(self.key('my').input_value(),'3')
        self.ui('layer').select_option('jaw')
        self.edit_angle(83)
        self.key('tilt').fill('-2')
        self.key('alpha').fill('0.96')
        self.key('write').click()
        saved=json.loads(saved_release(p,self.root).read_bytes())
        forms={f['id']:f for f in saved['rig']['forms']}
        eye=forms['orbit-eyeR']['keys']
        self.assertEqual(eye[0]['value'],eye[-1]['value'])
        self.assertEqual(eye[0]['value']['move'][1],3)
        jaw=next(k['value'] for k in forms['orbit-jaw']['keys'] if k['at']==[83])
        self.assertEqual((jaw['angle'],jaw['opacity'],len(jaw['offsets'])),(-2,.96,75))
        self.assertEqual(p.evaluate("()=>{svgLive2D.seek(83/45);return svgLive2D.actor.observe().modeling.folded}"),{})
        self.assertFalse(self.errors)
