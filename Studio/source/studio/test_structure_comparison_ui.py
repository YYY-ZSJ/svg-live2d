"""Compare two explicitly supplied attachment hypotheses locally using the production binder and renderer."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_export_media import pixels,difference

RAW='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 110" width="300" height="220">
<rect id="paper" width="150" height="110" fill="#ebe7d7"/>
<g id="sleeve" data-spine="22,54 62,53 110,62">
<path id="fabric" d="M20 42 Q62 37 112 48 L116 70 Q61 78 21 65Z" fill="#377b85"/>
<circle cx="49" cy="57" r="5" fill="#e1bc58"/></g>
<path id="hand" fill="#ad3c69" d="M69 31L82 32 79 89 67 89Z"/></svg>'''

def cli(*args,text=None):
    p=subprocess.run(['node',str(HERE/'cli.mjs'),*map(str,args)],check=True,input=None if text is None else json.dumps(text),capture_output=True,encoding='utf8')
    return json.loads(p.stdout)

def setup(work):
    source=work/'art.svg';source.write_text(RAW,encoding='utf8')
    m=import_project(source);file=work/'input.json';file.write_text(json.dumps(m),encoding='utf8')
    cli('apply',file,'-',text={'op':'structure.analyze'})
    model=json.loads(file.read_text(encoding='utf8'));s=model['structure'];s['sourceRevision']=model['revision']
    # Explicit alternative for workflow verification. It was not predicted by a person/pose classifier.
    sleeve=next(p for p in s['parts'] if p['id']=='sleeve')
    sleeve['anchorCandidates']=[{'root':[112,57],'tip':[26,55],'basis':'fixture-authored-distal-anchor'}]
    s['connections'].append({'id':'contact-pending','type':'contact','part':'sleeve','owner':'hand','status':'candidate'})
    cli('apply',file,'-',text={'op':'structure.import','value':s});return file

def local_pixel(view,x,y):
    xy=view.evaluate("""(s,xy)=>{const p=new DOMPoint(...xy).matrixTransform(s.getScreenCTM()),b=s.getBoundingClientRect();return [p.x-b.x,p.y-b.y]}""",[x,y])
    return pixels(view.screenshot())[int(xy[1]),int(xy[0]),:3].tolist()

def artwork(view):
    # Use the exact same pixel origin, background and size for both observed SVGs.
    # Page screenshots of separate scrollable cards can rasterize their edges at different phases.
    png=view.evaluate("""async s=>{const copy=s.cloneNode(true);copy.querySelector('[data-review-overlay]').remove();
      copy.setAttribute('width',260);copy.setAttribute('height',180);
      const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));await image.decode();
      const canvas=document.createElement('canvas');canvas.width=260;canvas.height=180;canvas.getContext('2d').drawImage(image,0,0);
      const blob=await new Promise(r=>canvas.toBlob(r));return [...new Uint8Array(await blob.arrayBuffer())];}""")
    return pixels(bytes(png))

class StructureReview(unittest.TestCase):
    def test_existing_animegirl_garment_compares_its_recorded_contact_axis(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            file=HERE/'examples/animegirl.svgrig.json';html=Path(tmp)/'anime.html';pack(file,html,'editor')
            page=open_page(browser,html,(1420,920),False);page.evaluate("studio.select('path15325')")
            page.get_by_text('结构分析与局部确认',exact=True).click();page.get_by_text('局部候选与绑定影响',exact=True).click()
            info=page.evaluate("studio.reviewStructure('path15325')");self.assertEqual(info['candidates'][1]['origin'],'upper-contour-contact-with-skin')
            rev=page.evaluate('studio.snapshot().revision');page.get_by_label('右侧结构候选').select_option('axis/0')
            page.get_by_label('高亮原图可见部分').uncheck()
            boards=page.locator('svg[aria-label="候选局部姿态"]');a,b=boards.nth(0),boards.nth(1)
            self.assertEqual(a.get_attribute('viewBox'),b.get_attribute('viewBox'))
            self.assertEqual(difference(artwork(a),artwork(b))['max'],0)
            changed=[]
            for angle in ['-15','7.5','15']:
                page.get_by_label('两个候选的比较参数值').fill(angle)
                changed.append(difference(artwork(a),artwork(b))['over8'])
            self.assertGreater(min(changed),20,changed);self.assertEqual(page.evaluate('studio.snapshot().revision'),rev)
            self.assertEqual(page.evaluate("studio.reviewStructure('path15325')"),info)
            print(json.dumps({'existingProject':'Animegirl','target':'path15325','angles':[-15,7.5,15],'differentPixels':changed}))

    def test_actual_two_drafts_preserve_foreground_confirmation_history_and_unresolved_connection(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);file=setup(work);html=work/'edit.html';pack(file,html,'editor');page=open_page(browser,html,(1420,920),False)
            page.set_default_timeout(5500);initial=page.evaluate('studio.snapshot()');page.evaluate("studio.select('sleeve')")
            page.get_by_text('结构分析与局部确认',exact=True).click()
            page.get_by_text('局部候选与绑定影响',exact=True).click()
            page.get_by_label('右侧结构候选').select_option('axis/0')
            boards=page.locator('svg[aria-label="候选局部姿态"]');self.assertEqual(boards.count(),2)
            left,right=boards.nth(0),boards.nth(1)
            self.assertEqual(left.get_attribute('viewBox'),right.get_attribute('viewBox'))
            self.assertEqual(left.locator('[data-review-root]').get_attribute('cx'),'22')
            self.assertEqual(right.locator('[data-review-root]').get_attribute('cx'),'112')
            info=page.get_by_label('结构复核依据').inner_text();self.assertIn('contact-pending candidate',info);self.assertIn('缺少几何',info)
            self.assertEqual(page.evaluate("studio.reviewStructure('sleeve')"),cli('review-structure',file,'sleeve'))
            self.assertEqual(local_pixel(left,74,66),[173,60,105])
            on=local_pixel(left,39,48);page.get_by_label('高亮原图可见部分').uncheck()
            self.assertEqual(local_pixel(left,39,48),[55,123,133]);self.assertNotEqual(on,[55,123,133])
            self.assertEqual(local_pixel(left,74,66),[173,60,105])
            rest=difference(artwork(left),artwork(right))
            self.assertEqual(rest['max'],0,(rest,[v.bounding_box() for v in (left,right)],page.get_by_label('两个候选的比较参数值').input_value()))
            slider=page.get_by_label('两个候选的比较参数值')
            slider.fill('15');motion=difference(artwork(left),artwork(right));self.assertGreater(motion['over8'],250)
            self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),initial['history']['cursor'])
            notes=page.locator('input[data-note]').first;notes.fill('对照试验选用右端接触点')
            page.get_by_label('采用时同时写入所列绑定').check();page.get_by_role('button',name='采用右侧结构').click()
            state=page.evaluate("studio.reviewStructure('sleeve')");self.assertEqual(state['status'],'confirmed')
            self.assertTrue(any(b['id']=='auto/sleeve' for b in state['bindings']))
            self.assertEqual(next(c for c in state['connections'] if c['id']=='contact-pending')['status'],'candidate')
            self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),initial['history']['cursor']+1)
            self.assertIn('对照试验选用右端接触点',page.get_by_label('结构确认与撤销记录').inner_text())
            self.assertTrue(any(c['id']=='inference' and c['value']['axis']['root']==[22,54] for c in state['candidates']))
            with page.expect_download() as download:page.locator('#save').evaluate('b=>b.click()')
            saved=work/'saved.json';download.value.save_as(saved);page.close()
            pack(saved,html,'editor');again=open_page(browser,html,(1300,850),False)
            self.assertEqual(again.evaluate("studio.reviewStructure('sleeve')"),cli('review-structure',saved,'sleeve'))
            again.locator('#undo').click();previous=again.evaluate("studio.reviewStructure('sleeve')")
            self.assertEqual(previous['status'],'candidate');self.assertFalse(previous['history'][-1]['applied'])
            self.assertTrue(all(b['id']!='auto/sleeve' for b in previous['bindings']))
            again.locator('#redo').click();self.assertEqual(again.evaluate("studio.reviewStructure('sleeve').history"),state['history'])
            print(json.dumps({'sameRestMax':0,'movingDifferentPixels':motion['over8'],'frontPixelsPreserved':True,'comparisonCommittedEntries':0,'adoptedEntries':1}))

if __name__=='__main__':unittest.main()
