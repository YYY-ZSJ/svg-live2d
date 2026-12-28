"""Offline timeline navigation in the two-shot fixture. Compare actual waveform and caption hits."""
import json

from playwright.sync_api import expect

from test_scene_browser import SceneBrowserFixture,choose
from test_scene_recovery import hash_frame


class Ruler(SceneBrowserFixture):
    def setUp(self):
        super().setUp()
        self.page.context.set_offline(True)
        self.bar=self.page.locator('#timeline')

    def frame(self):
        return self.page.evaluate('sceneDesk.observe().frame')

    def click(self,u,y=14,shift=False):
        self.bar.click(position=dict(x=u*self.bar.bounding_box()['width'],y=y),modifiers=['Shift'] if shift else [])

    def test_fit_follow_and_keep_selection(self):
        p=self.page
        before=p.evaluate('sceneDesk.snapshot()')
        proof=hash_frame(p,31)
        p.evaluate('sceneDesk.seek(31)')
        p.click('#oneShot');p.click('#fitRange')
        self.assertEqual(p.inner_text('#viewTime'),'24–47')
        self.click(.30);self.assertEqual(self.frame(),31)
        p.click('#zoomIn')
        self.assertEqual(p.inner_text('#viewTime'),'28–39')
        p.locator('#panTime').press('Home')
        self.assertEqual(p.inner_text('#viewTime'),'0–11')
        expect(p.locator('#cursor')).to_be_hidden()
        self.assertEqual(self.frame(),31)
        self.click(.99);self.assertEqual(self.frame(),11)
        p.click('#next');self.assertEqual(self.frame(),12)
        self.assertEqual(p.inner_text('#viewTime'),'12–23')
        p.click('#prev');self.assertEqual(self.frame(),11)
        p.click('#fitFilm')
        self.assertEqual(p.inner_text('#range'),'[ 24 , 48 )')
        p.evaluate('sceneDesk.seek(31)')
        self.assertEqual(hash_frame(p,31),proof)
        self.assertEqual(before,p.evaluate('sceneDesk.snapshot()'))
        expect(p.locator('#undo')).to_be_disabled()

    def test_one_frame_and_reload(self):
        p=self.page
        p.evaluate('sceneDesk.seek(17)')
        p.click('#setStart');p.click('#setEnd');p.click('#fitRange')
        self.assertEqual(p.inner_text('#viewTime'),'17–17')
        self.click(.99);self.assertEqual(self.frame(),17)
        expect(p.locator('#zoomIn')).to_be_disabled()
        p.click('#prev');self.assertEqual(p.inner_text('#viewTime'),'16–16')
        p.click('#all')
        self.assertEqual(p.inner_text('#viewTime'),'16–16')
        choose(p,'#open',self.folder/'film.json')
        expect(p.locator('#viewTime')).to_have_text('0–47')
        self.assertEqual(self.frame(),0)

    def test_fractional_audio_and_wheel(self):
        p=self.page
        p.click('#settings');p.fill('#fps','30000/1001');p.click('#applySettings')
        p.evaluate('sceneDesk.seek(42)')
        p.click('#oneShot');p.click('#fitRange')
        self.assertEqual(p.inner_text('#viewTime'),'30–59')
        # The independent accent starts at 120 ms, just past 3.59 video frames into the second shot.
        self.click(.12,130);self.assertEqual(self.frame(),33)
        self.click(.12,130,True);self.assertEqual(self.frame(),34)
        self.bar.hover(position={'x':.12*self.bar.bounding_box()['width'],'y':24})
        p.mouse.wheel(0,-100)
        expect(p.locator('#viewTime')).to_have_text('32–46')
        self.click(.12,130);self.assertEqual(self.frame(),33)
        self.assertEqual(p.inner_text('#range'),'[ 30 , 60 )')
        p.click('#undo')
        self.assertEqual(p.inner_text('#viewTime'),'0–47')
        self.assertEqual(p.inner_text('#range'),'[ 24 , 48 )')

    def test_overlap_caption_at_partial_view(self):
        p=self.page
        film=json.loads((self.folder/'film.json').read_bytes())
        film['shots'][0]['captions']=[dict(text='上一幕尾句',start=21,end=24)]
        film['shots'][1]['transition']=dict(kind='dissolve',frames=6)
        film['shots'][1]['captions']=[dict(text='下一幕起句',start=6,end=12)]
        overlap=self.folder/'overlap.json'
        overlap.write_text(json.dumps(film),'utf8')
        choose(p,'#open',overlap)
        expect(p.locator('#viewTime')).to_have_text('0–41')
        p.evaluate('sceneDesk.seek(22)');p.click('#oneShot');p.click('#fitRange')
        self.assertEqual(p.inner_text('#viewTime'),'18–41')
        self.click(4.5/24,160)
        self.assertEqual(p.evaluate('sceneDesk.observe().index'),0)
        self.assertEqual(p.input_value('#captionText'),'上一幕尾句')
        self.click(7.5/24,160)
        self.assertEqual(self.frame(),25)
        self.assertEqual(p.evaluate('sceneDesk.observe().index'),1)
        self.assertEqual(p.input_value('#captionText'),'下一幕起句')
