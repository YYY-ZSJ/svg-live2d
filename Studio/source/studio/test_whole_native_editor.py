"""From the whole untouched Studio canvas to a reviewed editable pair on the registered independent work."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from export_media import export
from import_svg import import_project
from observe import HERE,browser_for
from paired_paint_playback import comparison,comparison_image,sample
from replay_native_pairs import original_and_mask
from score_hair_continuations import write_json
from test_continuation_play import exec_cmd,rig
from verify_native_pairs import score
from verify_paired_materials import TRACK,review


def choose_and_bind(browser,work,dest,scene,reference,side,*,authored_outlines=False):
    file=work/'active.json';write_json(file,import_project(scene))
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(file),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        page=browser.new_page(viewport={'width':1240,'height':900});page.goto(server.stdout.readline().strip())
        page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
        page.get_by_text('检查遮挡下的原生笔触',exact=True).click()
        assert page.locator('[data-ss="front"]').input_value()==page.locator('[data-ss="back"]').input_value()==''
        page.locator('[data-ss="size"]').fill(str(side))
        if authored_outlines:page.get_by_label('核对现有色片的轮廓').check()
        with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('whole') is True,timeout=180000) as response:
            page.get_by_text('从整幅原稿寻找遮挡与端点',exact=True).click()
        result=response.value.json();assert response.value.ok,result
        automatic=result['automatic'];assert automatic
        assert page.get_by_label('整图查到的前件').input_value()=='/auto'
        page.get_by_text('记录所选前件的配对',exact=True).click()
        page.wait_for_function('!!studio.snapshot().structure?.hairTracks?.nativePairScopes')
        exec_cmd(page,{'op':'undo'});assert not page.evaluate('!!studio.snapshot().structure?.hairTracks?.nativePairScopes')
        exec_cmd(page,{'op':'redo'});before=page.evaluate('studio.snapshot().revision')
        _,c=score(automatic,reference);assert c
        page.get_by_text('结构分析与局部确认',exact=True).click()
        page.locator('select[data-link]').select_option(c['id']);page.locator('input[data-driver]').fill('swing')
        if authored_outlines:
            stored=page.evaluate('id=>studio.snapshot().structure.connections.find(r=>r.id===id)',c['id'])
            assert stored['outlineWitnesses']==c['outlineWitnesses'] and stored.get('outlinePath')==c.get('outlinePath')
            assert all(w['source'] in page.locator('[data-hair-picture]').locator('..').inner_text() for w in c['outlineWitnesses'])
        page.get_by_role('textbox',name='确认依据',exact=True).first.fill('对照作者原画复核这一对发纹；若为闭合轮廓则在静止原画指定驱动轴')
        page.locator('[data-hair-preview]').click()
        page.wait_for_function("['草案','闭合中线','中线回折'].some(s=>document.querySelector('#msg').textContent.includes(s))")
        message=page.locator('#msg').inner_text();axis=None
        if '草案' not in message:
            assert '闭合中线' in message or '中线回折' in message,message
            traces={v['id']:np.array(v['points']) for v in automatic['visible']}
            id_,end=c['ends'][0];root=traces[id_][0 if end else -1];points=np.concatenate([traces[x] for x,_ in c['ends']])
            tip=points[np.argmax(np.linalg.norm(points-root,axis=1))];axis=[root.tolist(),tip.tolist()]
            page.get_by_text('手动指定驱动轴',exact=True).click()
            for k,p in zip(['root','tip'],axis):page.locator('[data-axis-'+k+']').fill(', '.join(map(str,p)))
            page.locator('[data-hair-preview]').click()
            page.wait_for_function("document.querySelector('#msg').textContent.includes('草案')")
        assert '草案' in page.locator('#msg').inner_text() and page.evaluate('studio.snapshot().revision')==before,page.locator('#msg').inner_text()
        page.get_by_role('button',name='返回文档',exact=True).click();page.locator('[data-hair-bind]').click()
        page.wait_for_function('studio.snapshot().rig.curves?.length===1')
        refs=rig(page)['curves'][0]['evidence'];assert refs.get('controlAxis',{}).get('axis')==axis
        if authored_outlines:assert refs['source']=='reviewed-strokes-and-authored-fill-boundary'
        exec_cmd(page,{'op':'batch','commands':[{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'swing','keys':TRACK}]})
        path=dest/'paired.svgrig.json'
        with page.expect_download() as d:page.locator('#save').evaluate('n=>n.click()')
        d.value.save_as(path);page.close()
        return path,c,{'automaticForegrounds':automatic['frontDiscovery']['possibleForegrounds'],'noInputFront':True,
                       'selectedAfterViewingAuthorReference':c['id'],'candidateCount':len(automatic['connections']),
                       'savedAutomaticScanAndUndoRedo':True,'initialBindResponse':message,'operatorAxis':axis,
                       **({'reviewedOutlineWitnesses':c['outlineWitnesses'],'outlineKnots':len(c.get('outlinePath',[])),
                           'boundSource':refs['source']} if authored_outlines else {})}
    finally:server.terminate();server.wait(timeout=15)


def verify(out,video):
    # The first registered placement with a correct automatically proposed pair was arc-1.
    data=out/'annie-inputs/arc-1';dest=out/'annie-replay';dest.mkdir(exist_ok=True)
    cam=json.loads((data/'camera.json').read_bytes());ref=json.loads((data/'reference.json').read_bytes())
    scene=data/'scene.svg'
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);source,c,record=choose_and_bind(browser,work,dest,scene,ref,864)
        cfg={'parts':[c['part'],c['owner']],'id':c['id'],'fill':cam['authorFill'],'allowance':cam['sourceStrokeWidthPx']/2+1,
             'size':cam['size'],'assistance':record}
        chosen,reviewed=review(browser,work,source,dest,cfg)
        cfg['original'],cfg['frontMask']=original_and_mask(browser,scene,cfg['size'],'front')
        base,one=sample(browser,work,source,cfg);fixed,two=sample(browser,work,chosen,cfg)
        comparison_image(one,two,dest/'poses.png')
        write_json(dest/'checks.json',{'editor':reviewed,'before':base,'after':fixed,'gates':comparison(base,fixed,cfg)})
    if video:export(chosen,dest/'replay.mp4',{'format':'mp4','width':cam['size'][0],'height':cam['size'][1],'fps':24})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);parser.add_argument('--video',action='store_true')
    args=parser.parse_args();verify(args.out.resolve(),args.video)
