"""Compare native compound contours on an analytical drawing and both full Julio replays."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from paired_paint_playback import comparison_image,isolated_alpha
from replay_native_pairs import paint_effect
from score_hair_continuations import write_json
from test_continuation_play import editor,exec_cmd
from test_export_media import difference,screenshot_surface,truth_page

STUDY=HERE/'examples/continuation-evidence/authored-outline'
SOURCE=STUDY/'replay/julio/after.svgrig.json'
QUERY={'contour':'path618','subpath':12,'pixelSize':864,'splitId':'reviewed-hair-shade'}


def fixture(browser,work):
    art=work/'holes.svg'
    art.write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64">
      <defs><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
      <rect width="96" height="64" fill="white"/>
      <g transform="translate(2 0)"><path id="compound" fill="#19385e" fill-rule="evenodd"
        d="M6 8h40v40h-40z m10 10h20v20h-20z M56 8h12v12h-12z M74 8h12v12h-12z"/></g>
      <rect x="75" y="7" width="15" height="16" fill="#aaa"/>
      <path id="gradient-pair" fill="url(#g)" d="M4 52h16v8H4z M36 52h16v8H36z"/>
      <path id="translucent" opacity=".5" d="M60 50h16v10H60z M70 50h16v10H70z"/>
    </svg>''',encoding='utf8')
    doc=work/'holes.json';write_json(doc,import_project(art));html=work/'holes.html';pack(doc,html)
    page=open_page(browser,html,(800,600),False);records=[]
    for index,lost,added,enabled in [(1,0,400,False),(2,144,0,True),(3,0,0,True)]:
        q={'contour':'compound','subpath':index,'pixelSize':96,'splitId':'part'}
        r=page.evaluate('q=>studio.sourceStroke(q)',q)
        assert r['counts']=={'lost':lost,'added':added,'changed':0} and ('command' in r['separation'])==enabled,r['counts']
        records.append({'index':index,'counts':r['counts'],'restPeak':r['separation']['peak'],'canSeparate':enabled})
    for target in ['gradient-pair','translucent']:
        r=page.evaluate('q=>studio.sourceStroke(q)',{'contour':target,'subpath':1,'splitId':'part','pixelSize':96})
        assert 'command' not in r['separation'] and r['separation']['overTolerance']>0
        records.append({'target':target,'counts':r['counts'],'restPeak':r['separation']['peak'],
                        'overTolerance':r['separation']['overTolerance'],'canSeparate':False})
    for query in [{'contour':'compound','subpath':4},{'contour':'compound','subpath':1,'splitId':'compound'}]:
        assert page.evaluate("async q=>{try{await studio.sourceStroke(q);return false}catch(e){return Boolean(e.message)}}",query)
    page.close();return records


def download(page,path):
    with page.expect_download() as dl:page.locator('#save').click()
    dl.value.save_as(path)


def make_project(browser,work,out):
    pg=editor(browser,work,SOURCE,'original');raw=pg.evaluate('studio.source()')
    query=pg.evaluate('q=>studio.sourceStroke(q)',QUERY)
    assert query['subpathCount']==18 and query['separation'].get('command')
    box=pg.locator('details').filter(has=pg.locator(':scope > summary',has_text='检查复合路径的填色和孔洞')).last
    box.locator('summary').first.click()
    pg.locator('[data-contour-id]').fill(QUERY['contour']);pg.locator('[data-contour-index]').fill(str(QUERY['subpath']))
    pg.locator('[data-contour-new]').fill(QUERY['splitId']);pg.locator('[data-contour-size]').fill(str(QUERY['pixelSize']))
    pg.locator('[data-contour-run]').click();pg.wait_for_function("!document.querySelector('[data-contour-apply]').disabled")
    assert str(query['counts']['lost']) in box.locator('output').inner_text()
    box.locator('[data-contour-view] svg').screenshot(path=str(out/'contour.png'))
    pg.locator('[data-contour-apply]').click()
    assert pg.evaluate('studio.source()')!=raw
    pg.locator('#undo').click();assert pg.evaluate('studio.source()')==raw
    pg.locator('#redo').click()
    assert pg.evaluate('async c=>{try{await studio.dispatch(c);return false}catch(e){return e.message.includes("冲突")}}',query['separation']['command'])
    source=pg.evaluate("studio.snapshot().rig.meshLinks.find(x=>x.target==='path612').source")
    exec_cmd(pg,{'op':'meshLink.set','value':{'id':'reviewed-shadow-link','sourceKind':'curve','source':source,
        'target':QUERY['splitId'],'render':'path','evidence':{'basis':'manual-review','sourceContour':12,'note':'检验已登记的暗部子路径能否与主填色共同运动'}}})
    project=out/'after.svgrig.json';download(pg,project)
    previous=pg.evaluate('studio.source()');exec_cmd(pg,{'op':'style','id':QUERY['splitId'],'name':'fill','value':'#72394b'})
    edited=pg.evaluate('studio.source()');exec_cmd(pg,{'op':'undo'});assert pg.evaluate('studio.source()')==previous
    exec_cmd(pg,{'op':'redo'});assert pg.evaluate('studio.source()')==edited
    amended=work/'edited-project.json';download(pg,amended);pg.close()
    reopened=editor(browser,work,amended,'reopened')
    assert reopened.evaluate('studio.source()')==edited and reopened.evaluate("studio.snapshot().rig.meshLinks.some(x=>x.target==='reviewed-hair-shade')")
    reopened.close()
    query.pop('overlay');query['separation'].pop('command')
    return project,amended,query


def render_track(browser,work,project,name,targets,*,inspect_all=False):
    html=work/(name+'.html');pack(project,html);page=truth_page(browser,html,(864,864))
    poses={};hashes=[];measure={};rest=None
    for frame in [*range(49),36,12,0]:
        image=screenshot_surface(page,frame/24)
        digest=hashlib.sha256(image.astype('uint8').tobytes()).hexdigest()
        if len(hashes)==49:
            assert digest==hashes[frame];continue
        hashes.append(digest)
        if frame in (0,12,36,48):poses[frame]=image
        if inspect_all or frame in (0,12,36):
            contribution=np.abs(paint_effect(page,image,targets)).max(axis=2)>8
            alpha=isolated_alpha(page,'path612')
            outside=contribution&(alpha!=255)
            if rest is None:rest=outside
            measure[str(frame)]={'visibleContribution':int(contribution.sum()),'outsideFill':int(outside.sum()),
                                 'newOutsideFill':int((outside&~rest).sum())}
            if inspect_all:
                measure[str(frame)]['overTransparent']=int((contribution&(alpha<=8)).sum())
                measure[str(frame)]['overPartial']=int((outside&(alpha>8)).sum())
                fringe=cv2.dilate((alpha>8).astype('uint8'),np.ones((3,3),np.uint8))
                measure[str(frame)]['beyondPixelFringe']=int((contribution&(fringe==0)).sum())
    assert hashes[0]==hashes[-1]
    page.close();return poses,{'poses':measure,'frameSha256':hashes,'repeatSeeks':[36,12,0]}


def verify(out):
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);checks=fixture(browser,work)
        b,amended,detail=make_project(browser,work,out)
        # The file entry point independently boots a player and executes the same public query.
        q=work/'query.json';raw=work/'file-result.json';write_json(q,QUERY)
        subprocess.run(['node',str(HERE/'cli.mjs'),'source-stroke',str(SOURCE),str(q),str(raw)],check=True)
        file=json.loads(raw.read_bytes());assert file['counts']==detail['counts'] and file['id']==detail['id']
        a=SOURCE;frames_a,ra=render_track(browser,work,a,'a',['path618'])
        frames_b,rb=render_track(browser,work,b,'b',['path618',QUERY['splitId']])
        previous=json.loads((STUDY/'replay/julio/other-paint.json').read_bytes())['path618']
        controls=json.loads((STUDY/'compound'/'player-comparison.json').read_bytes())
        assert controls['archived']['poses']==previous, '历史画幅或原始记录发生变化'
        assert ra['poses']==controls['current']['poses'], '现行像素归属算法未复现同一原件的对照'
        rest=difference(frames_a[0],frames_b[0]);comparison_image(frames_a,frames_b,out/'poses.png')
        html=work/'amended-player.html';pack(amended,html);player=truth_page(browser,html,(864,864))
        change={str(t):difference(frames_b[t],screenshot_surface(player,t/24)) for t in (0,12,36)};player.close()
        assert all(record['over8']>0 for record in change.values())
        report={'camera':[864,864],'degrees':[-14,14],'fps':24,'controls':'same-source-curve','fixture':checks,
            'query':detail,'A':ra,'B':rb,'neutral':rest,'editedReopenPlayer':change,'undoRedo':True,'staleRejected':True,
            'bothExtremesImproved':all(rb['poses'][str(i)]['newOutsideFill']<ra['poses'][str(i)]['newOutsideFill'] for i in (12,36)),
            'neutralPass':rest['max']<=2,'humanSeconds':None}
        write_json(out/'checks.json',report)
        print('neutral',rest,'A',ra['poses'],'B',rb['poses'],flush=True)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);verify(ap.parse_args().output.resolve())
