"""Author native effects, then compare the runtime, PNG and posed SVG with an independent SVG scene."""
import json
import tempfile
import unittest
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import pixels,difference,truth_page,screenshot_surface

SIZE=(240,160)
HEADER='<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 120 80">'
GRAD='<linearGradient id="ink"><stop stop-color="#b58bb9"/><stop offset="1" stop-color="#38719b"/></linearGradient>'
SHAPE='<g id="stage" transform="translate(5 4)"><g id="body" EFFECT><path fill="url(#ink)" d="M6 5H104Q113 17 105 65Q67 78 6 63Z"/><path fill="#ffbb77" d="M8 45Q50 12 94 25L96 31Q49 19 8 51Z"/></g></g>'
EFFECTS='''<clipPath id="outer" clipPathUnits="userSpaceOnUse"><rect x="14" y="6" width="68" height="54"/></clipPath>
<clipPath id="inner" clipPathUnits="userSpaceOnUse" clip-path="url(#outer)"><ellipse cx="59" cy="37" rx="49" ry="30"/></clipPath>
<mask id="veil" maskContentUnits="objectBoundingBox" maskUnits="objectBoundingBox" x="-10%" y="-10%" width="120%" height="120%" mask-type="MODE">
<rect x="0" y="0" width="1" height="1" fill="#38445c" opacity=".55"/><circle cx=".56" cy=".43" r=".21" fill="white" opacity=".85"/></mask>'''
def native_source(mode):
    body=SHAPE.replace('EFFECT','clip-path="url(#inner)" mask="url(#veil)"')
    return HEADER+'<defs>'+GRAD+EFFECTS.replace('MODE',mode)+'</defs><g id="pivot">'+body+'</g></svg>'

def author_project(work):
    source=work/'art.svg';source.write_text(HEADER+'<defs>'+GRAD+'</defs>'+SHAPE.replace('EFFECT','')+'</svg>',encoding='utf8')
    m=import_project(source)
    m['rig']['parameters']={'roll':{'min':-20,'max':20}}
    m['rig']['bone']={'id':'head','members':['body'],'pivot':[60,40],'roll':'roll'}
    m['pose']={'roll':0}
    m['animation']={'duration':2,'loop':True,'tracks':{'roll':[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]}}
    f=work/'art.json';f.write_text(json.dumps(m),encoding='utf8');return f

def exported(page,fmt,time):
    return bytes(page.evaluate("""async ([format,time])=>Array.from(new Uint8Array(await
        (await studio.exportMedia({format,time,width:240,height:160})).arrayBuffer()))""",[fmt,time]))

