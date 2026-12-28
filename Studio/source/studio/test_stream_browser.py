"""仅测试合成和虚拟设备，绝不启用真实摄像头或麦克风。"""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from playwright.sync_api import sync_playwright
from observe import HERE
from test_stream_endurance import await_signal


class StreamTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.folder=Path(cls.temp.name)
        cls.html=cls.folder/'offline.html'
        script="""import {fox} from './example-fox.mjs';import {exportStream} from './stream-export.mjs';
        exportStream(fox(),process.argv[1]);"""
        subprocess.run(['node','--input-type=module','-e',script,cls.html],cwd=HERE,check=True)
        cls.api=sync_playwright().start()
        cls.browser=cls.api.chromium.launch(channel='chrome',
              args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def setUp(self):
        self.context=self.browser.new_context()
        self.errors=[]
        self.page=self.context.new_page()
        self.page.on('pageerror',lambda e:self.errors.append(str(e)[:200]))
        self.page.set_default_timeout(6000)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors,[])

    def load(self,suffix=''):
        self.page.goto(self.html.as_uri()+suffix)
        await_signal(self.page,'window.streamStudio?.stats().animationFrames>2')

    def test_offline(self):
        self.load()
        p=self.page
        self.assertEqual(p.evaluate("streamStudio.stats().camera"),'off')
        p.click('#camera')
        self.assertTrue(p.evaluate("document.getElementById('resources').open"))
        self.assertEqual(p.evaluate("streamStudio.stats().camera"),'off')
        p.click('#demo')
        await_signal(p,'streamStudio.stats().both>12')
        p.click('#center')
        p.wait_for_timeout(750)
        self.assertEqual(p.inner_text('#signal'),'试播中')
        p.click('#record')
        p.wait_for_timeout(580)
        with p.expect_download() as download:
            p.click('#record')
        frames=json.loads(download.value.path().read_bytes())
        self.assertGreater(len(frames),6)
        self.assertTrue(all('pose' in f and 'bones' in f and 'physics' in f for f in frames))
        self.assertGreater(max(f['pose']['yaw'] for f in frames)-min(f['pose']['yaw'] for f in frames),.01)
        with p.expect_popup() as child:
            p.click('#popup')
        target=child.value
        await_signal(target,"document.querySelector('canvas')?.width>720")
        self.assertTrue(target.evaluate("""()=>{const c=document.querySelector('canvas'),g=c.getContext('2d');
            return g.getImageData(0,0,1,1).data[3]===0 && g.getImageData(c.width/2,c.height/2,1,1).data[3]===255;}"""))
        target.close()
        p.click('#stop')
        self.assertEqual(p.evaluate('streamStudio.stats().source'),'idle')

    def test_follow_capture_to_editable_clip(self):
        self.load()
        p=self.page
        p.set_viewport_size({'width':375,'height':790})
        p.click('#channels summary')
        p.select_option('[data-channel=smile]','')
        p.select_option('#recordScope','follow')
        p.select_option('#recordRate','24')
        p.click('#demo')
        await_signal(p,'streamStudio.stats().both>5')
        p.click('#record')
        self.assertTrue(p.is_disabled('#recordRate'))
        await_signal(p,"parseInt(document.querySelector('#takeStatus').textContent.split('·')[1])>7")
        p.select_option('[data-channel=yaw]','')
        with p.expect_download() as download:
            p.click('#record')
        data=download.value.path().read_bytes()
        frames=json.loads(data)
        ids=list(frames[0]['pose'])
        self.assertIn('yaw',ids)
        self.assertNotIn('joy',ids)
        self.assertTrue(all(set(f)=={'time','pose'} and list(f['pose'])==ids for f in frames))
        seconds=frames[-1]['time']-frames[0]['time']
        self.assertLessEqual(len(frames),2+24*seconds)
        self.assertTrue(p.is_enabled('#recordRate'))
        self.assertTrue(p.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        self.assertEqual(p.evaluate("streamStudio.stats().camera+'/'+streamStudio.stats().mic"),'off/off')

        editor=self.folder/'take-editor.html'
        script="""import {fox} from './example-fox.mjs';import {pack} from './storage.mjs';
        import {writeFileSync} from 'node:fs';writeFileSync(process.argv[1],pack(fox(),'editor'));"""
        subprocess.run(['node','--input-type=module','-e',script,editor],cwd=HERE,check=True)
        p.set_viewport_size({'width':1420,'height':1080})
        p.goto(editor.as_uri())
        p.wait_for_function('!!window.studio')
        initial=p.evaluate('studio.snapshot().revision')
        p.get_by_text('表情与录音口型',exact=True).click()
        p.get_by_text('约束后烘焙与 SDK 录制',exact=True).click()
        take={'name':'follow.json','mimeType':'application/json','buffer':data}
        p.set_input_files('[data-perf=recording]',take)
        names='[data-perf=channels]'
        p.wait_for_function("document.querySelector('[data-perf=channels]').value.includes('yaw')")
        self.assertEqual(p.input_value(names),', '.join(ids))
        p.fill(names,'yaw')
        p.set_input_files('[data-perf=recording]',take)
        p.wait_for_function("document.querySelector('[aria-label=烘焙统计]').textContent.includes('保留手选')")
        self.assertEqual(p.input_value(names),'yaw')
        p.get_by_text('从文件选择轨道',exact=True).click()
        self.assertEqual(p.input_value(names),', '.join(ids))
        original=p.evaluate('studio.snapshot().animation.duration')
        start=original-.1
        p.get_by_label('烘焙起点（秒）').fill(str(start))
        p.get_by_label('自动添加覆盖层，使用录制姿态').check()
        p.get_by_label('覆盖层过长时延长主轴，保留整段录制').check()
        p.get_by_text('试放烘焙结果',exact=True).click()
        self.assertIn('键',p.get_by_label('烘焙统计').text_content())
        self.assertEqual(p.evaluate('studio.snapshot().revision'),initial)
        p.click('[data-perf=reduce]')
        take=p.evaluate('studio.snapshot().animation.clips.at(-1)')
        self.assertEqual(take['id'],'capture')
        self.assertEqual(list(take['tracks']),ids)
        self.assertAlmostEqual(take['duration'],seconds)
        self.assertEqual(take['tracks']['yaw'][0][1],frames[0]['pose']['yaw'])
        self.assertAlmostEqual(p.evaluate('studio.snapshot().animation.duration'),start+seconds)
        self.assertAlmostEqual(p.evaluate('studio.snapshot().animation.layers.at(-1).end'),start+seconds)
        p.evaluate("t=>studio.seek(t)",start+seconds)
        self.assertAlmostEqual(p.evaluate('studio.observe().pose.yaw'),frames[-1]['pose']['yaw'])

        middle=start+seconds/2
        patch={'from':start+seconds*.25,'to':start+seconds*.75,'values':{'yaw':.25}}
        request={'performance':{'repair':patch},'expect':[{'at':middle,'values':patch['values']}]}
        self.assertEqual(p.evaluate('r=>studio.ai.preview(r).verified',request),1)
        self.assertEqual(p.evaluate('studio.snapshot().animation.clips.at(-1)'),take)
        p.evaluate('r=>studio.ai.apply(r)',request)
        self.assertAlmostEqual(p.evaluate("t=>studio.ai.sample({times:[t],params:['yaw']}).rows[0][1]",middle),.25)
        self.assertEqual(p.evaluate('studio.snapshot().animation.clips.at(-2)'),take)
        p.click('#undo')
        self.assertEqual(p.evaluate('studio.snapshot().animation.clips.at(-1)'),take)
        p.click('#undo')
        self.assertAlmostEqual(p.evaluate('studio.snapshot().animation.duration'),original)
        self.assertFalse(p.evaluate("studio.snapshot().animation.clips.some(c=>c.id==='capture')"))
        p.get_by_text('清除录制文件',exact=True).click()
        self.assertEqual(p.input_value(names),'')

    def test_optional_tracking_notes(self):
        p=self.page
        sockets=[]
        p.route_web_socket('**/*',lambda ws:sockets.append(ws))
        self.load()
        self.assertFalse(p.is_checked('#recordTracking'))
        p.select_option('#recordScope','follow')
        p.check('#recordTracking')
        p.click('#connect')
        await_signal(p,"streamStudio.stats().connections===1&&document.querySelector('#signal').textContent==='等待信号'")
        p.click('#record')
        self.assertTrue(p.is_disabled('#recordTracking'))
        await_signal(p,"parseInt(document.querySelector('#takeStatus').textContent.split('·')[1])>2")
        sockets[0].send(json.dumps(dict(yaw=12,blink=.4)))
        await_signal(p,'streamStudio.stats().tracked>0')
        frame=p.evaluate('streamStudio.stats().animationFrames')
        await_signal(p,f"streamStudio.stats().animationFrames>{frame+5}&&document.querySelector('#signal').textContent==='等待信号'")
        tracked=p.evaluate('streamStudio.stats().tracked')
        sockets[0].send(json.dumps(dict(yaw=-8,blink=.1)))
        await_signal(p,f'streamStudio.stats().tracked>{tracked}')
        with p.expect_download() as download:
            p.click('#record')
        self.assertTrue(p.is_enabled('#recordTracking'))
        frames=json.loads(download.value.path().read_bytes())
        changes=[f['tracking'] for f in frames if 'tracking' in f]
        self.assertEqual(changes[:4],['waiting','tracked','missing','tracked'])
        self.assertTrue(all(set(f)<={'time','pose','tracking'} for f in frames))
        self.assertEqual(p.evaluate("streamStudio.stats().camera+'/'+streamStudio.stats().mic"),'off/off')

    def test_preset_and_readings(self):
        self.load()
        p=self.page
        p.click('#demo')
        p.click('#channels summary')
        await_signal(p,"Math.abs(Number(document.querySelector('[data-reading=yaw]').textContent))>.01")
        p.select_option('[data-channel=mouth]','')
        p.uncheck('#mirror')
        p.evaluate("document.querySelector('#smooth').value=130")
        with p.expect_download() as d:
            p.click('#saveMap')
        config=json.loads(d.value.path().read_bytes())
        self.assertEqual(set(config),{'format','map','mirror','smoothMs','gain'})
        self.assertEqual(config['map']['mouth'],'')
        p.click('#reset')
        p.check('#mirror')
        self.assertEqual(p.input_value('[data-channel=mouth]'),'open')
        p.set_input_files('#presetFile',d.value.path())
        await_signal(p,"document.querySelector('#note').textContent.includes('已读取')")
        self.assertFalse(p.is_checked('#mirror'))
        self.assertEqual(p.inner_text('#delay'),'130 ms')
        self.assertEqual(p.input_value('[data-channel=mouth]'),'')
        config['map']['yaw']='missing'
        config['mirror']=True
        p.set_input_files('#presetFile',{'name':'bad.json','mimeType':'application/json',
                                          'buffer':json.dumps(config).encode()})
        await_signal(p,"document.querySelector('#note').textContent.includes('保留原设置')")
        self.assertFalse(p.is_checked('#mirror'))
        self.assertEqual(p.input_value('[data-channel=yaw]'),'yaw')
        self.assertEqual(p.evaluate('streamStudio.stats().camera'),'off')

    def test_multi_target_routes_and_profile(self):
        self.load()
        p=self.page
        p.set_viewport_size({'width':375,'height':790})
        p.click('#channels summary')
        p.select_option('[data-channel=smile]','')
        p.click('#response summary')
        p.select_option('#sourceKey','mouth')
        p.select_option('#targetKey','joy')
        p.click('#reverseRoute')
        p.click('#applyRoute')
        self.assertTrue(p.locator('[data-channel=smile] option[value=joy]').evaluate('o=>o.disabled'))
        self.assertFalse(p.is_visible('#outputMid'))
        p.select_option('#sourceKey','yaw')
        self.assertTrue(p.is_visible('#outputMid'))
        p.fill('#inputLow','0')
        p.click('#applyRoute')
        self.assertIn('跨过零点',p.inner_text('#note'))
        p.fill('#inputLow','-0.6')
        p.fill('#outputMid','0.12')
        p.click('#applyRoute')
        self.assertEqual(p.locator('#activeLinks button').count(),2)
        p.click('#activeLinks [data-target=joy]')
        p.click('#demo')
        await_signal(p,"Number.isFinite(Number(document.querySelector('#targetRead').textContent))")
        self.assertTrue(p.evaluate("['aside','#response'].every(s=>{const e=document.querySelector(s);return e.scrollWidth<=e.clientWidth+1})"))
        p.click('#record')
        p.wait_for_timeout(520)
        with p.expect_download() as frames:
            p.click('#record')
        take=json.loads(frames.value.path().read_bytes())
        self.assertGreater(len(take),4)
        for frame in take:
            self.assertAlmostEqual(frame['pose']['open']+frame['pose']['joy'],1)
        with p.expect_download() as d:
            p.click('#saveMap')
        data=json.loads(d.value.path().read_bytes())
        self.assertEqual(data['format'],'svg-live2d.stream/v2')
        self.assertEqual(len(data['links']),2)
        p.click('#clearRoute')
        self.assertFalse(p.locator('[data-channel=smile] option[value=joy]').evaluate('o=>o.disabled'))
        p.click('#reset')
        p.set_input_files('#presetFile',d.value.path())
        await_signal(p,"document.querySelectorAll('#activeLinks button').length===2")
        data['links'][0]['target']='pitch'
        p.set_input_files('#presetFile',{'name':'invalid.json','mimeType':'application/json',
                                       'buffer':json.dumps(data).encode()})
        await_signal(p,"document.querySelector('#note').textContent.includes('保留原设置')")
        self.assertEqual(p.locator('#activeLinks button').count(),2)
        p.click('#stop')
        script="""import {fox} from './example-fox.mjs';import {exportStream} from './stream-export.mjs';
        exportStream(fox(),process.argv[1],null,process.argv[2]);"""
        configured=self.folder/'configured.html'
        subprocess.run(['node','--input-type=module','-e',script,configured,d.value.path()],cwd=HERE,check=True)
        p.goto(configured.as_uri()+'?output=1')
        await_signal(p,'window.streamStudio?.stats().animationFrames>2')
        self.assertEqual(p.locator('#activeLinks button').count(),2)
        self.assertEqual(p.input_value('#outputMid'),'0.12')
        self.assertFalse(p.is_visible('aside'))
        state=p.evaluate('streamStudio.stats()')
        self.assertEqual((state['mic'],state['camera'],state['link']),('off','off','off'))

    def test_mic_stop_and_reopen(self):
        self.load('?renderer=svg')
        p=self.page
        p.click('#mic')
        await_signal(p,'streamStudio.stats().micReads>4')
        p.click('#mic')
        n=p.evaluate('streamStudio.stats().micReads')
        p.wait_for_timeout(200)
        self.assertEqual(p.evaluate('streamStudio.stats().micReads'),n)
        p.click('#mic')
        await_signal(p,f'streamStudio.stats().micReads>{n+4}')
        self.assertEqual(p.evaluate('streamStudio.stats().renderer'),'SVG')
        p.click('#stop')

    def test_transparent(self):
        self.load('?output=1')
        p=self.page
        self.assertFalse(p.is_visible('aside'))
        self.assertFalse(p.is_visible('header'))
        self.assertEqual(p.evaluate("getComputedStyle(document.body).backgroundColor"),'rgba(0, 0, 0, 0)')
        state=p.evaluate('streamStudio.stats()')
        self.assertEqual((state['mic'],state['camera'],state['link']),('off','off','off'))


if __name__=='__main__':
    unittest.main()
