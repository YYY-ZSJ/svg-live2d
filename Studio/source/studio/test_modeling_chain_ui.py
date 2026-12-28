"""Build a chain on the original SVG, pick/drag IK on the live stage and inspect painted weights."""
import argparse
import io
import json
import math
from pathlib import Path
import tempfile
import unittest

from playwright.sync_api import sync_playwright
from PIL import Image
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference,pixels

ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 112" preserveAspectRatio="none">
<rect id="paper" width="160" height="112" fill="#eeece4"/>
<path id="arm" d="M25 45Q62 44 94 63L91 69Q60 56 24 54Z" fill="#4e9c99" stroke="#275557"/>
<circle id="joint" r="4" cx="25" cy="50" fill="#edb365"/></svg>'''


def point(svg,p):
    return svg.evaluate('(e,p)=>{const q=new DOMPoint(...p).matrixTransform(e.getScreenCTM());return [q.x,q.y]}',p)


def command(page,cmd):return page.evaluate('c=>studio.dispatch(c)',cmd)


def get_canvas(page):return page.locator('#drawing > svg')


def frame(page,t):
    page.evaluate('t=>studio.seek(t)',t)
    return pixels(page.locator('#drawing').screenshot())


class DirectChain(unittest.TestCase):
    evidence=None
    def test_author_chain_and_ik_without_json_and_compare_restored_player(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);source=work/'arm.svg';source.write_text(ART,encoding='utf8');m=import_project(source)
            m['rig']['parameters']={'shift':{'min':-1,'max':1,'default':0}};m['pose']={'shift':0}
            m['rig']['bones']=[
                {'id':'base','x':15,'y':9,'length':21,'angle':17,'scaleX':1.12,'scaleY':.88,'shear':8},
                {'id':'target-frame','x':91,'y':45,'length':13,'angle':30,'scaleX':1.2,'scaleY':.8,'drivers':{'y':[{'parameter':'shift','gain':6}]}},
            ]
            m['animation']={'duration':2,'loop':True,'tracks':{'shift':[[0,0],[1,1],[2,0]]}}
            file=work/'start.json';file.write_text(json.dumps(m),encoding='utf8')
            editor=work/'edit.html';pack(file,editor,'editor');p=open_page(browser,editor,(1300,900),False)
            # The board uses the same root SVG CSS viewport across independent editor/player layouts.
            css='#board{position:fixed;z-index:12;left:0;top:0;width:480px!important;height:336px!important;box-shadow:none}#handles{display:none!important}'
            p.add_style_tag(content=css);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
            group=p.locator('details').filter(has=p.get_by_label('建模类别')).first
            group.locator('summary').first.click();group.get_by_label('建模类别').select_option('skeleton')
            group.get_by_text('在静止原稿上建立骨链',exact=True).click()
            group.get_by_label('骨链名称',exact=True).fill('limb');group.get_by_label('骨链运动父骨').select_option('base')
            canvas=group.locator('svg[aria-label="原稿骨点"]');canvas.scroll_into_view_if_needed()
            artwork=group.get_by_label('静止骨链画布').locator('div > svg').first
            points=[[25,50],[57,53],[92,64]]
            for pt in points:p.mouse.click(*point(artwork,pt))
            self.assertIn('3',group.get_by_label('待创建骨点').inner_text())
            base=p.evaluate('studio.snapshot().history.cursor')
            group.get_by_role('button',name='创建所画骨链').click()
            p.wait_for_function("studio.observe().modeling.bones['limb-2']")
            self.assertEqual(p.evaluate('studio.snapshot().history.cursor'),base+1)
            rest=p.evaluate("""()=>studio.snapshot().rig.bones.slice(-2).map(b=>{const [a,k,c,d,x,y]=studio.observe().modeling.bones[b.id];return [[x,y],[x+b.length*a,y+b.length*k]]})""")
            self.assertLess(max(math.dist(rest[i][j],points[i+j]) for i in range(2) for j in range(2)),.07)
            command(p,{'op':'skin.set','value':{'id':'art','target':'arm','mesh':{'vertices':[[22,40],[98,40],[98,73],[22,73]],'triangles':[[0,1,2],[0,2,3]]},
                         'vertexWeights':[{'limb-1':3,'limb-2':1},{'limb-2':1},{'limb-2':1},{'limb-1':1}]}})
            group.get_by_label('建模类别').select_option('skin');group.get_by_label('建模条目').select_option('art')
            group.get_by_text('图上编辑骨点与网格',exact=True).click()
            p.wait_for_function("""document.querySelector('[aria-label="当前顶点的影响骨"]').textContent.includes('75%')""",timeout=5000)
            self.assertEqual(group.get_by_label('当前顶点的影响骨').inner_text(),'limb-1 75% · limb-2 25%')
            group.get_by_label('建模类别').select_option('constraint')
            group.get_by_text('在舞台上编辑 IK 目标',exact=True).click()
            group.get_by_label('IK 名称').fill('reach');group.get_by_label('IK 起始骨').select_option('limb-1')
            group.get_by_label('IK 子骨').select_option('limb-2')
            group.get_by_label('IK 目标坐标系').select_option('target-frame')
            group.get_by_role('button',name='在舞台点选目标').click()
            stage=get_canvas(p);wanted=[70,42]
            p.mouse.click(*point(stage,wanted))
            p.wait_for_function("!!studio.observe().modeling.ik.reach")
            diag=p.evaluate('studio.observe().modeling.ik.reach.final')
            self.assertLess(math.dist(diag['target'],wanted),.01);self.assertLess(diag['error'],1e-8)
            if self.evidence:near_image=Image.open(io.BytesIO(p.locator('#board').screenshot())).convert('RGB')
            # Independent inverse of the rotated and non-uniform target frame.
            a=math.radians(30);dx=wanted[0]-91;dy=wanted[1]-45
            expected=[(math.cos(a)*dx+math.sin(a)*dy)/1.2,(-math.sin(a)*dx+math.cos(a)*dy)/.8]
            self.assertLess(math.dist(expected,p.evaluate("studio.snapshot().rig.constraints[0].target")),.01)
            mark=p.locator('[data-ik-target]');goal=p.locator('[data-ik-residual]')
            self.assertLess(math.dist([float(goal.get_attribute(k)) for k in ['x1','y1']],wanted),.01)
            # During a non-neutral, parent-driven target pose, drag rather than editing coordinates.
            p.evaluate('studio.seek(1)');start=point(stage,p.evaluate('studio.observe().modeling.ik.reach.final.target'))
            before=p.evaluate('studio.snapshot().history.cursor');far=[147,91]
            p.mouse.move(*start);p.mouse.down();p.mouse.move(*point(stage,far),steps=6);p.mouse.up()
            p.wait_for_function('n=>studio.snapshot().history.cursor===n+1',arg=before)
            p.evaluate('studio.seek(1)');final=p.evaluate('studio.observe().modeling.ik.reach.final')
            self.assertLess(math.dist(final['target'],far),.015)
            self.assertAlmostEqual(math.dist(final['tip'],far),final['error'],places=4);self.assertGreater(final['error'],25)
            self.assertLess(math.dist([float(mark.get_attribute(k)) for k in ['cx','cy']],far),.015)
            if self.evidence:far_image=Image.open(io.BytesIO(p.locator('#board').screenshot())).convert('RGB')
            actual=p.evaluate("studio.snapshot().rig.constraints[0].target")
            command(p,{'op':'undo'});self.assertLess(math.dist(p.evaluate("studio.snapshot().rig.constraints[0].target"),expected),.01)
            command(p,{'op':'redo'});self.assertEqual(actual,p.evaluate("studio.snapshot().rig.constraints[0].target"))
            group.get_by_text('在舞台上编辑 IK 目标',exact=True).click()
            p.locator('[aria-label="舞台骨架与 IK"]').wait_for(state='detached')
            saved=work/'saved.json'
            with p.expect_download() as dl:p.locator('#save').click()
            dl.value.save_as(saved)
            times=[0,.5,1,1.5,2];warm=[frame(p,t) for t in times]
            player=work/'play.html';pack(saved,player,'player');other=open_page(browser,player,(1300,900),False);other.add_style_tag(content=css)
            self.assertEqual(max(difference(frame(other,t),f)['max'] for t,f in zip(times,warm)),0)
            self.assertGreater(difference(warm[0],warm[2])['over8'],5);self.assertEqual(warm[0].tobytes(),warm[-1].tobytes())
            self.assertEqual(errors,[])
            results={'chainHistory':1,'nearResidual':diag['error'],'unreachableResidual':final['error'],
                     'motionPixels':difference(warm[0],warm[2])['over8'],'playerPairs':len(times),'playerMaxChannelError':0}
            if self.evidence:
                out=self.evidence;out.mkdir(parents=True,exist_ok=True)
                sheet=Image.new('RGB',(near_image.width+far_image.width,near_image.height),'white')
                sheet.paste(near_image,(0,0));sheet.paste(far_image,(near_image.width,0));sheet.save(out/'ik-stage.png')
                (out/'chain.svgrig.json').write_bytes(saved.read_bytes())
                (out/'check.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
            print(json.dumps(results))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--evidence',type=Path)
    DirectChain.evidence=parser.parse_args().evidence
    unittest.main(argv=[__file__])
