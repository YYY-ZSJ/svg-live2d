"""Drive three local picks in live Studio, preserve negative findings, edit the original and replay complete characters."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from export_media import export
from import_svg import import_project
from observe import HERE,browser_for
from score_hair_continuations import write_json
from test_ridge_paint_service import edited_take,take
from verify_native_surface_spans import STUDY,points_for
from verify_rgb_ridges import STUDY as FEN,insert_disk
from verify_semantic_contacts import STUDY as ADAM


def place(page,points):
    stage=page.get_by_label('在原画中依次点前件和两侧可见端点')
    stage.scroll_into_view_if_needed()
    for i,p in enumerate(points):
        page.locator('[data-s="role"]').select_option(str(i))
        xy=stage.evaluate('(s,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [p.x,p.y];}',p)
        page.mouse.click(*(round(n) for n in xy))
        if i==0:page.locator('[data-s="zoom"]').select_option('8')
    with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.surfaceSpan',timeout=90000) as response:
        page.get_by_role('button',name='核对三处原画').click()
    assert response.value.ok,response.value.text()
    return response.value.json()


def record(page,note):
    page.locator('[data-s="note"]').fill(note)
    with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.spanReview') as response:
        page.get_by_role('button',name='保存局部判断').click()
    assert response.value.ok,response.value.text()
    page.wait_for_function('n=>studio.snapshot().structure?.spanReviews?.some(r=>r.note===n)',arg=note)
    return page.evaluate('n=>studio.snapshot().structure.spanReviews.find(r=>r.note===n)',note)


def posted(page,command):
    return page.evaluate("""async cmd=>{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...cmd,expectRevision:studio.snapshot().revision})});return [r.status,(await r.json()).error];}""",command)


def check_video(output,name,size):
    args=['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,r_frame_rate,nb_frames,duration','-of','json']
    stream=json.loads(subprocess.check_output([*args,str(output/(name+'.mp4'))]))['streams'][0]
    assert [stream['width'],stream['height']]==size and stream['codec_name']=='h264'
    assert stream['nb_frames']=='48' and stream['r_frame_rate']=='24/1' and float(stream['duration'])==2
    f=output/'checks.json';write_json(f,{**json.loads(f.read_bytes()),'video':stream})


def verify(browser,work,original,spec,case,negative,output):
    scene=work/'scene.svg';project=work/'live.json';disk=case['disk'];size=spec['pixels']
    insert_disk(original,scene,disk,max(spec['view'][2:])/max(size));write_json(project,import_project(scene))
    output.mkdir(parents=True,exist_ok=True)
    app=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        page=browser.new_page(viewport={'width':1250,'height':880},device_scale_factor=1);page.goto(app.stdout.readline().strip())
        page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
        title=page.get_by_text('在原画上点三处核对连接',exact=True);title.click()
        page.locator('[data-s="size"]').fill(str(max(size)))
        v=place(page,points_for(spec,case))
        assert v['front']=='test-front' and v['status']==case['expected'] and v['target']==case.get('expectedSource'),v
        assert v['semanticHair']=='unknown' and v['basis']=='operator-three-points' and v['nativePixelRoute']['samples']>=2
        first=record(page,'按原稿前件和两侧可见像素核对实际贯通区域')
        page.evaluate("studio.dispatch({op:'undo'})");assert not page.evaluate('studio.snapshot().structure?.spanReviews?.length')
        page.evaluate("studio.dispatch({op:'redo'})");page.reload();page.wait_for_function('studio?.snapshot().structure?.spanReviews?.length===1')
        title.click();page.wait_for_function('r=>document.querySelector(\'[data-s="info"]\').textContent.includes(r)',arg=v['reason'])
        if v['target']:
            page.get_by_role('button',name='选中核实贯通的源绘片').click()
            page.wait_for_function('id=>studio.getSelection().includes(id)',arg=v['target'])
        else:assert page.get_by_role('button',name='选中核实贯通的源绘片').is_disabled()
        # Inspecting a saved source after automatic structural reanalysis preserves the operator's review.
        page.evaluate("studio.dispatch({op:'structure.analyze'})")
        assert page.evaluate('studio.snapshot().structure.spanReviews[0]')==first
        record(page,'重开后核实了现有原稿');old=posted(page,{'op':'structure.spanReview','value':v,'decision':'reviewed','note':'检查旧版本'})
        assert old[0]>=400 and '重新核对' in old[1],old
        negative_record=None
        if negative:
            page.locator('[data-s="records"]').select_option('');bad=place(page,points_for(spec,negative))
            assert bad['status']==negative['expected'] and bad['nativePixelRoute'] is None,bad
            negative_record=record(page,'同一复合绘片的两个端点在遮挡内仍不贯通')
            assert negative_record['decision']=='uncertain'
            with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('remove') is True):
                page.get_by_role('button',name='移除此记录').click()
            page.wait_for_function('studio.snapshot().structure.spanReviews.length===1')
            page.evaluate("studio.dispatch({op:'undo'})")
            assert page.evaluate('studio.snapshot().structure.spanReviews.length')==2
            page.locator('[data-s="records"]').select_option(first['id'])
        page.locator('details').filter(has=title).last.screenshot(path=str(output/'studio-review.png'),animations='disabled')
        assert page.evaluate('studio.snapshot().source')==import_project(scene)['source']
        edit={'op':'style','id':v['target'],'name':'fill','value':'#8055b9'} if v['target'] else None
        changed=None
        if edit:
            page.evaluate('c=>studio.dispatch(c)',edit)
            page.wait_for_function('document.querySelector(\'[data-s="select"]\').disabled')
            changed=posted(page,{'op':'structure.spanReview','id':first['id'],'decision':'reviewed','note':'旧来源'})
            assert changed[0]>=400 and '重新核对' in changed[1],changed
            page.evaluate("studio.dispatch({op:'undo'})")
            page.wait_for_function('!document.querySelector(\'[data-s="select"]\').disabled')
        page.close()
    finally:app.terminate();app.wait(timeout=15)
    motion=take(browser,work,original,scene,project,output,disk,size)
    edited=edited_take(browser,work,original,scene,project,output,disk,size,edit) if edit else None
    write_json(output/'checks.json',{'operatorClicks':3,'newSourceMaterialOrHairSemanticsInferred':False,'measured':v,
        'negativeRecorded':negative_record,'operatorTime':None,'undoRedoReopenAndRescan':True,'oldRevisionRejected':old,
        'changedSourceRejected':changed,'restSvgPreserved':True,'replay':motion,'sourceEdit':edited})
    print(original.name,v['status'],v['nativePixelRoute']['lengthPx'],motion['originalDiskPx'],flush=True)
    return output,('edited' if edit else 'reviewed'),size


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--video',action='store_true')
    parser.add_argument('--case',choices=['xox','schoolgirl','fen']);args=parser.parse_args()
    xox=json.loads((STUDY/'protocol.json').read_bytes())['holdout']
    adam=json.loads((ADAM/'protocol.json').read_bytes())['independent']
    cases=[(STUDY/'xox.svg',xox,xox['cases'][0],xox['cases'][3]),
        (ADAM/'schoolgirl.svg',{'view':adam['svgView'],'pixels':adam['pixels']},
         {'disk':adam['disks'][1],'endsPx':[[171,152],[180,125]],'expected':'existing-paint','expectedSource':'path12691'},None),
        (FEN/'fen.svg',{'view':[0,0,296,283],'pixels':[592,566]},
         {'disk':[192,171,16],'endsPx':[[175,175],[185,154]],'expected':'transparent-opening'},None)]
    rendered=[]
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
        for original,spec,case,negative in cases:
            if args.case and original.stem!=args.case:continue
            work=Path(t)/original.stem;work.mkdir()
            rendered.append(verify(browser,work,original,spec,case,negative,args.output.resolve()/original.stem))
    if args.video:
        for output,name,(w,h) in rendered:
            export(output/(name+'.svgrig.json'),output/(name+'.mp4'),{'format':'mp4','width':w,'height':h,'fps':24})
            check_video(output,name,[w,h])
