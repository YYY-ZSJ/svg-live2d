"""Use two separately painted SVG circles to observe authored points through two active cages."""
import argparse
import json
import math
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from PIL import Image
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels
from test_posed_path_handle import PAINTED,marker,preview
from test_stage_mesh_picking import REAL_CASES,add_group_bend
from test_vector_handles_ui import fixture


def painted_centers(page):
    stage=page.locator('#drawing');box=stage.bounding_box()
    img=pixels(stage.screenshot())
    red,green,blue=np.moveaxis(img[:,:,:3],2,0)
    probes=[(green>238)&(red<22)&(blue<22),(red>238)&(green<22)&(blue>238)]
    result=[]
    for paint in probes:
        y,x=np.where(paint)
        if len(x)<2:raise AssertionError('The rendered material probe is missing')
        result.append((float(x.mean()+.5+math.floor(box['x'])),float(y.mean()+.5+math.floor(box['y']))))
    return result


def native_stacked_point(page,leaf,inner,outer,coordinates):
    result=page.evaluate(PAINTED,[leaf,coordinates,inner])
    local=page.evaluate("""([id,p])=>{
      const n=document.querySelector('#drawing svg').getElementById(id);
      const q=new DOMPoint(...p).matrixTransform(n.getScreenCTM().inverse());return [q.x,q.y];
    }""",[outer,result])
    return page.evaluate(PAINTED,[outer,local,outer])


