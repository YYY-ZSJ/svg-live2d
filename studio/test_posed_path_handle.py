"""Drag an authored SVG endpoint on the posed stage. Use the painted triangle instances as the oracle."""
import json
import math
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for, open_page, pack, screenshot
from test_export_media import difference, pixels
from test_vector_handles_ui import fixture


HERE = Path(__file__).resolve().parent
CASES = [
    ('stilg4r', 'path3954', (576, 640)),
    ('allorge', 'path4420-0', (288, 640)),
]

# Preserve each complete character's existing motion. Drive the same four-triangle material
# with the existing flex parameter. All displacements are fractions of local artwork bounds.
INSTALL = """async id=>{
  const b=document.querySelector('#drawing svg').getElementById(id).getBBox();
  const {x,y,width:w,height:h}=b, ax=x-.25*w,ay=y-.25*h,bx=x+1.25*w,by=y+1.25*h;
  const mesh={vertices:[[ax,ay],[bx,ay],[bx,by],[ax,by],[(ax+bx)/2,(ay+by)/2]],
    triangles:[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]};
  await studio.dispatch({op:'batch',commands:[
    {op:'skin.set',value:{id:'stage-edit-cage',target:id,mesh}},
    {op:'form.set',value:{id:'stage-edit-bend',target:id,axes:[{parameter:'flex',keys:[-1,0,1]}],
      keys:[-1,1].map(v=>({at:[v],value:{offsets:[[0,0],[0,0],[0,0],[0,0],[v*.16*w,-v*.14*h]]}}))}}]});
  const {pointsOf}=await import('studio/path-data.mjs');
  const list=pointsOf(studio.inspect(id).attrs.d);
  const closest=list.map((p,i)=>({p,i})).filter(({p})=>p.role==='end').sort((a,b)=>
    Math.hypot((a.p.x-x)/w-.5,(a.p.y-y)/h-.5)-Math.hypot((b.p.x-x)/w-.5,(b.p.y-y)/h-.5))[0];
  await studio.select(id,closest.i);studio.seek(.375);
  return {p:[closest.p.x,closest.p.y],index:closest.i,edited:[closest.p.x+.08*w,closest.p.y+.065*h]};
}"""

# Resolve subpixel endpoints in the rest cage, then use the actual instance CTM.
# A quantized clip owns a device-pixel centre, not all mathematical points in that pixel.
# Check that the pixel under this endpoint has exactly one owner as well.
PAINTED = """([id,xy,owner=id])=>{
  const svg=document.querySelector('#drawing svg'),node=svg.getElementById(id);
  let local=new DOMPoint(...xy),material;
  for(let el=node;el;el=el.parentElement){
    if(el.id===owner)material=local;
    const own=getComputedStyle(el).transform;
    if(own!=='none')local=local.matrixTransform(new DOMMatrix(own));
    if(el.id===owner)break;
  }
  const mesh=studio.snapshot().rig.skins.find(s=>s.target===owner).mesh;
  const pieces=[...svg.querySelectorAll('[data-model-triangle="'+owner+'"]')];
  const index=mesh.triangles.findIndex(face=>{
    const sides=face.map((id,i)=>{
      const [x,y]=mesh.vertices[id],[u,v]=mesh.vertices[face[(i+1)%3]];
      return (u-x)*(material.y-y)-(v-y)*(material.x-x);
    });
    return sides.every(v=>v>=0)||sides.every(v=>v<=0);
  });
  if(index<0||pieces.length!==mesh.triangles.length)throw Error('Missing material triangle at '+xy);
  const p=local.matrixTransform(pieces[index].querySelector('use').getScreenCTM());
  const centre=x=>(Math.floor(x*devicePixelRatio)+.5)/devicePixelRatio;
  const pixel=new DOMPoint(centre(p.x),centre(p.y));
  const owners=pieces.filter(piece=>{
    const clip=svg.getElementById(piece.getAttribute('clip-path').slice(5,-1)).firstElementChild;
    const point=pixel.matrixTransform(piece.getScreenCTM().inverse());
    const basis=clip.transform.baseVal.numberOfItems?clip.transform.baseVal.getItem(0).matrix:null;
    return clip.isPointInFill(basis?point.matrixTransform(basis.inverse()):point);
  });
  if(owners.length!==1)throw Error('Pixel ownership at '+xy+' was '+owners.length);
  return [p.x,p.y];
}"""


