"""Exercise the same rest-SVG samples through the file tool, server, and visible Studio control."""
import json
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect,sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from test_export_display import local_editor
from verify_structure import write


PAINT_CASE='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 44">
<defs><linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="9008" x2="9050">
<stop stop-color="white"/><stop offset="1" stop-color="yellow"/></linearGradient></defs>
<rect id="base" width="72" height="44" fill="blue"/>
<path id="veil" d="M4 4h22v19H4z" fill="rgba(255,0,0,.15)"/>
<rect id="mixed" x="37" y="4" width="22" height="19" fill="rgba(255,0,0,.5)"/>
<g transform="translate(-9000 0)"><path id="line" d="M9008 34h42" fill="none" stroke="url(#ink)" stroke-width="5"/></g></svg>'''
PAINT_POINTS=[[10,11],[42,11],[25,34]]


def file_sample(svg,work,points):
    source=work/'figure.svg';source.write_text(svg,encoding='utf8')
    project=work/'figure.json';write(project,import_project(source))
    sample_points=work/'points.json';write(sample_points,points)
    out=work/'samples.json'
    subprocess.run(['node',str(HERE/'cli.mjs'),'source-samples',str(project),str(out),'--points',str(sample_points),'--side','128'],check=True)
    return project,json.loads(out.read_bytes())


REST_ART='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 64 64"><g transform="translate(2 2)"><rect id="paper" width="13" height="15" fill="white"/><rect id="veil" x="20" width="24" height="20" fill="red" opacity=".5"/><path id="ink" d="M32 0h10v20H32z" fill="blue" opacity=".5"/></g></svg>'
REST_POINTS=[[4,4],[24,5],[36,5],[48,48],[54,54]]


def run(work,browser):
    source,points=REST_ART,REST_POINTS
    project,result=file_sample(source,work,points)
    paper,veil,overlap,empty,outside=result['samples']
    assert (paper['target'],paper['alpha'],paper['whiteCompositeRGB'])==('paper',255,[255,255,255])
    assert veil['alpha']==128 and veil['state']=='unresolved-paint' and veil['target'] is None,veil
    assert 190<=overlap['alpha']<=193 and overlap['state']=='unresolved-paint',overlap
    assert empty['state']=='source-empty' and empty['whiteCompositeRGB']==paper['whiteCompositeRGB']
    assert outside['state']=='outside-view' and outside['alpha'] is None
    original=project.read_bytes()
    with local_editor(browser,project) as page:
        revision=result['sourceRevision'];url=page.url+'api/command'
        def request(**opts):
            return page.request.post(url,data={'op':'structure.sampleSource','expectRevision':revision,'points':points,'pixelSize':128,**opts})
        assert request().json()==result
        assert request(points=[]).status==400 and request(expectRevision=revision+1).status==409
        page.get_by_text('结构分析与局部确认',exact=True).click()
        page.get_by_text('检查原画覆盖',exact=True).click()
        panel=page.locator('details').filter(has=page.locator('[data-source-xy]')).last
        stage=panel.locator('svg')
        stage.scroll_into_view_if_needed()
        screen=stage.evaluate("(s)=>{const p=new DOMPoint(4,4).matrixTransform(s.getScreenCTM());return [p.x,p.y]}")
        page.mouse.click(*screen)
        expect(panel.locator('output')).to_have_text('可见绘片 · 覆盖 255/255 · paper',timeout=20000)
        assert project.read_bytes()==original
        panel.get_by_text('选中此绘片',exact=True).click()
        page.wait_for_function("studio.getSelection().includes('paper')")
        page.evaluate("studio.dispatch({op:'style',id:'paper',name:'fill',value:'#008833'})")
        revision=page.evaluate('studio.snapshot().revision')
        after=request().json()
        assert after['sourceFingerprint']!=result['sourceFingerprint'] and after['samples'][0]['whiteCompositeRGB']==[0,136,51]
        page.evaluate("studio.dispatch({op:'undo'})")
        revision=page.evaluate('studio.snapshot().revision')
        assert request().json()['samples']==result['samples']
    _,bg=file_sample(source.replace('<g transform','<style>svg{background-color:white}</style><g transform'),work,[[48,48]])
    assert bg['samples'][0]['alpha']==255 and bg['samples'][0]['state']=='unresolved-paint',bg
    _,observed=file_sample(PAINT_CASE,work,PAINT_POINTS)
    base,mixed,line=observed['samples']
    assert [row['target'] for row in observed['samples']]==['base',None,'line'],observed
    assert base['whiteCompositeRGB'][2]>210 and mixed['state']=='unresolved-paint'
    assert line['alpha']==255 and line['whiteCompositeRGB'][0]==255
    print('原画检查通过：同色白与透明、双层半透明、嵌套坐标、原画纸色、界面点选、文件/API、改稿与撤销')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        run(Path(tmp),browser)
