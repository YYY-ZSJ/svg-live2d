"""Apply a reviewed hair/collar border to a curved editable region on Niabot's actual layered SVG."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from hair_fork_metrics import premul
from import_svg import import_project
from observe import HERE,browser_for,pack
from review_study import write
from test_export_media import truth_page
from test_hair_fork_authored import capture
from verify_material_orders import COHORT
from verify_structure import command
from vision_anime_structure import run as anime
from vision_anime_refine import run as refine

SIZE=(528,640)
PARENT='g5313'
FRONT='path29940'
BACK='path29578'
CLIP='collar-window'
SHAPE='collar-edge'
RULE='turn-under-collar'
SOURCE=COHORT/'niabot/Girl_in_chibi_style.svg'
# Authored once in the source parent's user space. The algorithm receives neither this contour nor the reviewed pair as ground truth.
CONTOUR='M121 206 C133 193 143 193 153 202 Q147 215 130 227 Q114 226 121 206 Z'


def prepare(file):
    model=import_project(SOURCE);model['animation']['duration']=2;model['animation']['loop']=True;write(file,model)
    command(file,[{'op':'stencil.set','id':CLIP,'kind':'clipPath','units':'userSpaceOnUse','shape':{'id':SHAPE,'tag':'path','attrs':{'d':CONTOUR}}},
                  {'op':'param.set','id':'collar','value':{'min':0,'max':1}},
                  {'op':'track','name':'collar','keys':[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,1,'linear'],[2,0]]}])
    model=json.loads(file.read_bytes());model['structure']=anime(file,640);write(file,model)
    model['structure']=refine(file,None,False,None);write(file,model)


def author(browser,file,work):
    process=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(file),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
    try:
        page=browser.new_page(viewport={'width':1400,'height':950});page.goto(process.stdout.readline().strip())
        page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
        section=page.locator('details').filter(has=page.get_by_text('结构分析与局部确认',exact=True)).first
        section.locator('summary').first.click()
        panel=section.locator('fieldset').filter(has=page.get_by_text('原图局部遮挡',exact=True))
        panel.locator('[data-n=basis]').select_option('borderDepth');panel.locator('[data-n=side]').fill('640')
        panel.get_by_role('button',name='推断局部深度').click()
        page.wait_for_function('!!studio.snapshot().structure.borderDepth',timeout=60000)
        cache=page.evaluate('studio.snapshot().structure.borderDepth')
        patch=next(c for c in cache['candidates'] if FRONT in c['frontSources'] and BACK in c['visibleNeighbors'] and c['front']=='hair' and c['behind']=='clothing')
        value={'id':RULE,'parent':PARENT,'lower':BACK,'upper':FRONT,'stencil':CLIP,'parameter':'collar','range':[.4,1]}
        cmd={'op':'structure.bindOrder','basis':cache['basis'],'id':patch['id'],'value':value}
        error=page.evaluate("""async c=>{try{await studio.dispatch(c);return ''}catch(e){return e.message}}""",cmd)
        assert '确认' in error
        panel.locator('[data-n=patch]').select_option(patch['id']);panel.locator('[data-n=note]').fill('人工核对原画，蓝发束在黄色衣领前。')
        panel.locator('[data-n=confirmed]').click()
        crossing=page.locator('details').filter(has=page.get_by_text('局部交叉绘序',exact=True))
        crossing.locator('summary').first.click()
        crossing.locator('[data-evidence]').select_option(index=1)
        crossing.locator('[data-id]').fill(RULE);crossing.locator('[data-parent]').fill(PARENT)
        crossing.locator('[data-lower]').fill(BACK);crossing.locator('[data-upper]').fill(FRONT)
        crossing.locator('[data-stencil]').select_option(CLIP);crossing.locator('[data-param]').select_option('collar')
        crossing.locator('[data-min]').fill('.4');crossing.locator('[data-max]').fill('1')
        crossing.locator('[data-preview]').click()
        assert not page.evaluate('studio.snapshot().rig.crossings?.length')
        crossing.locator('[data-reset]').click();crossing.locator('[data-apply]').click()
        page.wait_for_function('studio.snapshot().rig.crossings?.length===1')
        assert page.evaluate('studio.preview({collar:1}).crossings')==[RULE]
        assert page.evaluate('studio.preview({collar:1}).crossingIssues')=={}
        page.evaluate("studio.dispatch({op:'undo'})");assert not page.evaluate('studio.snapshot().rig.crossings?.length')
        page.evaluate("studio.dispatch({op:'redo'})");assert page.evaluate('studio.preview({collar:1}).crossings')==[RULE]
        crossing.locator('[data-w]').fill(str(SIZE[0]));crossing.locator('[data-h]').fill(str(SIZE[1]))
        crossing.locator('[data-measure]').click()
        page.wait_for_function('!!studio.snapshot().rig.crossings[0].coverage',timeout=30000)
        crossing.locator('[data-clear]').click()
        page.wait_for_function('!studio.snapshot().rig.crossings[0].coverage')
        page.evaluate("studio.dispatch({op:'undo'})")
        assert page.evaluate('studio.snapshot().rig.crossings[0].coverage.pixels')==list(SIZE)
        page.evaluate("studio.dispatch({op:'redo'})");page.evaluate("studio.dispatch({op:'undo'})")
        with page.expect_download() as artifact:page.locator('#save').evaluate('e=>e.click()')
        saved=work/'editable.json';artifact.value.save_as(saved);page.close()
        return saved,patch['id']
    finally:process.terminate();process.wait(timeout=10)


def controls(browser,saved,tmp):
    svg=tmp/'source.svg'
    subprocess.run(['node',str(HERE/'cli.mjs'),'svg',str(saved),str(svg)],check=True,stdout=subprocess.DEVNULL)
    page=browser.new_page(viewport=dict(zip(('width','height'),SIZE)));page.goto(svg.as_uri())
    view=json.loads(saved.read_bytes())['view']
    page.evaluate('([w,h,v])=>{const s=document.documentElement;s.setAttribute("viewBox",v.join(" "));s.setAttribute("width",w);s.setAttribute("height",h);}',[*SIZE,view])
    normal=premul(capture(page))
    span=page.evaluate("""([lower,upper])=>{const a=document.getElementById(lower),b=document.getElementById(upper);
      const list=[...a.parentNode.children];const n=list.indexOf(b)-list.indexOf(a)-1;
      const mark=document.createComment('old');a.before(mark);b.replaceWith(a);mark.replaceWith(b);return n}""",[BACK,FRONT])
    swapped=premul(capture(page))
    page.evaluate("""([parent,id])=>{const root=document.documentElement,p=document.getElementById(parent),edge=document.getElementById(id);
      const m=root.getScreenCTM().inverse().multiply(p.getScreenCTM());const r=document.createElementNS(root.namespaceURI,'path');
      r.setAttribute('d',edge.getAttribute('d'));r.setAttribute('fill','white');
      r.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')');root.replaceChildren(r);}""",[PARENT,SHAPE])
    alpha=np.asarray(capture(page))[:,:,3:]/255;page.close()
    return normal,swapped,alpha,span


def run(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        tmp=Path(folder);file=tmp/'project.json';prepare(file)
        with sync_playwright() as api,browser_for(api) as browser:
            verify(browser,file,tmp,out)


def verify(browser,file,tmp,out):
    saved,patch=author(browser,file,tmp)
    replay(browser,saved,patch,tmp,out)


def replay(browser,saved,patch,tmp,out):
    normal,swapped,alpha,span=controls(browser,saved,tmp)
    assert span>10 and np.any((alpha>0)&(alpha<1))
    local=np.rint(normal*(1-alpha)+swapped*alpha)
    changed=np.max(abs(local-normal),axis=2)>8
    assert int(changed.sum())>10,'独立对照没有产生可见换序'
    player=tmp/'player.html';pack(saved,player);page=truth_page(browser,player,SIZE)
    errors=[];sheet=[]
    for i in [*range(49),12,36,0]:
        t=i/24;report=page.evaluate('t=>renderTruth(t)',t)
        if report['crossings']:assert report['crossingCoverage']=={RULE:'registered-pixels'}
        actual=premul(capture(page));reference=local if report['pose']['collar']>=.4 else normal
        assert report['crossings']==([RULE] if report['pose']['collar']>=.4 else [])
        delta=abs(actual-reference).max(axis=2);errors.append([i,int(np.ceil(delta.max())),int((delta>2).sum()),int((delta>8).sum())])
        if i in (0,12) and len(sheet)<2:sheet.append(actual.astype('uint8'))
    assert report['crossingCoverage']=={}
    page.evaluate('document.querySelector("body>div").style.width="527px"')
    resized=page.evaluate('renderTruth(.5).crossingCoverage');assert resized=={RULE:'vector'},resized
    page.close()
    worst=[max(r[j] for r in errors) for j in (1,2,3)]
    report={'art':'Niabot · Girl in chibi style (CC BY-SA 3.0)','size':SIZE,'reviewedCandidate':patch,'range':[.4,1],
            'coverageCondition':'1×，固定 528 × 640 输出和父局部原姿，重开后使用原画曲线的覆盖采样。改尺寸另测回到矢量。','interveningSourceElements':span,'changedPixelsOver8':int(changed.sum()),'maxAcrossFrames':worst,'perFrame':errors,
            'conditions':'作者指定的局部曲线、材质方向和动画区间。独立原画先后两种实际绘序，按独立光栅化曲线的 alpha 混合。'}
    write(out/'checks.json',report);(out/'editable.svgrig.json').write_bytes(saved.read_bytes())
    Image.fromarray(np.concatenate(sheet,axis=1)).save(out/'poses.png')
    print(report['changedPixelsOver8'],span,worst,flush=True)
    assert worst[0]<=4 and worst[2]==0,worst


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);run(p.parse_args().output)
