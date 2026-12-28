"""三张独立 PNG 导入到链接衣装，重打图集并从独立包重建。"""
import base64
import json
import math
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

from observe import HERE,browser_for,open_page,pack,sync_playwright


def start_editor(browser,root):
    source="""import {linkedFixture} from './test_interop_mesh_fixture.mjs';
    const f=linkedFixture();f.model.source.svg=f.model.source.svg.slice(0,2);console.log(JSON.stringify(f));"""
    fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],cwd=HERE))
    start,entry,data=root/'input.json',root/'work.html',root/'source.json'
    start.write_text(json.dumps(fixture['model']),encoding='utf8')
    data.write_text(json.dumps(fixture['data']),encoding='utf8')
    pack(start,entry,'editor')
    p=open_page(browser,entry,(1370,900),False)
    p.context.set_offline(True)
    p.set_default_timeout(9000)
    p.get_by_text('外部格式交换',exact=True).click()
    p.get_by_label('交换格式').select_option('spine-4.2')
    p.get_by_label('外部 JSON 文件').set_input_files(data)
    p.get_by_label('外部格式映射选项').fill('{"origin":[50,70],"animation":"swing"}')
    return p,fixture['data']


def png(p,root,name,color):
    data=p.evaluate("""([n,c])=>{
      const a=document.createElement('canvas');a.width=n;a.height=n/2;
      const g=a.getContext('2d');g.fillStyle=c;g.fillRect(0,0,n,n/2);
      g.fillStyle='#ffffee';g.fillRect(0,0,n/2,n/4);
      return a.toDataURL().split(',')[1];
    }""",[160 if name=='gold' else 80,color])
    file=root/(name+'.png')
    file.write_bytes(base64.b64decode(data))
    return file


def poses(p):
    return p.evaluate("""()=>{
      const rig=studio.snapshot().rig;
      const names=[...rig.skins,...rig.meshLinks].map(a=>a.target);
      return Array.from({length:61},(_,i)=>{
        const time=i/60,pose=studio.seek(time).pose;
        const r=studio.preview(pose,{time,animation:true,inspectGeometry:true}).modeling;
        return names.map(n=>r.meshes[n].surfaceMap.svg);
      });
    }""")


class LinkedExchange(unittest.TestCase):
    def test_png_zip_and_reopen(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            p,data=start_editor(browser,root)
            inputs=[png(p,root,name,color) for name,color in [('blue','#2976ae'),('gold','#eb9432'),('jade','#029f85')]]
            upload=p.get_by_label('Spine 本机贴图')
            upload.set_input_files(inputs)
            load=p.get_by_role('button',name='导入到工程')
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===2')
            original=poses(p)
            peak=0
            for blue,gold,jade in original:
                for a,b,c in zip(blue,gold,jade,strict=True):
                    self.assertLess(math.dist(a,c),.0001)
                    peak=max(peak,math.dist(a,b))
            self.assertGreater(peak,4)
            with p.expect_download() as dl:
                p.get_by_role('button',name='导出 Spine 原动作与贴图 ZIP').click()
            with zipfile.ZipFile(dl.value.path()) as z:
                self.assertIsNone(z.testzip())
                self.assertEqual(json.loads(z.read('skeleton.json'))['skins'],data['skins'])
                self.assertEqual(json.loads(z.read('exchange-report.json'))['links'],2)
                self.assertEqual(z.read('uv-preview.html').count(b'<path '),6)
                for name in ('skeleton.json','skeleton.atlas','images/atlas-1.png'):
                    (root/Path(name).name).write_bytes(z.read(name))
            p.locator('#undo').click()
            p.get_by_label('外部 JSON 文件').set_input_files(root/'skeleton.json')
            upload.set_input_files([root/'skeleton.atlas',root/'atlas-1.png'])
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===2')
            reopened=poses(p)
            for f,g in zip(original,reopened,strict=True):
                for src,dst in zip(f,g,strict=True):
                    for a,b in zip(src,dst,strict=True):
                        self.assertLess(math.dist(a,b),.0001)

            panel=p.locator('details').filter(has=p.get_by_label('建模类别')).first
            panel.locator('summary').first.click()
            for link in p.evaluate("studio.snapshot().rig.meshLinks"):
                panel.get_by_label('建模类别').select_option('meshLink')
                panel.get_by_label('建模条目').select_option(link['id'])
                panel.get_by_role('button',name='解除链接并复制蒙皮').click()
                self.assertEqual(panel.get_by_label('建模类别').input_value(),'skin')
                self.assertEqual(panel.get_by_label('建模条目').input_value(),link['id'])
            detached=poses(p)
            self.assertEqual(p.evaluate("studio.snapshot().rig.skins.length"),3)
            for before,after in zip(reopened,detached,strict=True):
                for src,dst in zip(before,after,strict=True):
                    for a,b in zip(src,dst,strict=True):
                        self.assertLess(math.dist(a,b),.0001)
            with p.expect_download() as dl:
                p.get_by_role('button',name='导出 Spine 原动作与贴图 ZIP').click()
            with zipfile.ZipFile(dl.value.path()) as z:
                self.assertEqual(json.loads(z.read('exchange-report.json'))['links'],0)
                exported=json.loads(z.read('skeleton.json'))
                self.assertEqual(len(exported['animations']['swing']['attachments']),3)
                for layer in exported['skins']:
                    mesh=layer['attachments']['sleeve']['band']
                    self.assertNotIn('parent',mesh)
                    self.assertEqual(len(mesh['uvs']),8)
            for i in (1,2):
                p.locator('#undo').click()
                self.assertEqual(p.evaluate("studio.snapshot().rig.meshLinks.length"),i)
