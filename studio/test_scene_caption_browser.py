"""字幕随分场和选区交付。用空舞台直接核对透明通道。"""
import base64
import io
import json
from zipfile import ZipFile

from PIL import Image

from test_scene_browser import SceneBrowserFixture, choose, download
from verify_scene import FRAME


class CaptionsTest(SceneBrowserFixture):
    def setUp(self):
        super().setUp()
        p=self.page
        p.context.set_offline(True)
        data=json.loads((self.folder/'film.json').read_bytes())
        data['title']='字幕样片'
        for shot in data['shots']:
            shot['actors']=[]
        empty=self.folder/'bare.json'
        empty.write_text(json.dumps(data),encoding='utf8')
        choose(p,'#open',empty)
        p.locator('#title').filter(has_text=data['title']).wait_for()
        p.click('[data-tab=captions]')

    def image(self,frame):
        encoded=self.page.evaluate(FRAME,[frame,True,False])
        return Image.open(io.BytesIO(base64.b64decode(encoded))).convert('RGBA')

    def test_long_film_local_archive(self):
        p=self.page
        data=json.loads((self.folder/'bare.json').read_bytes())
        data['title']='长片'
        data['shots'][0]['frames']=70000
        data['captions']=[dict(start=69999,end=70002,text='跨幕')]
        source=self.folder/'long.json'
        source.write_text(json.dumps(data),encoding='utf8')
        choose(p,'#open',source)
        p.locator('#title').filter(has_text='长片').wait_for()
        p.click('#export')
        p.select_option('#preset','zip')
        self.assertTrue(p.is_disabled('#zip'))
        self.assertIn('65531',p.inner_text('#summary'))
        self.assertIn('film.zip',p.inner_text('#command'))
        p.keyboard.press('Escape')
        p.evaluate('sceneDesk.seek(70000)')
        p.click('#setStart')
        p.click('#setEnd')
        p.click('#fitRange')
        p.click('#export')
        self.assertIn('--start 70000 --end 70001',p.inner_text('#command'))
        self.assertEqual(p.inner_text('#exportRange'),'1 帧 · 0.042 秒')
        self.assertIn('4 GiB',p.inner_text('#summary'))
        download(p,'#zip',self.folder/'one.zip')
        with ZipFile(self.folder/'one.zip') as archive:
            manifest=json.loads(archive.read('frames.json'))
            self.assertEqual(manifest['frames'][0]['frame'],70000)
            self.assertEqual(manifest['audio'],dict(rate=48000,start=140000000,end=140002000))
            self.assertEqual(len(archive.read('mix.wav')),44+4*2000)
            self.assertIn('00:00:00,000 --> 00:00:00,042\n跨幕',archive.read('captions.srt').decode())
            self.assertIn('00:00:00.000 --> 00:00:00.042\n跨幕',archive.read('captions.vtt').decode())

    def test_text_pixels_and_visibility(self):
        p=self.page
        p.fill('#captionText','星岚 & 金羽\n<字面符号>')
        p.fill('#capStart','3')
        p.fill('#capEnd','17')
        p.click('#putCaption')
        self.assertEqual(p.locator('#stage canvas').get_attribute('aria-label'),'星岚 & 金羽\n<字面符号>')
        self.assertEqual(p.locator('#stage script').count(),0)
        self.assertIsNone(self.image(2).getbbox())
        original=self.image(3)
        self.assertEqual(original.tobytes(),self.image(16).tobytes())
        self.assertIsNone(self.image(17).getbbox())
        left,top,right,bottom=original.getbbox()
        self.assertTrue(0<left<right<480 and 135<top<bottom<270)
        self.assertEqual(original.getextrema()[-1],(0,255))
        p.select_option('#position','top')
        p.fill('#color','#ff4080')
        p.uncheck('#box')
        p.click('#styleCaptions')
        edited=self.image(3)
        self.assertLess(edited.getbbox()[3],135)
        self.assertGreater(sum(n for n,(r,g,b,a) in edited.getcolors(480*270) if r>245 and g<75 and 120<b<136 and a==255),20)
        p.uncheck('#visible')
        p.click('#styleCaptions')
        self.assertIsNone(self.image(3).getbbox())
        files=p.evaluate('sceneDesk.archive(3,4,true).subtitles')
        self.assertIn('星岚 &amp; 金羽',files['captions.srt'])
        download(p,'#save-vtt',self.folder/'text.vtt')
        self.assertIn('星岚 &amp; 金羽\n&lt;字面符号&gt;', (self.folder/'text.vtt').read_text('utf8'))
        p.click('#undo')
        self.assertEqual(self.image(3).tobytes(),edited.tobytes())

    def test_import_seek_trim_and_reload(self):
        p=self.page
        p.evaluate('sceneDesk.seek(24)')
        p.select_option('#captionBus','shot')
        source=self.folder/'words.srt'
        source.write_text('1\n00:00:00,000 --> 00:00:00,500\n第一句\n\n2\n00:00:00,500 --> 00:00:01,000\n第二句\n',encoding='utf-8-sig')
        choose(p,'#addCaptions',source)
        p.locator('#notice').filter(has_text='2 句').wait_for()
        self.assertEqual(p.input_value('#captionText'),'第一句')
        p.select_option('#captionList','1')
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),36)
        p.fill('#capStart','10')
        p.fill('#captionText','保留这次修改')
        p.click('#putCaption')
        self.assertIn('交叠',p.inner_text('#notice'))
        self.assertEqual(p.input_value('#captionText'),'保留这次修改')
        p.fill('#capStart','12')
        p.click('#putCaption')
        p.evaluate('sceneDesk.seek(30)')
        p.click('#setStart')
        p.evaluate('sceneDesk.seek(41)')
        p.click('#setEnd')
        download(p,'#save-srt',self.folder/'range.srt')
        result=(self.folder/'range.srt').read_text('utf8')
        self.assertIn('00:00:00,000 --> 00:00:00,250\n第一句',result)
        self.assertIn('00:00:00,250 --> 00:00:00,500\n保留这次修改',result)
        save=self.folder/'saved.json'
        download(p,'#save',save)
        p.click('#deleteCaption')
        self.assertIsNone(self.image(41).getbbox())
        choose(p,'#open',save)
        p.locator('[data-tab=actor].active').wait_for()
        w=p.locator('#timeline').bounding_box()['width']
        p.locator('#timeline').click(position={'x':w*41/48,'y':160})
        self.assertEqual(p.input_value('#captionBus'),'shot')
        self.assertEqual(p.input_value('#captionText'),'保留这次修改')
        self.assertIsNotNone(self.image(41).getbbox())
