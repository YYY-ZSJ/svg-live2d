"""离线界面导入、编辑单独一根骨的网格修正、导出和回退。"""
import json
import base64
import zipfile
from pathlib import Path
import subprocess
import tempfile
import unittest
from observe import HERE,browser_for,open_page,pack,sync_playwright


class MeshExchange(unittest.TestCase):
    def test_png_and_rotated_atlas(self):
        script="""import {meshFixture} from './test_interop_mesh_fixture.mjs';console.log(JSON.stringify(meshFixture()))"""
        fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
        model=fixture['model'];model['source']['svg']=model['source']['svg'][:2]
        fixture['data']['slots'].insert(0,{'name':'cutter','bone':'base','attachment':'edge'})
        fixture['data']['skins'][0]['attachments']['cutter']={'edge':{
            'type':'clipping','end':'sleeve','vertexCount':4,'vertices':[0,20,80,20,80,-20,0,-20]}}
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            start,html,source=root/'input.json',root/'work.html',root/'arm.json'
            start.write_text(json.dumps(model),encoding='utf8')
            source.write_text(json.dumps(fixture['data']),encoding='utf8')
            pack(start,html,'editor')
            p=open_page(browser,html,(1390,930),False)
            p.set_default_timeout(7500)
            rgba=p.evaluate("""()=>{
              const c=document.createElement('canvas');c.width=120;c.height=80;
              const g=c.getContext('2d');
              g.fillStyle='#5bb044';g.fillRect(0,0,36,78);
              g.fillStyle='#f58a20';g.fillRect(0,70,36,8);
              g.fillStyle='#854466';g.fillRect(40,0,80,40);
              return c.toDataURL('image/png').split(',')[1];
            }""")
            png=root/'atlas.png';png.write_bytes(base64.b64decode(rgba))
            atlas=root/'guide.atlas'
            atlas.write_text('atlas.png\nsize: 120,80\npma: false\nblue\nbounds: 0,0,78,36\nrotate: 90\noffsets: 1,2,80,40\ngold\nbounds: 40,0,80,40\n',encoding='utf8')
            p.get_by_text('外部格式交换',exact=True).click()
            p.get_by_label('交换格式').select_option('spine-4.2')
            p.get_by_label('外部 JSON 文件').set_input_files(source)
            p.get_by_label('外部格式映射选项').fill('{"origin":[50,70]}')
            p.get_by_label('Spine 本机贴图').set_input_files([atlas,png])
            p.get_by_role('button',name='检查可转换内容').click()
            p.wait_for_function("document.body.innerText.includes('deforms')")
            self.assertEqual(p.evaluate("studio.snapshot().source.svg.length"),2)
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function('studio.snapshot().revision===1')
            result=p.evaluate("""async ()=>{
              const m=studio.snapshot(),c=document.createElement('canvas'),ctx=c.getContext('2d');
              const img=new Image();img.src='data:image/png;base64,'+m.resources['spine.blue.png'].data;await img.decode();ctx.drawImage(img,0,0);
              const pixel=x=>[...ctx.getImageData(x,9,1,1).data];
              return [Object.keys(m.resources).length,m.rig.skins.length,m.rig.outfits.length,pixel(0),pixel(3),pixel(74)];
            }""")
            self.assertEqual(result,[2,2,1,[0,0,0,0],[245,138,32,255],[91,176,68,255]])
            with p.expect_download() as download:
                p.get_by_role('button',name='导出外部 JSON').click()
            saved=json.loads(download.value.path().read_bytes())
            self.assertEqual(saved['skins'],fixture['data']['skins'])
            with p.expect_download() as bundle:
                p.get_by_role('button',name='导出 Spine 原动作与贴图 ZIP').click()
            with zipfile.ZipFile(bundle.value.path()) as archive:
                self.assertIsNone(archive.testzip())
                skeleton=json.loads(archive.read('skeleton.json'))
                self.assertEqual(skeleton['skins'],saved['skins'])
                self.assertEqual(skeleton['animations'],saved['animations'])
                self.assertEqual(json.loads(archive.read('exchange-report.json'))['losses'],[])
                self.assertIn('blue',archive.read('skeleton.atlas').decode())
                self.assertNotIn('edge',archive.read('skeleton.atlas').decode())
                self.assertNotIn('sources/edge.png',archive.namelist())
                self.assertIn('sources/gold.png',archive.namelist())
                self.assertIn('images/atlas-1.png',archive.namelist())
                self.assertIn('uv-preview.html',archive.namelist())
                (root/'skeleton.atlas').write_bytes(archive.read('skeleton.atlas'))
                (root/'atlas-1.png').write_bytes(archive.read('images/atlas-1.png'))
            p.locator('#undo').click()
            self.assertEqual(p.evaluate('studio.snapshot().source.svg.length'),2)
            self.assertFalse(p.evaluate("Object.keys(studio.snapshot().resources??{}).length"))
            p.get_by_label('Spine 本机贴图').set_input_files([root/'skeleton.atlas',root/'atlas-1.png'])
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function('studio.snapshot().rig.skins?.length===2')
            p.locator('#undo').click()
            images=[]
            for name in ('blue','gold'):
                path=root/(name+'.png')
                path.write_bytes(png.read_bytes());images.append(path)
            p.get_by_label('Spine 本机贴图').set_input_files(images)
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function('studio.snapshot().rig.skins?.length===2')
            self.assertEqual(p.evaluate('studio.snapshot().source.svg.slice(2).map(n=>n[0]).sort()'),['g','image','image'])
            self.assertEqual(p.evaluate("studio.snapshot().rig.attachments.map(a=>a.kind)"),['bounds','clip'])
            self.assertEqual(p.evaluate("studio.snapshot().rig.attachments[1].endSlot"),'sleeve')

    def test_mesh_key(self):
        script="""import {meshFixture} from './test_interop_mesh_fixture.mjs';console.log(JSON.stringify(meshFixture()))"""
        fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            start,html,source=root/'input.json',root/'work.html',root/'arm.json'
            start.write_text(json.dumps(fixture['model']),encoding='utf8')
            source.write_text(json.dumps(fixture['data']),encoding='utf8')
            pack(start,html,'editor')
            page=open_page(browser,html,(1390,930),False)
            page.set_default_timeout(7000)
            page.get_by_text('外部格式交换',exact=True).click()
            page.get_by_label('交换格式').select_option('spine-4.2')
            page.get_by_label('外部 JSON 文件').set_input_files(source)
            page.get_by_label('外部格式映射选项').fill(json.dumps({**fixture['options'],'animation':'swing'}))
            page.get_by_role('button',name='检查可转换内容').click()
            page.wait_for_function("document.body.innerText.includes('deforms')")
            self.assertEqual(page.evaluate('studio.snapshot().revision'),0)
            page.get_by_role('button',name='导入到工程').click()
            page.wait_for_function('studio.snapshot().revision===1')
            page.evaluate('studio.seek(.4)')
            def prop(name):
                return page.locator(f'[data-prop="{name}"]')
            page.get_by_text('骨、附件与绘序属性帧',exact=True).click()
            prop('track').select_option(index=1)
            prop('key').select_option('0.4')
            prop('vertex').select_option('2')
            prop('influence').select_option('arm')
            self.assertEqual(float(prop('dy').input_value()),2.5)
            prop('dy').fill('5.5')
            prop('write').click()
            page.wait_for_function('studio.snapshot().revision===2')
            get="studio.snapshot().animation.propertyTracks[0].keys[1][1][2]"
            self.assertEqual(page.evaluate(get),[1,2.5,{'base':[1,-2.5],'arm':[-1,5.5]}])
            with page.expect_download() as download:
                page.get_by_role('button',name='导出外部 JSON').click()
            data=json.loads(download.value.path().read_bytes())
            deform=data['animations']['swing']['attachments']['default']['sleeve']['band']['deform'][1]
            self.assertEqual(deform['vertices'],[4,0,0,-16])
            self.assertEqual(data['skins'],fixture['data']['skins'])
            page.locator('#undo').click()
            self.assertEqual(page.evaluate(get)[2]['arm'][1],2.5)
            page.locator('#undo').click()
            self.assertFalse(page.evaluate('studio.snapshot().rig.skins?.length'))


if __name__=='__main__':
    unittest.main()