class NestedMaterialHandles(unittest.TestCase):
    evidence=None
    def test_composed_screen_projection_drag_and_fold(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);html=work/'editor.html';pack(fixture(work),html,'editor')
            page=open_page(browser,html,(1380,850),False)
            page.evaluate("""studio.dispatch({op:'batch',commands:[
              {op:'create',tag:'g',id:'inner',parent:'mesh',attrs:{transform:'translate(4 3) rotate(-6)'}},
              {op:'reparent',id:'trim',parent:'inner',keepLocal:true},
              {op:'create',tag:'circle',id:'original-probe',parent:'inner',attrs:{cx:'47',cy:'21',r:'1',fill:'#00ff00'}},
              {op:'create',tag:'circle',id:'destination-probe',parent:'inner',attrs:{cx:'54',cy:'25',r:'1',fill:'#ff00ff'}},
              {op:'skin.set',value:{id:'inner-cage',target:'inner',mesh:{
                vertices:[[0,0],[107,0],[107,75],[0,75],[51,35]],
                triangles:[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]}}},
              {op:'form.set',value:{id:'inner-bend',target:'inner',axes:[{parameter:'bend',keys:[0,1]}],
                keys:[{at:[1],value:{offsets:[[0,0],[0,0],[0,0],[0,0],[-11,7]]}}]}}
            ]})""")
            page.evaluate("studio.select('trim',3)");page.evaluate('studio.seek(.5)')
            active=page.evaluate('Object.fromEntries(Object.entries(studio.observe().modeling.meshes).map(([k,v])=>[k,v.affine]))')
            self.assertEqual(active,{'mesh':False,'inner':False})
            origin,destination=painted_centers(page)
            contacts=page.evaluate("""async()=>{
              const contacts=[{id:'probe',a:{target:'inner',point:[47,21]},b:{target:'original-probe',point:[47,21]}}];
              const audit=await studio.auditMotion({schema:1,commands:[],times:[.5,0,.5],audit:{contacts,tolerance:.001}});
              const stage=document.querySelector('#drawing svg').getScreenCTM();
              return audit.frames.map(row=>{
                const {a,error}=row.contacts[0],p=new DOMPoint(...a).matrixTransform(stage);
                return [p.x,p.y,error];
              });
            }""")
            self.assertEqual(contacts[0],contacts[-1])
            self.assertLess(contacts[0][2],.001)
            self.assertLess(math.dist(contacts[0][:2],origin),1.8)
            page.locator('#editMode').click()
            page.mouse.click(*destination)
            self.assertEqual(page.evaluate('studio.getSelection()'),['destination-probe'])
            page.evaluate("studio.select('trim',3)")
            self.assertTrue(page.locator('#handle').is_visible(),page.locator('#editMode').locator('../..').inner_text())
            self.assertLess(math.dist(marker(page),origin),1.8)
            revision=page.evaluate('studio.snapshot().revision')
            page.mouse.move(*marker(page));page.mouse.down();page.mouse.move(*destination,steps=4);page.mouse.up()
            page.wait_for_function('r=>studio.snapshot().revision===r+1',arg=revision,timeout=3000)
            point=page.evaluate("""async()=>{const {pointsOf}=await import('studio/path-data.mjs');
              const {x,y}=pointsOf(studio.inspect('trim').attrs.d)[3];return [x,y];}""")
            self.assertLess(math.dist(point,(54,25)),.8)
            page.locator('#undo').click();self.assertLess(math.dist(marker(page),origin),1.8)
            page.evaluate("""studio.dispatch({op:'form.key',id:'inner-bend',at:[1],
              value:{offsets:[[0,0],[0,0],[0,0],[0,0],[-55,0]]}})""")
            self.assertTrue(page.evaluate('studio.observe().modeling.folded.inner.length>0'))
            page.mouse.click(*marker(page))
            self.assertIn('无法唯一定位源点（inner）',page.locator('#editMode').locator('../..').inner_text())
            page.close()

    def check_character(self,browser,work,project,outer,leaf,size,point):
        html=work/(leaf+'.html');out=work/(leaf+'-edited.svgrig.json')
        pack(HERE/'examples'/project,html,'editor')
        p=open_page(browser,html,(1480,900),False);inner='detail-cage'
        p.evaluate("([inner,leaf])=>studio.dispatch({op:'group',members:[leaf],id:inner})",[inner,leaf])
        self.assertTrue(add_group_bend(p,outer))
        self.assertTrue(add_group_bend(p,inner,'detail-pose-correction',-.68))
        p.evaluate('([id,i])=>studio.select(id,i)',[leaf,point]);p.locator('#editMode').click()
        read="""async ([id,i])=>{const {pointsOf}=await import('studio/path-data.mjs');
            const {x,y}=pointsOf(studio.inspect(id).attrs.d)[i];return [x,y];}"""
        source=p.evaluate('studio.source()');original=p.evaluate(read,[leaf,point])
        drawn=native_stacked_point(p,leaf,inner,outer,original)
        error=math.dist(marker(p),drawn);self.assertLess(error,.2)
        aim=[drawn[0]+5,drawn[1]-4];before=preview(p,.375,size)
        revision=p.evaluate('studio.snapshot().revision')
        p.mouse.move(*marker(p));p.mouse.down();p.mouse.move(*aim,steps=4);p.mouse.up()
        p.wait_for_function('r=>studio.snapshot().revision===r+1',arg=revision,timeout=3000)
        current=p.evaluate(read,[leaf,point]);result=native_stacked_point(p,leaf,inner,outer,current)
        self.assertLess(math.dist(aim,result),1.5)
        after=preview(p,.375,size);changed=difference(before,after)['over8'];self.assertGreater(changed,0)
        p.locator('#undo').click();self.assertEqual(p.evaluate('studio.source()'),source)
        self.assertEqual(difference(before,preview(p,.375,size))['max'],0)
        p.locator('#redo').click()
        times=[0,.375,1.375,2];frames=[preview(p,t,size) for t in times]
        saved_revision=p.evaluate('studio.snapshot().revision')
        with p.expect_download() as dl:p.locator('#save').click()
        dl.value.save_as(out);p.close()
        reopened=open_page(browser,html,(1480,900),False)
        reopened.locator('#file').set_input_files(out)
        reopened.wait_for_function("r=>studio.snapshot().revision===r",arg=saved_revision,timeout=5000)
        reopened.evaluate('studio.seek(.375)');reopened.locator('#editMode').click()
        self.assertLess(math.dist(marker(reopened),native_stacked_point(reopened,leaf,inner,outer,current)),.2)
        self.assertEqual(difference(after,preview(reopened,.375,size))['max'],0);reopened.close()
        player=work/(leaf+'-player.html');pack(out,player,'player')
        q=open_page(browser,player,(1480,900),False)
        self.assertEqual(max(difference(f,preview(q,t,size))['max'] for t,f in zip(times,frames,strict=True)),0)
        q.close()
        record={'project':project,'mesh':[inner,outer],'endpoint':point,'editTime':.375,'samples':times,
                'size':size,'markerErrorCssPx':error,'dragErrorCssPx':math.dist(aim,result),'peakChangedPixels':changed,
                'reopenedEditorMax':0,'savedPlayerMax':0}
        print(json.dumps(record))
        if self.evidence:
            folder=self.evidence/outer;folder.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(out,folder/'character.svgrig.json')
            Image.fromarray(after.astype('uint8')).save(folder/'peak.png')
            (folder/'checks.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')

    def test_two_deformed_layers_on_complete_characters(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            for case,point in zip(REAL_CASES,[6,3],strict=True):
                with self.subTest(project=case[0]):self.check_character(browser,Path(tmp),*case,point)


if __name__=='__main__':
    parser=argparse.ArgumentParser(add_help=False)
    parser.add_argument('--evidence',type=Path)
    args,rest=parser.parse_known_args()
    NestedMaterialHandles.evidence=args.evidence
    unittest.main(argv=[sys.argv[0],*rest])
