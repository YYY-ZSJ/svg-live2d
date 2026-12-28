"""Indexed Spine atlas pages, linked frame editing and a fresh ZIP import."""
import base64
import io
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image
from observe import HERE,browser_for,sync_playwright
from test_interop_links_browser import start_editor


def indexed_atlas(root):
    files,sections=[],[]
    for page,indices in enumerate([[3,2,0],[5,4]],1):
        png=root/f'stack{page}.png'
        image=Image.new('RGBA',(80,40*len(indices)))
        section=[png.name,f'size: 80,{image.height}']
        for row,n in enumerate(indices):
            image.paste((40*n,150-n,110,255),(0,40*row,80,40*(row+1)))
            section+=['spark' if n else 'other',f'bounds: 0,{40*row},80,40',f'index: {n if n else -1}']
        image.save(png)
        files.append(png)
        sections.append('\n'.join(section))
    atlas=root/'stack.atlas'
    atlas.write_text('\n\n'.join(sections),encoding='utf8')
    return [atlas,*files]


def playback(p):
    return p.evaluate("""()=>{const slot=studio.snapshot().rig.slots[0];return Array.from({length:181},(_,i)=>{
        const t=i/120,pose=studio.seek(t).pose;
        const r=studio.preview(pose,{time:t,animation:true,inspectGeometry:true}).modeling;
        const name=r.slots.sleeve;
        return [name,r.meshes[slot.choices[name]]?.surfaceMap.svg??null];
    })}""")


class IndexedAtlas(unittest.TestCase):
    def test_sequence(self):
        script="""import {sequenceFixture} from './test_interop_sequence_fixture.mjs';
        console.log(JSON.stringify(sequenceFixture().data))"""
        with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(temp)
            p,_=start_editor(browser,root)
            source=root/'sequence.json'
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
            p.get_by_label('外部 JSON 文件').set_input_files(source)
            p.get_by_label('外部格式映射选项').fill('{"origin":[50,70],"animation":"loop","atlasSize":96}')
            textures=p.get_by_label('Spine 本机贴图')
            textures.set_input_files(indexed_atlas(root))
            load=p.get_by_role('button',name='导入到工程')
            p.get_by_role('button',name='检查可转换内容').click()
            p.get_by_text('展开为插槽选项',exact=False).first.wait_for()
            self.assertEqual(p.evaluate('studio.snapshot().revision'),0)
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===3')
            resources=p.evaluate('studio.snapshot().resources')
            for n in range(2,6):
                data=resources[f'spine.spark0{n}.png']['data']
                with Image.open(io.BytesIO(base64.b64decode(data))) as image:
                    self.assertEqual(image.convert('RGBA').getpixel((9,4)),(40*n,150-n,110,255))
            before=playback(p)
            self.assertEqual([before[i][0] for i in [0,30,45,75,135,180]],['band','band04','other','band','band','band05'])
            self.assertTrue(before[120][0].startswith('SpineEmpty.'))
            with p.expect_download() as dl:
                p.get_by_role('button',name='导出 Spine 原动作与贴图 ZIP').click()
            with zipfile.ZipFile(dl.value.path()) as z:
                pages=[f for f in z.namelist() if f.startswith('images/atlas-')]
                self.assertEqual(len(pages),3)
                for file in ['skeleton.json','skeleton.atlas',*pages]:
                    (root/Path(file).name).write_bytes(z.read(file))
            p.locator('#undo').click()
            self.assertFalse(p.evaluate("Object.keys(studio.snapshot().resources??{}).length"))
            p.get_by_label('外部 JSON 文件').set_input_files(root/'skeleton.json')
            textures.set_input_files([root/'skeleton.atlas',*[root/Path(s).name for s in pages]])
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===3')
            self.assertEqual(playback(p),before)
