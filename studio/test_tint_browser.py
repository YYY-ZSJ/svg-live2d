"""插槽亮暗端点、透明边和颜色键，含独立播放器。"""
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_material_browser import asset
from test_export_media import pixels


def tone_scene(folder):
    source=folder/'tone.json'
    src="""import {blankProject} from './project-settings.mjs';
    const m=blankProject('线稿与火花',120,80);
    for(const k of ['one','two','three']){
      const group=['g',{id:k}];
      for(let i=0;i<3;i++)group.push(['rect',{x:String(10+i*34),y:'10',width:'34',height:'50',
          fill:['#000000','#808080','#ffffff'][i],opacity:i===1?'.5':'1'}]);
      m.source.svg.push(group);
    }
    m.rig.slots=[{id:'color',active:'a',choices:{a:'one',b:'two',c:'three'}}];
    console.log(JSON.stringify(m));"""
    source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
    return source


class TintTest(unittest.TestCase):
    def test_keys(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            source=tone_scene(folder)
            pack(source,folder/'index.html','editor')
            p=open_page(browser,folder/'index.html',(1340,870),False)
            p.set_default_timeout(9000)
            panel=p.get_by_label('建模类别').locator('xpath=ancestor::details[1]')
            panel.locator('summary').first.click()
            p.get_by_label('建模类别').select_option('slot')
            p.get_by_label('建模条目').select_option('color')
            p.get_by_text('排列序列帧',exact=True).click()
            p.get_by_text('按选项顺序排列',exact=True).click()
            panel.locator('[data-frames]').locator('xpath=ancestor::details[1]').locator('[data-mode]').select_option('pingpong')
            panel.locator('[data-frames]').locator('xpath=ancestor::details[1]').locator('[data-fps]').fill('4')
            p.get_by_label('从末帧反向').check()
            p.get_by_text('使用此序列',exact=True).click()
            p.get_by_text('保存附件插槽',exact=True).click()
            self.assertEqual([p.evaluate('t=>studio.seek(t).modeling.slots.color',i/4) for i in range(5)],['c','b','a','b','c'])
            p.get_by_text('插槽双色与透明度',exact=True).click()
            field=lambda k:panel.get_by_text('插槽双色与透明度',exact=True).locator('..').locator('[data-'+k+']')
            field('dark').fill('#f02d1e')
            field('light').fill('#20b4ff')
            field('alpha').fill('0.5')
            field('write').click()
            self.assertEqual(p.evaluate('studio.snapshot().animation.propertyTracks.length'),7)
            field('which').select_option('alpha')
            field('alpha').fill('1')
            field('time').fill('1')
            field('write').click()
            self.assertEqual(p.evaluate('studio.snapshot().animation.propertyTracks.map(t=>t.keys.length)'),[1,1,1,1,1,1,2])
            with p.expect_download() as saved:
                p.locator('#save').click()
            saved.value.save_as(folder/'rgb.json')
            pack(folder/'rgb.json',folder/'player.html')
            player=open_page(browser,folder/'player.html',(480,320))
            for t in [0,.25,.5,.75,1]:
                opts=dict(width=480,height=320,time=t)
                img=pixels(asset(p,**opts))
                np.testing.assert_array_equal(img,pixels(asset(player,**opts)))
                alpha=(1+t)/2
                for i,value in enumerate([0,128,255]):
                    expected=np.array([240,45,30])*(1-value/255)+np.array([32,180,255])*value/255
                    pixel=img[120,(23+34*i)*4]
                    np.testing.assert_allclose(pixel[:3],expected,atol=4)
                    self.assertAlmostEqual(pixel[3],(128 if i==1 else 255)*alpha,delta=1.1)
                self.assertFalse(img[:,0:34,3].any())
            p.evaluate("studio.dispatch({op:'undo'})")
            self.assertAlmostEqual(p.evaluate("studio.seek(1).modeling.slotTints.three[6]"),.5)
            player.close()
            p.close()
