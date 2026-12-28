"""Check low-opacity samples by decoding the PNG bytes outside the browser."""
import base64
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from observe import browser_for,sync_playwright
from test_interop_links_browser import start_editor


def texture_pages(root,pma):
    atlas=root/'sleeves.atlas'
    pages,entries,expected=[],[],{}
    for name,turn,width in [('blue',1,80),('gold',2,160),('jade',3,80)]:
        height=width//2
        w,h=width-8,height-7
        y,x=np.indices((h,w))
        a=(x+23*y)%256
        rgb=np.stack([(3*x+7*y)%256,(x*7+20)%256,(y*13+x*5)%256],axis=2)
        if pma:
            rgb=(rgb*a[:,:,None]+127)//255
        rgba=np.dstack((rgb,a)).astype(np.uint8)
        rotated=np.rot90(rgba,turn)
        padded=np.pad(rotated,((3,1),(5,2),(0,0)))
        page=root/(name+'-page.png')
        Image.fromarray(padded).save(page)
        pages.append(page)
        entries.append(f'{page.name}\nsize: {padded.shape[1]},{padded.shape[0]}\npma: {str(pma).lower()}\n'
                       f'{name}\nbounds: 5,3,{w},{h}\nrotate: {turn*90}\noffsets: 3,3,{width},{height}\n')
        if pma:
            alpha=np.maximum(a[:,:,None],1)
            rgba[:,:,:3]=(255*rgb+alpha//2)//alpha
        expected[name]=np.pad(rgba,((4,3),(3,5),(0,0)))
    atlas.write_text('\n'.join(entries),encoding='utf8')
    return [atlas,*pages],expected


def compare(page,expected):
    entries=page.evaluate('studio.snapshot().resources')
    errors=[]
    for name,rgba in expected.items():
        data=base64.b64decode(entries['spine.'+name+'.png']['data'])
        with Image.open(io.BytesIO(data)) as image:
            result=np.asarray(image.convert('RGBA'),dtype=int)
        np.testing.assert_array_equal(result[:,:,3],rgba[:,:,3])
        errors.append(np.abs(result[:,:,:3]-rgba[:,:,:3]).max(axis=2).ravel())
    deltas=np.concatenate(errors)
    return dict(pixels=int(deltas.size),changed=int(np.count_nonzero(deltas)),peak=int(deltas.max()))


class AtlasAlpha(unittest.TestCase):
    def test_rotated_cropped_pages(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            p,_=start_editor(browser,root)
            upload=p.get_by_label('Spine 本机贴图')
            load=p.get_by_role('button',name='导入到工程')
            reports={}
            for pma in [False,True]:
                files,expected=texture_pages(root,pma)
                p.get_by_label('外部格式映射选项').fill(json.dumps({'origin':[50,70],'pma':pma}))
                upload.set_input_files(files)
                load.click()
                p.wait_for_function('studio.snapshot().rig.meshLinks?.length===2')
                reports['pma' if pma else 'straight']=compare(p,expected)
                if not pma:
                    p.locator('#undo').click()
            with p.expect_download() as dl:
                p.get_by_role('button',name='导出 Spine 原动作与贴图 ZIP').click()
            with zipfile.ZipFile(dl.value.path()) as z:
                self.assertTrue(json.loads(z.read('exchange-report.json'))['atlas']['pma'])
                for file in ('skeleton.json','skeleton.atlas','images/atlas-1.png'):
                    (root/Path(file).name).write_bytes(z.read(file))
            p.locator('#undo').click()
            p.get_by_label('外部 JSON 文件').set_input_files(root/'skeleton.json')
            upload.set_input_files([root/'skeleton.atlas',root/'atlas-1.png'])
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===2')
            reports['repackedPma']=compare(p,expected)
            print(browser.version,json.dumps(reports))
            for report in reports.values():
                self.assertEqual(report['changed'],0)

            # A browser without native-frame access must still load and disclose the approximation.
            p.locator('#undo').click()
            p.evaluate("Object.defineProperty(window,'VideoFrame',{value:undefined})")
            load.click()
            p.wait_for_function('studio.snapshot().rig.meshLinks?.length===2')
            p.get_by_text("低透明度像素可能有颜色偏差",exact=False).first.wait_for()
            self.assertEqual(compare(p,expected)['pixels'],reports['pma']['pixels'])
