"""Author linear/radial material on the graph and compare transformed native gradients throughout motion."""
import json
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference,pixels,screenshot_surface,truth_page

HEAD='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="240" height="160">'
SHAPE='<g transform="translate(7 2)"><path id="cloth" d="M15 14Q48 2 97 26L93 51Q57 75 19 56Z" stroke-width="8" STYLES/></g>'
SIZE=(240,160)
def fixture(work):
    svg=work/'ink.svg';svg.write_text(HEAD+SHAPE.replace('STYLES','fill="#425760"')+'</svg>',encoding='utf8')
    m=import_project(svg);m['rig']['parameters']={'roll':{'min':-20,'max':20}};m['rig']['bone']={'id':'root','members':['cloth'],'pivot':[58,40],'roll':'roll'}
    m['pose']={'roll':0};m['animation']={'duration':2,'loop':True,'tracks':{'roll':[[0,0,'linear'],[.5,15,'linear'],[1.5,-12,'linear'],[2,0]]}}
    src=work/'source.json';src.write_text(json.dumps(m),encoding='utf8');return src
def native_source(linear,radial):
    settings=lambda kv:' '.join(k+'="'+str(v)+'"' for k,v in kv.items())
    inks=('<linearGradient id="ink" gradientUnits="objectBoundingBox" spreadMethod="reflect" gradientTransform="rotate(12 .5 .5)" '+settings(linear)+'>'
          '<stop stop-color="#865c8b" stop-opacity=".58" offset="0"/><stop stop-color="#e8a850" offset="1"/></linearGradient>'
          '<radialGradient id="shine" href="#ink" gradientUnits="userSpaceOnUse" spreadMethod="pad" gradientTransform="rotate(-8 54 35)" '+settings(radial)+'/>' )
    return HEAD+'<defs>'+inks+'</defs><g id="pivot">'+SHAPE.replace('STYLES','fill="url(#ink)" stroke="url(#shine)"')+'</g></svg>'
class GradientUI(unittest.TestCase):
    def test_drag_create_inherit_stop_edit_and_motion(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);src=fixture(work);html=work/'edit.html';pack(src,html,'editor')
            page=open_page(browser,html,(1320,820),False);page.set_default_timeout(6500)
            original=page.evaluate('studio.source()');page.evaluate("studio.select('cloth')")
            page.get_by_text('SVG 对象与资源',exact=True).click();page.get_by_text('绘制线性或径向渐变',exact=True).click()
            def f(n):return page.get_by_label(n,exact=True)
            board=page.locator('svg[aria-label="渐变坐标画布"]')
            def drag(k,x,y):
                f('当前渐变控制点').select_option(k);board.scroll_into_view_if_needed()
                a,b=board.locator('[data-control="'+k+'"]').evaluate("""(h,[x,y])=>{const m=h.getScreenCTM();
                    return [[h.cx.baseVal.value,h.cy.baseVal.value],[x,y]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y]})}""",[x,y])
                page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=6);page.mouse.up()
                return json.loads(f('渐变坐标（JSON）').input_value())
            f('渐变资源 ID').fill('ink');f('着色对象 ID').fill('cloth')
            f('坐标单位').select_option('objectBoundingBox');f('渐变扩展方式').select_option('reflect')
            f('渐变变换').fill('rotate(12 .5 .5)');f('首色标颜色').fill('#59808a');f('末色标颜色').fill('#e8a850')
            f('渐变坐标（JSON）').fill('{"x1":0.1,"y1":0.13,"x2":0.9,"y2":0.35}')
            linear=drag('end',.78,.7);self.assertAlmostEqual(linear['x2'],.78,delta=.012);self.assertAlmostEqual(linear['y2'],.7,delta=.012)
            page.get_by_role('button',name='在原画预览渐变').click();self.assertEqual(page.evaluate('studio.source()'),original)
            page.get_by_role('button',name='返回原画',exact=True).click();page.get_by_role('button',name='保存渐变并着色').click()
            f('渐变资源 ID').fill('shine');f('渐变种类').select_option('radialGradient');f('继承渐变 ID（可留空）').fill('ink')
            f('坐标单位').select_option('userSpaceOnUse');f('渐变扩展方式').select_option('pad')
            f('渐变变换').fill('rotate(-8 54 35)');f('着色属性').select_option('stroke')
            f('渐变坐标（JSON）').fill('{"cx":52,"cy":34,"r":27,"fx":40,"fy":26,"fr":3}')
            drag('center',54,35);drag('radius',84,35);radial=drag('focus',46,24)
            for k,v in [('cx',54),('cy',35),('r',30),('fx',46),('fy',24)]:self.assertAlmostEqual(radial[k],v,delta=.8)
            page.get_by_role('button',name='保存渐变并着色').click()
            f('渐变资源 ID').fill('ink');f('渐变资源 ID').press('Tab')
            page.get_by_role('button',name='选择渐变并编辑色标').click()
            page.get_by_text('渐变、裁剪与蒙版',exact=True).click()
            f('所选渐变的色标序号').fill('0');f('位置（0 至 1）').fill('0');f('色标颜色').fill('#865c8b');f('不透明度').fill('.58')
            page.get_by_role('button',name='修改色标',exact=True).click();self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),3)
            final=page.evaluate('studio.source()')
            with page.expect_download() as dl:page.locator('#save').evaluate('e=>e.click()')
            saved=work/'saved.json';dl.value.save_as(saved);page.close()
            pack(saved,html,'editor');again=open_page(browser,html,(1100,800),False);self.assertEqual(again.evaluate('studio.source()'),final)
            for _ in range(3):again.locator('#undo').click()
            self.assertEqual(again.evaluate('studio.source()'),original)
            for _ in range(3):again.locator('#redo').click()
            self.assertEqual(again.evaluate('studio.source()'),final)
            pack(saved,html,'player');player=truth_page(browser,html,SIZE)
            raw=work/'native.svg';raw.write_text(native_source(linear,radial),encoding='utf8')
            native=browser.new_page(viewport={'width':240,'height':160});native.goto(raw.as_uri())
            errors=[]
            for t,angle in [(0,0),(.5,15),(1.5,-12),(2,0)]:
                native.evaluate("v=>document.getElementById('pivot').setAttribute('transform','rotate('+v+' 58 40)')",angle)
                truth=pixels(native.screenshot(omit_background=True))
                out=again.evaluate("async t=>Array.from(new Uint8Array(await(await studio.exportMedia({format:'png',time:t,width:240,height:160})).arrayBuffer()))",t)
                errors.extend([difference(screenshot_surface(player,t),truth),difference(pixels(bytes(out)),truth)])
            worst=max(v['max'] for v in errors);self.assertLessEqual(worst,3,errors)
            print(json.dumps({'independentFrames':4,'maxChannelDifference':worst,'editedStopsInheritedByRadial':True}))

if __name__=='__main__':unittest.main()
