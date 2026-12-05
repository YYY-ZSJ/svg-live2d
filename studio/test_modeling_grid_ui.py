"""Author a sparse XY keyform on a new project, drag its cage, and check the editor and saved player."""
import json
import math
import subprocess
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels

SIZE=(280,200)
AXES={'lookX':[-2,0,2],'lookY':[-4,0,4]}
ART=[
    {'op':'create','tag':'g','id':'outer','attrs':{'transform':'translate(12 6) rotate(9)'}},
    {'op':'create','tag':'g','id':'sail','parent':'outer','attrs':{'transform':'scale(.92 1.05)'}},
    {'op':'create','tag':'path','id':'cloth','parent':'sail','attrs':{'d':'M12 14 Q46 4 92 20 L81 64 Q46 71 15 55 Z','fill':'#337f93'}},
    {'op':'create','tag':'circle','id':'button','parent':'sail','attrs':{'cx':'52','cy':'38','r':'8','fill':'#e6a54b'}},
]
def frame(page,x,y):
    data=page.evaluate("""async p=>Array.from(new Uint8Array(await(await studio.exportMedia({
       format:'png',width:280,height:200,pose:p})).arrayBuffer()))""",{'lookX':x,'lookY':y})
    return pixels(bytes(data))

def without_handles(page):
    root=page.locator('[data-model-handles]').locator('..')
    overlay=root.locator('[data-model-handles]');overlay.evaluate("e=>e.style.visibility='hidden'")
    try:return pixels(root.screenshot())
    finally:overlay.evaluate("e=>e.style.visibility=''")

class GridAuthoring(unittest.TestCase):
    def test_grid_editor_creates_local_key_and_player_interpolates_the_same_cage(self):
        with tempfile.TemporaryDirectory() as temp, sync_playwright() as api, browser_for(api) as browser:
            work=Path(temp);src=work/'empty.json'
            subprocess.run(['node',str(HERE/'cli.mjs'),'new',str(src),'格点练习','140','100'],check=True,stdout=subprocess.DEVNULL)
            html=work/'edit.html';pack(src,html,'editor');page=open_page(browser,html,(1360,920),False);page.set_default_timeout(5500)
            page.evaluate("c=>studio.dispatch({op:'batch',commands:c})",ART);page.evaluate("studio.select('sail')")
            original=page.evaluate('studio.source()');page.get_by_text('参数形状、骨骼与附件',exact=True).click()
            page.get_by_label('建模类别',exact=True).select_option('form');page.get_by_text('创建二维关键形状与控制笼',exact=True).click()
            for label,v in [('二维关键形状 ID','bend'),('横轴参数 ID','lookX'),('横轴格点值','-2, 0, 2'),('纵轴参数 ID','lookY'),('纵轴格点值','-4, 0, 4')]:
                page.get_by_label(label,exact=True).fill(v)
            rev=page.evaluate('studio.snapshot().revision');page.get_by_role('button',name='建立二维格点与控制笼').click()
            self.assertEqual(page.evaluate('studio.snapshot().revision'),rev+1)
            table=page.get_by_role('table',name='二维关键形状格点');self.assertEqual(table.get_by_role('button').count(),9)
            page.locator('#undo').click();self.assertEqual(page.evaluate('Object.keys(studio.snapshot().rig.parameters)'),[])
            page.locator('#redo').click();page.get_by_label('建模条目',exact=True).select_option('bend')
            corner=table.get_by_label('lookX=2，lookY=4',exact=True);corner.click()
            self.assertEqual(corner.get_attribute('aria-pressed'),'true');self.assertEqual(corner.inner_text(),'○')
            self.assertEqual(page.evaluate('studio.snapshot().pose'),{'lookX':0,'lookY':0})
            m=page.evaluate('studio.snapshot()');rest=m['rig']['skins'][0]['mesh']['vertices']
            self.assertEqual(len(rest),9);self.assertEqual(len(m['rig']['forms'][0]['keys']),0)
            handle=page.locator('[data-model-handles] [data-handle="4"]');handle.scroll_into_view_if_needed()
            coord=handle.evaluate("""c=>{const m=c.getScreenCTM(),p=new DOMPoint(c.cx.baseVal.value,c.cy.baseVal.value);return [[p.x,p.y],[p.x+12,p.y-8]].map(([x,y])=>{const q=new DOMPoint(x,y).matrixTransform(m);return [q.x,q.y]})}""")
            current=page.evaluate('studio.snapshot().revision');initial=without_handles(page)
            page.mouse.move(*coord[0]);page.mouse.down();page.mouse.move(*coord[1],steps=5)
            changed=without_handles(page);self.assertEqual(page.evaluate('studio.snapshot().revision'),current)
            self.assertGreater(difference(changed,initial)['over8'],60)
            page.mouse.up();page.wait_for_function('x=>studio.snapshot().revision===x+1',arg=current)
            self.assertEqual(corner.inner_text(),'●');self.assertEqual(page.evaluate('studio.source()'),original)
            keys=page.evaluate('studio.snapshot().rig.forms[0].keys');self.assertEqual(len(keys),1);self.assertEqual(keys[0]['at'],[2,4])
            offsets=keys[0]['value']['offsets'];self.assertGreater(math.hypot(*offsets[4]),8)
            self.assertTrue(all(p==[0,0] for i,p in enumerate(offsets) if i!=4))
            page.get_by_role('button',name='在角色上应用格点姿态').click()
            self.assertEqual(page.evaluate('studio.observe().pose'),{'lookX':2,'lookY':4})
            errors=[]
            for x,y,w in [(0,0,0),(2,0,0),(-2,4,0),(1,2,.25),(1,3,.375),(2,4,1)]:
                positions=page.evaluate("""p=>studio.preview(p,{inspectGeometry:true}).modeling.meshes.sail.vertices""",{'lookX':x,'lookY':y})
                for i,point in enumerate(positions):
                    errors.append(math.dist(point,[rest[i][j]+w*offsets[i][j] for j in (0,1)]))
            self.assertLess(max(errors),1e-7)
            neutral=frame(page,0,0);peak=frame(page,2,4);self.assertGreater(difference(peak,neutral)['over8'],150)
            # Erasing an authored point updates the sparse graph and the native material together.
            page.get_by_role('button',name='清除当前格点修形').click();self.assertEqual(corner.inner_text(),'○')
            self.assertEqual(difference(neutral,frame(page,2,4))['max'],0)
            page.locator('#undo').click();self.assertEqual(difference(peak,frame(page,2,4))['max'],0)
            with page.expect_download() as download:page.locator('#save').evaluate('b=>b.click()')
            saved=work/'saved.json';download.value.save_as(saved);page.close()
            pack(saved,html,'editor');again=open_page(browser,html,(1360,920),False)
            self.assertEqual(again.evaluate('studio.snapshot().rig.forms[0].keys'),keys)
            again.locator('#redo').click();self.assertEqual(again.evaluate('studio.snapshot().rig.forms[0].keys'),[])
            again.locator('#undo').click();self.assertEqual(again.evaluate('studio.snapshot().rig.forms[0].keys'),keys)
            pack(saved,html,'player');player=open_page(browser,html,(900,700),False)
            self.assertEqual(difference(peak,frame(player,2,4))['max'],0)
            self.assertEqual(difference(neutral,frame(player,0,0))['max'],0)
            print(json.dumps({'grid':[3,3],'maxVertexError':max(errors),'draftPixelsBeforePointerUp':difference(changed,initial)['over8'],
                'movingPixels':difference(peak,neutral)['over8'],'savedPlayerMax':0}))

if __name__=='__main__':unittest.main()
