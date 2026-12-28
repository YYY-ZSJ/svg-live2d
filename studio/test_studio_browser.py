"""真实浏览器复核源稿、跨轨、修形、撤销重开和多实例。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright


class StudioBrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.tmp.name)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)
        src = """import {modelingFixture} from './test_modeling_fixture.mjs';
        const m=modelingFixture();m.animation.tracks={};
        m.rig.attachments=[{id:'tip',kind:'point',bone:'lower',point:[49,0],when:{slot:'wardrobe',choice:'navy'}},
            {id:'head',kind:'bounds',bone:'upper',points:[[-4,-4],[4,-4],[4,4],[-4,4]]}];
        console.log(JSON.stringify(m));"""
        cls.file = cls.folder / 'fixture.json'
        cls.file.write_bytes(subprocess.check_output(['node', '--input-type=module', '-e', src], cwd=HERE))
        cls.editor = cls.folder / 'editor.html'
        pack(cls.file, cls.editor, 'editor')

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def test_reimport_and_ghost_frames(self):
        p = open_page(self.browser, self.editor, (1280, 800), False)
        p.set_default_timeout(4500)
        source = p.evaluate("studio.snapshot().source.svg")
        def svg_text(node):
            name, attrs, *children = node
            props = ' '.join(f'{k}="{v}"' for k, v in attrs.items())
            return f'<{name} {props}>' + ''.join(map(svg_text, children)) + f'</{name}>'
        xml = svg_text(source).replace('id="sleeve"', 'id="sleeve2"').replace('#dc8a69', '#00aa66')
        xml = xml.replace('</svg>', '<path id="pin" d="M0 1 L2 3"/></svg>')
        poses = """()=>Array.from({length:73},(_,i)=>studio.seek(i/24).modeling.bones)"""
        before = p.evaluate(poses)
        sheet = p.get_by_text('更新分层 SVG · 保留绑定', exact=True).locator('..')
        sheet.locator('summary').click()
        large = xml.replace('width="103"', 'width="151"')
        self.assertNotEqual(xml, large)
        sheet.locator('input[type=file]').set_input_files(dict(name='wide.svg', mimeType='image/svg+xml', buffer=large.encode()))
        sheet.locator('textarea').fill('sleeve2=sleeve')
        sheet.locator('[data-preview]').click()
        sheet.locator('[data-apply]:enabled').wait_for()
        self.assertIn('sleeve · 轮廓越过网格', sheet.locator('pre').inner_text())
        sheet.locator('[data-restore]').click()
        self.assertEqual(source, p.evaluate('studio.snapshot().source.svg'))
        sheet.locator('input[type=file]').set_input_files(dict(name='new.svg', mimeType='image/svg+xml', buffer=xml.encode()))
        sheet.locator('textarea').fill('sleeve2=sleeve')
        sheet.locator('[data-preview]').click()
        sheet.locator('[data-apply]:enabled').wait_for()
        self.assertNotIn('轮廓越过网格', sheet.locator('pre').inner_text())
        sheet.locator('[data-apply]').click()
        self.assertIn('pin', p.evaluate('JSON.stringify(studio.snapshot().source.svg)'))
        self.assertEqual(p.evaluate(poses), before)
        p.click('#undo')
        self.assertEqual(p.evaluate('studio.snapshot().source.svg'), source)
        p.evaluate('studio.seek(.5)')
        panel = p.get_by_text('洋葱皮、骨端轨迹与声音对帧', exact=True).locator('..')
        panel.locator(':scope > summary').click()
        panel.locator('[data-part]').fill('hand')
        panel.locator('[data-bone]').select_option('lower')
        image = """async()=>{const png=await studio.exportMedia({format:'png',width:400,height:240,time:.5});
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await png.arrayBuffer()))]}"""
        baseline = p.evaluate(image)
        panel.locator('[data-ghost]').click()
        self.assertEqual(p.locator('[data-onion] > div').count(), 4)
        self.assertEqual(p.locator('[data-onion] > svg circle').count(), 5)
        self.assertEqual(p.evaluate(image), baseline)
        panel.locator('[data-clear]').click()
        self.assertEqual(p.locator('[data-onion]').count(), 0)
        p.close()

    def test_boot_travel_and_stereo_transient(self):
        data = """import {scout} from './example-scout.mjs';
        import {stereoPcm} from './export-wave.mjs';
        import {voiceTakeCommand} from './performance-clips.mjs';
        import {documentSession} from './model.mjs';
        const m=scout(),s=documentSession(m);
        s.dispatch({op:'param.set',id:'sound',value:{min:0,max:1,default:0}});
        for(const sign of [-1,1]){
          const a=new Float32Array(48000);a[2*12000]=.9*sign;a[2*19209]=.24;
          const data=Buffer.from(stereoPcm(a)).toString('base64'),id=sign>0?'right':'left';
          s.dispatch(voiceTakeCommand(m,{id,uri:id+'.wav',parameter:'sound',data}));
        }
        s.dispatch({op:'motion-event',id:'step',time:.3});console.log(JSON.stringify(m));"""
        model = self.folder / 'walk.json'
        model.write_bytes(subprocess.check_output(['node', '--input-type=module', '-e', data], cwd=HERE))
        target = self.folder / 'walk.html'
        pack(model, target, 'editor')
        page = open_page(self.browser, target, (1366, 880), False)
        page.evaluate('studio.seek(.32)')
        panel = page.get_by_text('洋葱皮、骨端轨迹与声音对帧', exact=True).locator('..')
        panel.locator(':scope > summary').click()
        panel.locator('[data-bone]').select_option('front')
        panel.locator('[data-isolate]').check()
        panel.locator('[data-local-x]').fill('0')
        panel.locator('[data-local-y]').fill('60')
        panel.locator('[data-ghost]').click()
        self.assertIn('5 帧', panel.locator('[data-travel]').text_content())
        self.assertEqual(page.locator('[data-onion] #frontBoot:visible').count(), 4)
        self.assertEqual(page.locator('[data-onion] #rearBoot:visible').count(), 0)
        xs = page.locator('[data-onion] circle[cx][cy]').evaluate_all(
            "rows=>rows.filter(c=>c.closest('div[data-onion]')).map(c=>Number(c.getAttribute('cx')))")
        self.assertGreater(max(xs) - min(xs), 8)
        panel.locator('[data-peak]').click()
        page.wait_for_function("studio.snapshot().animation.events[0].time!==.3")
        self.assertAlmostEqual(page.evaluate('studio.snapshot().animation.events[0].time'), 19209/48000)
        page.click('#undo')
        self.assertEqual(page.evaluate('studio.snapshot().animation.events[0].time'), .3)
        page.close()

    def test_composite_opacity(self):
        p = open_page(self.browser, self.editor, (1280, 800), False)
        result = p.evaluate("""async()=>{
          const m=studio.snapshot();
          m.source.svg.push(['g',{id:'tufts'},['rect',{x:'0',y:'0',width:'20',height:'10',fill:'#000'}],
            ['rect',{x:'10',y:'0',width:'20',height:'10',fill:'#000'}]]);
          m.rig.composites=[{id:'hair',target:'tufts',mode:'multiply',alpha:.5}];
          studio.load(m);studio.seek(0);
          const file=await studio.exportMedia({format:'png',width:400,height:240,time:0});
          const img=await createImageBitmap(file),c=new OffscreenCanvas(400,240).getContext('2d');
          c.drawImage(img,0,0);
          return [10,30,50,70].map(x=>Array.from(c.getImageData(x,10,1,1).data));
        }""")
        self.assertEqual(result[0], result[1])
        self.assertEqual(result[1], result[2])
        self.assertAlmostEqual(result[0][0], result[3][0]*.5, delta=2)
        p.close()

    def test_contour_mesh(self):
        p = open_page(self.browser, self.editor, (1280, 800), False)
        panel = p.get_by_text('参数形状、骨骼与附件', exact=True).locator('..')
        panel.locator('summary').first.click()
        panel.get_by_label('建模类别').select_option('skin')
        panel.get_by_label('建模命令').fill(json.dumps({'op':'skin.set','value':{'id':'chest','target':'torso'}}))
        panel.get_by_text('自动权重的候选骨与范围', exact=True).click()
        panel.get_by_label('新蒙皮按透明轮廓建网').check()
        panel.get_by_role('button', name='按骨距计算权重').click()
        p.wait_for_function("studio.snapshot().rig.skins.some(s=>s.id==='chest')", timeout=4500)
        skin = p.evaluate("studio.snapshot().rig.skins.find(s=>s.id==='chest')")
        self.assertGreater(len(skin['mesh']['triangles']), 8)
        for row in skin['vertexWeights']:
            self.assertAlmostEqual(sum(row.values()), 1)
        p.click('#undo')
        self.assertFalse(p.evaluate("studio.snapshot().rig.skins.some(s=>s.id==='chest')"))
        p.close()

    def test_slot_clipping(self):
        p = open_page(self.browser, self.editor, (1280, 800), False)
        result = p.evaluate("""()=>{
          const m=studio.snapshot();
          m.source.svg[2].push(['clipPath',{id:'half',clipPathUnits:'objectBoundingBox'},['rect',{x:'0',y:'0',width:'.5',height:'1'}]]);
          m.rig.slots.push({id:'extra',active:'a',choices:{a:'teal',b:'red'}});
          m.rig.attachments.push({id:'cutover',kind:'clip',startSlot:'wardrobe',endSlot:'extra',resource:'half',inverse:true});
          studio.load(m);
          const svg=document.querySelector('#drawing>svg');
          return ['blue','gold','teal','red','fixed'].map(id=>!!svg.getElementById(id).style.mask);
        }""")
        self.assertEqual(result, [True, True, True, True, False])
        p.close()

    def test_save_and_play(self):
        p = open_page(self.browser, self.editor, (1280, 800), False)
        p.set_default_timeout(4500)
        p.evaluate("""()=>{studio.dispatch({op:'batch',commands:[
          {op:'motion-clip',id:'swing',duration:1,tracks:{turn:[[0,0],[1,20]]},events:[{id:'hit',time:.5,name:'hit'}]},
          {op:'motion-layer',id:'sword',clip:'swing',end:1},
          {op:'property-set',clip:'swing',id:'wrist',value:{kind:'bone',target:'lower',channel:'angle',keys:[[0,0],[.5,25],[1,0]]}},
          {op:'material-set',owner:'clip',clip:'swing',id:'flash',value:{target:'gold',keys:[{at:.5,alpha:.7},{at:1,alpha:1}]}}
        ]})}""")
        p.get_by_text('跨轨关键帧与曲线', exact=True).click()
        sheet = p.get_by_text('跨轨关键帧与曲线', exact=True).locator('..')
        sheet.locator('[data-clip]').select_option('swing')
        sheet.locator('[data-end]').fill('16')
        sheet.locator('[data-resize]').check()
        sheet.locator('[data-run]').click()
        self.assertEqual(p.evaluate('studio.snapshot().animation.clips[0].duration'), 16/24)
        p.click('#undo')
        self.assertEqual(p.evaluate('studio.snapshot().animation.clips[0].duration'), 1)
        p.click('#redo')
        p.get_by_text('骨、附件与绘序属性帧', exact=True).click()
        def field(key):
            return p.locator(f'[data-prop="{key}"]')
        field('clip').select_option('swing')
        field('kind').select_option('deform')
        field('id').fill('sleeve-fix')
        field('vertex').select_option('7')
        field('time').fill('0.5')
        field('dy').fill('5')
        field('zero').fill('0.1')
        field('write').click()
        self.assertEqual(p.evaluate('studio.propertiesAt(.5).deforms.woven[7][1]'), 5)
        self.assertEqual(p.evaluate('studio.propertiesAt(.4).deforms.woven[7][1]'), 0)
        self.assertEqual(p.evaluate('studio.eventsBetween(0,1)[0].time'), 1/3)
        self.assertIsNone(p.evaluate('studio.propertiesAt(1.1).deforms.woven??null'))
        p.evaluate('studio.seek(.5)')
        with p.expect_download() as pending:
            p.click('#save')
        saved = self.folder / 'saved.json'
        pending.value.save_as(saved)
        player = self.folder / 'player.html'
        pack(saved, player, 'player')
        opened = open_page(self.browser, player, (1280, 800), False)
        for t in [0, 1/3, .4, .5, .6, 1.1]:
            js = """async t=>{
              studio.seek(t);
              const img=await studio.exportMedia({format:'png',width:400,height:240,time:t});
              return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await img.arrayBuffer()))];
            }"""
            self.assertEqual(p.evaluate(js, t), opened.evaluate(js, t))
        opened.close()
        p.close()

    def test_runtime_instances(self):
        sdk = self.folder / 'sdk'
        subprocess.run(['node', HERE / 'cli.mjs', 'sdk', self.file, sdk], check=True, stdout=subprocess.DEVNULL)
        p = self.browser.new_page()
        p.goto((sdk/'index.html').as_uri())
        p.wait_for_function('!!window.svgLive2D')
        p.click('#toggle')
        result = p.evaluate("""()=>{
          const {actors}=svgLive2D, count=document.querySelector('#count');
          window.released=[];
          for(let i=0;i<5;i++){
            for(const actor of actors)released.push(new WeakRef(actor.svg));
            count.value='10';count.dispatchEvent(new Event('change'));
          }
          const [a,b]=actors;a.input('tracking',{turn:15});a.update(.1);b.update(.1);
          const stage=document.querySelector('#stage');
          stage.style.transform='scale(-.75,.75)';
          const query=a.toScreen([25,50]),hit=a.hitTest(query),tip=a.attachment('tip',{screen:true});
          a.input('wardrobe',{wardrobe:1});a.update(.1);
          const gone=a.attachment('tip'),poses=actors.map(v=>v.observe().pose.turn);
          for(const actor of actors)actor.dispose();
          return {poses,hit,tip,gone,nodes:stage.childElementCount};
        }""")
        self.assertEqual(result['poses'], [15]+[0]*9)
        self.assertEqual(result['hit'], ['head'])
        self.assertAlmostEqual(abs(result['tip']['angle']), 165)
        self.assertIsNone(result['gone'])
        self.assertEqual(result['nodes'], 0)
        p.request_gc()
        self.assertEqual(p.evaluate("released.filter(r=>!!r.deref()).length"), 0)
        p.close()


if __name__ == '__main__':
    unittest.main()