def preview(page, time, size):
    args = {'format': 'png', 'time': time, 'width': size[0], 'height': size[1]}
    return pixels(bytes(page.evaluate(
        "async opts=>Array.from(new Uint8Array(await(await studio.exportMedia(opts)).arrayBuffer()))", args)))


def marker(page):
    return page.locator('#handle').evaluate("""e=>{
      const p=new DOMPoint(e.cx.baseVal.value,e.cy.baseVal.value).matrixTransform(e.getScreenCTM());
      return [p.x,p.y];
    }""")


class PosedStage(unittest.TestCase):
    def test_nested_path_hit_conflict_bounds_and_fold(self):
        with tempfile.TemporaryDirectory() as temp, sync_playwright() as api, browser_for(api) as browser:
            work = Path(temp)
            src = fixture(work)
            m = json.loads(src.read_text(encoding='utf8'))

            def add_transform(node):
                if isinstance(node, list):
                    if node[1].get('id') == 'trim':
                        node[1]['transform'] = 'translate(2 3)'
                    for child in node[2:]:
                        add_transform(child)

            add_transform(m['source']['svg'])
            src.write_text(json.dumps(m), encoding='utf8')
            html = work/'editor.html'
            pack(src, html, 'editor')
            page = open_page(browser, html, (1380, 850), False)
            page.locator('#editMode').click()
            page.evaluate("studio.select('trim', 0)")
            click = page.evaluate("""()=>{
              const path=document.querySelector('#drawing svg').getElementById('trim');
              const p=new DOMPoint(47,21).matrixTransform(path.getScreenCTM());
              for(const dy of [0,1,2,-1,-2])for(const dx of [0,1,-1]){
                if(document.elementFromPoint(p.x+dx,p.y+dy)===path)return [p.x+dx,p.y+dy];
              }
              throw Error('endpoint has no native hit');
            }""")
            page.mouse.click(*click)
            self.assertEqual(page.evaluate('studio.snapshot().workspace.point'), 3)
            page.evaluate('studio.seek(.5)')
            expected = page.evaluate(PAINTED, ['trim', [47, 21], 'mesh'])
            self.assertLess(math.dist(marker(page), expected), .15)
            revision = page.evaluate('studio.snapshot().revision')
            page.mouse.move(*expected)
            page.mouse.down()
            page.mouse.move(expected[0]+8, expected[1]-6)
            page.evaluate('studio.seek(.25)')
            page.mouse.up()
            self.assertIn('姿态、选区或源路径已变化', page.locator('#msg').inner_text())
            self.assertEqual(page.evaluate('studio.snapshot().revision'), revision)
            page.evaluate('studio.seek(.5)')
            page.mouse.move(*expected)
            page.mouse.down()
            page.mouse.move(5, 5)
            page.mouse.up()
            self.assertIn('超出当前材料网格', page.locator('#msg').inner_text())
            self.assertEqual(page.evaluate('studio.snapshot().revision'), revision)
            page.evaluate("""studio.dispatch({op:'form.key',id:'bend-patch',at:[1],
              value:{offsets:[[0,0],[0,0],[0,0],[0,0],[-70,0]]}})""")
            self.assertTrue(page.evaluate('studio.observe().modeling.folded.mesh.length>0'))
            page.mouse.click(*marker(page))
            self.assertIn('无法唯一定位源点', page.locator('#editMode').locator('../..').inner_text())
            self.assertEqual(page.evaluate('studio.snapshot().revision'), revision+1)

    def check_character(self, browser, work, name, target, size):
        source = HERE/'examples'/'creation-evidence'/(name+'.svgrig.json')
        html = work/(name+'.html')
        pack(source, html, 'editor')
        page = open_page(browser, html, (1480, 900), False)
        point = page.evaluate(INSTALL, target)
        page.locator('#editMode').click()
        revision = page.evaluate('studio.snapshot().revision')
        original = page.evaluate('studio.source()')
        native = page.evaluate(PAINTED, [target, point['p']])
        aim = page.evaluate(PAINTED, [target, point['edited']])
        error = math.dist(marker(page), native)
        self.assertLess(error, .15, f'{name} marker missed the rendered path by {error:.2f} CSS px')
        before = preview(page, .375, size)
        page.mouse.move(*native)
        page.mouse.down()
        page.mouse.move(*aim, steps=5)
        self.assertEqual(page.evaluate('studio.snapshot().revision'), revision)
        page.mouse.up()
        page.wait_for_function('rev=>studio.snapshot().revision===rev+1', arg=revision, timeout=5000)
        actual = page.evaluate("""async ([id,i])=>{
          const {pointsOf}=await import('studio/path-data.mjs'),p=pointsOf(studio.inspect(id).attrs.d)[i];
          return [p.x,p.y];
        }""", [target, point['index']])
        posed = page.evaluate(PAINTED, [target, actual])
        self.assertLess(math.dist(aim, posed), 1.5)  # Chromium's desktop pointer coordinates are quantized.
        self.assertLess(math.dist(marker(page), posed), .15)
        edited = page.evaluate('studio.source()')
        self.assertNotEqual(edited, original)
        samples = [0, .375, 1.375, 2]
        frames = [preview(page, t, size) for t in samples]
        changed = difference(before, frames[1])['over8']
        self.assertGreater(changed, 0)
        page.locator('#undo').click()
        self.assertEqual(page.evaluate('studio.source()'), original)
        self.assertEqual(difference(before, preview(page, .375, size))['max'], 0)
        page.locator('#redo').click()
        self.assertEqual(page.evaluate('studio.source()'), edited)
        page.locator('#play').click()
        page.wait_for_function("Number(document.getElementById('current').textContent)>.39")
        page.evaluate('studio.seek(.375)')
        with page.expect_download() as download:
            page.locator('#save').click()
        saved = work/(name+'.svgrig.json')
        download.value.save_as(saved)
        page.close()
        reopened = open_page(browser, html, size)
        self.assertNotEqual(reopened.evaluate('studio.source()'), edited)
        reopened.locator('#file').set_input_files(saved)
        reopened.wait_for_function("expected=>studio.source()===expected", arg=edited)
        player_html = work/(name+'-player.html')
        pack(saved, player_html, 'player')
        player = open_page(browser, player_html, size)
        for i, t in enumerate(samples):
            reopened.evaluate('t=>studio.seek(t)', t)
            player.evaluate('t=>studio.seek(t)', t)
            self.assertEqual(difference(pixels(screenshot(reopened)), pixels(screenshot(player)))['max'], 0)
            self.assertEqual(difference(frames[i], preview(reopened, t, size))['max'], 0)
            self.assertEqual(difference(frames[i], preview(player, t, size))['max'], 0)
        print(json.dumps({'character': name, 'index': point['index'], 'markerErrorCssPx': error,
                          'dragErrorCssPx': math.dist(aim, posed), 'changedPeakPixels': changed,
                          'reopenPlayerMax': 0, 'sampleTimes': samples}))
        player.close()
        reopened.close()

    def test_complete_characters(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            for case in CASES:
                with self.subTest(character=case[0]):
                    self.check_character(browser, Path(tmp), *case)


if __name__ == '__main__':
    unittest.main()
