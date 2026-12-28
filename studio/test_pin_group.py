"""A single driver rotates separated fills while both a middle and a front paint stay in place."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from import_svg import import_project
from observe import browser_for,open_page,pack
from review_study import read,write
from rig_browser import snapshot
from test_export_media import difference,pixels,screenshot_surface,truth_page
from test_structure_pin import display_point,drag,panel_on
from test_pin_suggest import terminals

ART="""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 192" width="256" height="192">
<g id="cloth" transform="translate(4 10)"><path id="panel" fill="#197478" d="M40 64 Q125 45 207 66 L190 117 Q113 130 42 105Z"/></g>
<rect id="sash" x="98" y="35" width="24" height="114" rx="9" fill="#39346c"/>
<g id="metal" transform="translate(20 -4) scale(.75 1)"><circle id="clasp" fill="#fcc54c" cx="120" cy="104" r="15"/></g>
<path id="hand" fill="#c14656" d="M115 26 H149 L139 159 H118Z"/></svg>"""


def pose_draft(page,box,svg):
    field=box.locator('[data-pose-file]')
    angle=-32.5
    rotation=f'rotate({angle} 42.25 93) '
    posed=ART.replace('transform="translate',f'transform="{rotation}translate')
    def load(text):
        field.set_input_files(dict(name='第二姿势.svg',mimeType='image/svg+xml',buffer=text.encode('utf8')))
    # No preselected leaf. The draft contains two moved shapes on opposite sides of a static sash.
    box.locator('[data-extend]').click()
    page.mouse.click(*display_point(svg,[107,100]))
    page.mouse.click(*display_point(svg,[78,99]))
    box.locator('[data-extend]').click()
    expect(box.locator('[data-name]')).to_have_text('原稿')
    load(posed)
    expect(box.locator('[data-name]')).to_contain_text('panel + clasp')
    expect(box.locator('[data-info]')).to_contain_text('最大偏差')
    axis=terminals(svg)
    assert axis[0]==[42.25,93] and float(box.locator('[data-range]').input_value())==angle
    load(posed.replace(rotation,'',1))
    expect(box.locator('[data-info]')).to_contain_text('刚性')
    assert terminals(svg)==axis
    load(posed.replace('id="clasp"','id="other"'))
    expect(box.locator('[data-info]')).to_contain_text('找不到可测')
    load(posed.replace('<g id="cloth"','<script>alert(1)</script><g id="cloth"'))
    expect(box.locator('[data-info]')).to_contain_text('主动')
    assert terminals(svg)==axis
    load(posed)
    expect(box.locator('[data-info]')).to_contain_text('最大偏差')
    snapshot(page,'pose-fit')
    return axis


def edit(browser,folder):
    art=folder/'original.svg';art.write_text(ART,'utf8')
    model=import_project(art)
    path=folder/'original.json';write(path,model)
    editor=folder/'editor.html';pack(path,editor,'editor')
    page=open_page(browser,editor,(1260,876),False)
    page.set_default_timeout(7000)
    page.context.set_offline(True)
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    box,svg=panel_on(page)
    page.mouse.click(*display_point(svg,[78,99]))
    box.locator('[data-kind]').select_option('clothing')
    drag(page,svg,[40,96],[191,98])
    axis=terminals(svg)
    page.keyboard.down('Control')
    page.mouse.click(*display_point(svg,[107,100]))
    page.keyboard.up('Control')
    expect(box.locator('[data-name]')).to_contain_text('panel + clasp')
    assert terminals(svg)==axis
    extend=box.locator('[data-extend]')
    extend.click()
    page.keyboard.down('Shift')
    page.mouse.click(*display_point(svg,[107,100]))
    expect(box.locator('[data-info]')).to_contain_text('祖先和后代')
    expect(box.locator('[data-apply]')).to_be_disabled()
    page.mouse.click(*display_point(svg,[107,100]))
    page.keyboard.up('Shift')
    extend.click()
    expect(box.locator('[data-apply]')).to_be_enabled()
    assert terminals(svg)==axis and page.evaluate('studio.snapshot().revision')==model['revision']
    axis=pose_draft(page,box,svg)
    assert page.evaluate('studio.snapshot().revision')==model['revision']
    snapshot(page,'group-ready')
    box.locator('[data-apply]').click()
    saved=page.evaluate('studio.snapshot()')
    assert saved['source']==model['source'] and saved['revision']==model['revision']+1
    assert [s['target'] for s in saved['rig']['skins']]==['panel','clasp']
    assert len(saved['rig']['bones'])==1
    pin=saved['rig']['bones'][0]
    assert abs(pin['x']-42.25)<1e-8 and abs(pin['y']-93)<1e-8
    assert saved['rig']['parameters']['motion']['max']==33
    page.locator('#undo').click()
    assert page.evaluate('studio.snapshot().rig')==model['rig']
    page.locator('#redo').click()
    assert page.evaluate('studio.snapshot().rig')==saved['rig']
    with page.expect_download() as task:page.locator('#save').evaluate('b=>b.click()')
    path=folder/'saved.json';task.value.save_as(path);page.close()
    pack(path,editor,'editor')
    page=open_page(browser,editor,(390,844),False)
    box,svg=panel_on(page)
    box.locator('[data-old]').select_option('review/pin-panel')
    expect(box.locator('[data-name]')).to_contain_text('panel + clasp')
    assert terminals(svg)==axis
    box.locator('[data-old]').select_option('')
    expect(box.locator('[data-reload]')).to_be_disabled()
    page.mouse.click(*display_point(svg,[132,92]))
    drag(page,svg,[130,48],[126,133])
    new_axis=terminals(svg)
    box.locator('[data-old]').select_option('review/pin-panel')
    assert new_axis!=axis and terminals(svg)==new_axis
    expect(box.locator('[data-name]')).to_contain_text('hand')
    expect(box.locator('[data-info]')).to_contain_text('将解除')
    box.locator('[data-focus]').click()
    box.locator('[data-reload]').click()
    expect(box.locator('[data-name]')).to_contain_text('panel + clasp')
    assert terminals(svg)==axis
    box.locator('[data-focus]').click()
    assert box.evaluate('b=>b.scrollWidth<=b.clientWidth&&b.scrollHeight<=b.clientHeight')
    snapshot(page,'group-reopen')
    page.keyboard.press('Escape')
    assert page.evaluate('studio.snapshot().rig')==saved['rig']
    page.evaluate("""()=>studio.dispatch({op:'batch',commands:[
      {op:'motion-settings',duration:2,loop:true},
      {op:'track',name:'motion',keys:[[0,0],[.5,20],[1,0],[1.5,-20],[2,0]]}
    ]})""")
    final=folder/'group.svgrig.json'
    with page.expect_download() as task:page.locator('#save').evaluate('b=>b.click()')
    task.value.save_as(final);page.close()
    assert not errors,errors
    return final


def compare(browser,file):
    html=file.with_suffix('.html')
    pack(file,html)
    page=truth_page(browser,html,(1024,768))
    oracle=browser.new_page(viewport={'width':1024,'height':768})
    oracle.set_content('<style>body{margin:0}svg{display:block;width:1024px;height:768px}</style>'+ART)
    bone=read(file)['rig']['bones'][0]
    frames=[]
    for i in range(49):
        t=i/24
        actual=screenshot_surface(page,t)
        angle=page.evaluate('t=>renderTruth(t).pose.motion',t)
        if i%12==0:assert angle==[0,20,0,-20,0][i//12]
        oracle.evaluate("""([x,y,a])=>{
          for(const id of ['cloth','metal']){
            const g=document.getElementById(id);g.dataset.rest??=g.getAttribute('transform');
            g.firstElementChild.removeAttribute('transform');
            g.setAttribute('transform','rotate('+a+' '+x+' '+y+') '+g.dataset.rest);
          }
        }""",[bone['x'],bone['y'],angle])
        ref=pixels(oracle.screenshot(omit_background=True))
        # A second native SVG uses a child transform, leaving the parent's transform intact.
        # Compare both reference paintings to each other at every subpixel edge.
        oracle.evaluate("""([x,y,a])=>{
          const rotation=new DOMMatrix().translate(x,y).rotate(a).translate(-x,-y);
          for(const id of ['cloth','metal']){
            const g=document.getElementById(id);
            g.setAttribute('transform',g.dataset.rest);
            const m=DOMMatrix.fromMatrix(g.transform.baseVal.consolidate().matrix);
            const local=m.inverse().multiply(rotation).multiply(m);
            g.firstElementChild.setAttribute('transform','matrix('+[local.a,local.b,local.c,local.d,local.e,local.f].join(' ')+')');
          }
        }""",[bone['x'],bone['y'],angle])
        child=pixels(oracle.screenshot(omit_background=True))
        frames.append({'frame':i,'angle':angle,**difference(actual,child),
                       'outerGroup':difference(actual,ref),'nativePair':difference(child,ref)})
    page.close();oracle.close()
    return {'size':[1024,768],'fps':24,'driver':bone['id'],'sourceOrder':['panel','sash','clasp','hand'],'frames':frames}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    out=parser.parse_args().output;out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as api,browser_for(api) as browser:
        final=edit(browser,out);result=compare(browser,final)
        write(out/'measurement.json',result)
        print('peak',max(f['max'] for f in result['frames']),'over8',sum(f['over8'] for f in result['frames']))
        assert all(f['over8']==0 and f['outerGroup']==f['nativePair'] for f in result['frames'])
