"""Pick visible editable source artwork, including clipped children, through a posed SVG skin."""
import json
import math
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference
from test_posed_path_handle import PAINTED,marker,preview
from test_vector_handles_ui import fixture


def pick(page,point):
    page.mouse.click(*point)
    return page.evaluate('studio.getSelection()')

REAL_CASES=[
    ('creation-evidence/stilg4r.svgrig.json','g3956','path3954',(576,640)),
    ('holdout/kimono-workflow/assisted/character.svgrig.json','hanging-beads','native-path-994',(260,682)),
]

def source_samples(page,leaf):
    # Independent browser paint ordering in the original affine pose, including all siblings.
    return page.evaluate("""id=>{
      studio.seek(0);
      const n=document.querySelector('#drawing svg').getElementById(id),b=n.getBBox(),m=n.getScreenCTM(),hits=[];
      for(let y=.08;y<1;y+=.08)for(let x=.08;x<1;x+=.08){
        const p=new DOMPoint(b.x+x*b.width,b.y+y*b.height),q=p.matrixTransform(m);
        if(document.elementFromPoint(q.x,q.y)===n)hits.push([p.x,p.y]);
      }
      return hits;
    }""",leaf)

def add_group_bend(page,target,form='pick-sample-bend',strength=1):
    return page.evaluate("""async ([id,form,strength])=>{
      studio.seek(0);
      const b=document.querySelector('#drawing svg').getElementById(id).getBBox();
      const x=b.x-b.width/4,y=b.y-b.height/4,w=b.width*1.5,h=b.height*1.5;
      const mesh={vertices:[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x+w/2,y+h/2]],
        triangles:[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]};
      const original=studio.snapshot().rig.skins.find(s=>s.target===id)??{id:'pick-cage-'+id,target:id};
      await studio.dispatch({op:'batch',commands:[
        {op:'skin.set',value:{...original,mesh}},
        {op:'form.set',value:{id:form,target:id,axes:[{parameter:'flex',keys:[-1,0,1]}],
          keys:[-1,1].map(v=>({at:[v],value:{offsets:[[0,0],[0,0],[0,0],[0,0],[strength*v*.12*w,-strength*v*.10*h]]}}))}}
      ]});studio.seek(.375);
      return !studio.observe().modeling.meshes[id].affine;
    }""",[target,form,strength])


class MeshPicking(unittest.TestCase):
    def test_visible_child_and_clip_beneath_posed_group(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);html=work/'editor.html'
            pack(fixture(work),html,'editor')
            page=open_page(browser,html,(1380,850),False)
            page.evaluate("""studio.dispatch({op:'batch',commands:[
                {op:'create',tag:'defs',id:'resources',parent:'mesh'},
                {op:'create',tag:'clipPath',id:'window',parent:'resources'},
                {op:'create',tag:'rect',id:'aperture',parent:'window',attrs:{x:'28',y:'8',width:'13',height:'35'}},
                {op:'create',tag:'path',id:'trim-detail',parent:'mesh',attrs:{
                  d:'M25 12H58V38H25Z',fill:'#f25539','clip-path':'url(#window)'}}
            ]})""")
            for (x,y),expected in [((34,26),'trim-detail'),((49,28),'trim')]:
                page.evaluate('studio.seek(0)')
                native=page.evaluate("""([x,y])=>{
                  const mesh=document.querySelector('#drawing svg').getElementById('mesh');
                  const p=new DOMPoint(x,y).matrixTransform(mesh.getScreenCTM());
                  return document.elementFromPoint(p.x,p.y).id;
                }""",[x,y])
                self.assertEqual(native,expected)
                page.evaluate('studio.seek(.5)')
                screen=page.evaluate(PAINTED,[expected,[x,y],'mesh'])
                self.assertEqual(pick(page,screen),['mesh'])
                page.locator('#editMode').click()
                revision=page.evaluate('studio.snapshot().revision')
                self.assertEqual(pick(page,screen),[expected])
                self.assertTrue(page.locator('#handle').is_visible())
                self.assertEqual(page.evaluate('studio.snapshot().revision'),revision)
                page.locator('#editMode').click()
            page.close()

    def check_character(self,browser,work,project,target,leaf,size):
        src=HERE/'examples'/project;html=work/(leaf+'.html');pack(src,html,'editor')
        page=open_page(browser,html,(1480,900),False)
        candidates=source_samples(page,leaf)
        self.assertTrue(candidates,'No visible authored source samples')
        self.assertTrue(add_group_bend(page,target))
        page.locator('#editMode').click()
        revision=page.evaluate('studio.snapshot().revision');source=page.evaluate('studio.source()')
        for location in candidates:
            screen=page.evaluate(PAINTED,[leaf,location,target])
            host=page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.getAttribute('data-model-object')",screen)
            if host!=target:continue
            # A separately drawn highlight can overlap after the pose, so inspect native group
            # hits only; a successful click must select its actual original path.
            if pick(page,screen)==[leaf]:break
        else:self.fail('No visible leaf hit in the posed artwork')
        self.assertEqual(page.evaluate('studio.snapshot().revision'),revision)
        self.assertTrue(page.locator('#handle').is_visible())
        coords=page.evaluate("""async id=>{const {pointsOf}=await import('studio/path-data.mjs');
          const p=pointsOf(studio.inspect(id).attrs.d)[studio.snapshot().workspace.point];return [p.x,p.y];}""",leaf)
        painted=page.evaluate(PAINTED,[leaf,coords,target]);self.assertLess(math.dist(marker(page),painted),.2)
        before=preview(page,.375,size)
        page.mouse.move(*painted);page.mouse.down();page.mouse.move(painted[0]+4,painted[1]-3,steps=4);page.mouse.up()
        page.wait_for_function('r=>studio.snapshot().revision===r+1',arg=revision)
        edited=page.evaluate('studio.source()');after=preview(page,.375,size)
        self.assertGreater(difference(before,after)['over8'],0)
        page.locator('#undo').click();self.assertEqual(page.evaluate('studio.source()'),source)
        self.assertEqual(difference(before,preview(page,.375,size))['max'],0)
        page.locator('#redo').click();self.assertEqual(page.evaluate('studio.source()'),edited)
        with page.expect_download() as dl:page.locator('#save').click()
        saved=work/(leaf+'.svgrig.json');dl.value.save_as(saved)
        page.close()
        player=work/(leaf+'-player.html');pack(saved,player,'player')
        other=open_page(browser,player,(1480,900),False)
        self.assertEqual(difference(after,preview(other,.375,size))['max'],0)
        other.locator('#play').click();other.wait_for_function("Number(document.getElementById('current').textContent)>.42")
        other.close()
        print(json.dumps({'project':project,'source':leaf,'mesh':target,'neutralCandidates':len(candidates),
                          'peakChangedPixels':difference(before,after)['over8'],'savedPlayerMax':0}))

    def test_complete_characters(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            for args in REAL_CASES:
                with self.subTest(project=args[0]):self.check_character(browser,Path(tmp),*args)


if __name__=='__main__':
    unittest.main()