class StencilUITests(unittest.TestCase):
    def test_draw_nested_clip_and_translucent_mask_animate_reopen_and_export(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);model=author_project(work);html=work/'editor.html';pack(model,html,'editor')
            edit=open_page(browser,html,(1320,820),False);edit.set_default_timeout(5000);original=edit.evaluate('studio.source()')
            edit.get_by_text('SVG 对象与资源',exact=True).click();edit.get_by_text('制作剪裁或蒙版',exact=True).click()
            def field(label):return edit.get_by_label(label,exact=True)
            def shape(id_,sid,kind,tag,attrs):
                field('剪裁或蒙版 ID').fill(id_);field('资源种类').select_option(kind)
                field('资源内形状 ID').fill(sid);field('形状类型').select_option(tag)
                field('形状几何（JSON）').fill(json.dumps(attrs))
            def save():edit.get_by_role('button',name='保存资源和应用',exact=True).click()
            shape('outer','rim','clipPath','rect',dict(x=14,y=6,width=68,height=54));save()
            shape('inner','lens','clipPath','ellipse',dict(cx=59,cy=37,rx=49,ry=30))
            field('嵌套剪裁 ID（可留空）').fill('outer');field('应用对象 ID（可留空）').fill('body');save()
            shape('veil','wash','mask','rect',{})
            field('嵌套剪裁 ID（可留空）').fill('');field('内容坐标').select_option('objectBoundingBox')
            diagram=edit.locator('svg[aria-label="剪裁蒙版形状画布"]');diagram.scroll_into_view_if_needed()
            corners=diagram.evaluate("""s=>[[.12,.15],[.73,.77]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [p.x,p.y]})""")
            edit.mouse.move(*corners[0]);edit.mouse.down();edit.mouse.move(*corners[1],steps=3);edit.mouse.up()
            drawn=json.loads(field('形状几何（JSON）').input_value());self.assertAlmostEqual(drawn['width'],.61,delta=.02)
            field('形状几何（JSON）').fill('{"x":0,"y":0,"width":1,"height":1}')
            field('形状填色').fill('#38445c');field('形状不透明度').fill('.55');field('蒙版模式').select_option('alpha')
            field('蒙版有效区域（JSON，可留空）').fill('{"units":"objectBoundingBox","x":"-10%","y":"-10%","width":"120%","height":"120%"}')
            rev=edit.evaluate('studio.snapshot().revision')
            edit.get_by_role('button',name='预览剪裁或蒙版').click()
            self.assertEqual(edit.evaluate('studio.snapshot().revision'),rev)
            edit.get_by_role('button',name='返回工程图形').click();save()
            field('资源内形状 ID').fill('shine');field('形状类型').select_option('circle')
            field('形状几何（JSON）').fill('{"cx":0.56,"cy":0.43,"r":0.21}')
            field('形状填色').fill('white');field('形状不透明度').fill('.85');save()
            self.assertEqual(edit.evaluate('studio.snapshot().history.cursor'),4)
            summaries=[]
            for mode in ['alpha','luminance']:
                if mode=='luminance':field('蒙版模式').select_option(mode);save()
                with edit.expect_download() as dl:edit.locator('#save').evaluate('b=>b.click()')
                saved=work/(mode+'.json');dl.value.save_as(saved)
                reread=work/(mode+'-editor.html');pack(saved,reread,'editor');again=open_page(browser,reread,(1100,820),False)
                self.assertEqual(again.evaluate('studio.source()'),edit.evaluate('studio.source()'))
                n=again.evaluate('studio.snapshot().history.cursor')
                for _ in range(n):again.evaluate("studio.dispatch({op:'undo'})")
                self.assertEqual(again.evaluate('studio.source()'),original)
                for _ in range(n):again.evaluate("studio.dispatch({op:'redo'})")
                again.close()
                player=work/(mode+'-player.html');pack(saved,player,'player');runtime=truth_page(browser,player,SIZE)
                raw=work/(mode+'-native.svg');raw.write_text(native_source(mode),encoding='utf8')
                native=browser.new_page(viewport={'width':240,'height':160});native.goto(raw.as_uri())
                for t,theta in [(0,0),(.25,7),(.5,14),(1.5,-14),(2,0)]:
                    native.evaluate("a=>document.getElementById('pivot').setAttribute('transform','rotate('+a+' 60 40)')",theta)
                    ref=pixels(native.screenshot(omit_background=True))
                    actual=screenshot_surface(runtime,t)
                    rendered=difference(ref,actual);png=difference(ref,pixels(exported(edit,'png',t)))
                    row={'mode':mode,'time':t,'nativeVsPlayer':rendered,'nativeVsPng':png};summaries.append(row)
                    self.assertGreater(np.sum((ref[:,:,3]>30)&(ref[:,:,3]<210)),1800)
                    for value in [rendered,png]:self.assertLessEqual(value['max'],3,row)
                    if t==.5:
                        pose=work/(mode+'-pose.svg');pose.write_bytes(exported(edit,'svg',t))
                        art=browser.new_page(viewport={'width':240,'height':160});art.goto(pose.as_uri())
                        svgdiff=difference(ref,pixels(art.screenshot(omit_background=True)));art.close()
                        self.assertLessEqual(svgdiff['max'],3,svgdiff);row['nativeVsPosedSvg']=svgdiff
                native.close();runtime.close()
            print(json.dumps({'comparisons':len(summaries),'maxPremultipliedChannel':max(v['max'] for row in summaries for v in row.values() if isinstance(v,dict))}))
            edit.close()

if __name__=='__main__':unittest.main()
