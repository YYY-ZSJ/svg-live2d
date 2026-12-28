"""Run the two registered whole-art cases through local Studio, history and playback."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from export_media import export
from observe import HERE,browser_for
from paired_paint_playback import comparison,comparison_image,sample
from prepare_paired_paint_holdout import prepare
from replay_native_pairs import original_and_mask
from score_hair_continuations import write_json
from test_continuation_play import editor,error_for,exec_cmd,rig
from verify_native_pairs import observe,score

PARENT=HERE/'examples/continuation-evidence/native-pairs/results'
TRACK=[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]


def independent(browser,work,out,path):
    camera=json.loads((path/'camera.json').read_bytes())
    report,doc=observe(browser,work,path/'scene.svg','front',864)
    result,c=score(report,json.loads((path/'reference.json').read_bytes()))
    assert c and result['accepted']=={'right':1,'wrong':0,'missing':0,'falsePairs':[],'misses':[]},result
    cmd={'op':'structure.nativePairImport','value':report}
    subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(doc),'-'],input=json.dumps(cmd).encode(),check=True,stdout=subprocess.DEVNULL)
    pg=editor(browser,work,doc,'ftolosa-source')
    pg.locator('select[data-link]').select_option(c['id']);pg.locator('input[data-driver]').fill('swing')
    note=pg.get_by_role('textbox',name='确认依据',exact=True).first
    note.fill('按可见两段和作者原画复核；闭合马尾轮廓采用两点直轴控制')
    pg.locator('[data-hair-preview]').click()
    error=pg.locator('#msg').inner_text();assert '闭合中线' in error,error
    traces={v['id']:np.array(v['points']) for v in report['visible']}
    trace,end=c['ends'][0];root=traces[trace][0 if end else -1]
    points=np.concatenate([traces[id_] for id_,_ in c['ends']]);tip=points[np.argmax(np.linalg.norm(points-root,axis=1))]
    pg.get_by_text('手动指定驱动轴',exact=True).click()
    for name,p in [('root',root),('tip',tip)]:pg.locator('[data-axis-'+name+']').fill(', '.join(map(str,p)))
    pg.locator('[data-hair-bind]').click();r=rig(pg);assert r.get('curves'),pg.locator('#msg').inner_text()
    exec_cmd(pg,{'op':'batch','commands':[{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'swing','keys':TRACK}]})
    before=out/'before.svgrig.json'
    with pg.expect_download() as d:pg.locator('#save').evaluate('b=>b.click()')
    d.value.save_as(before);pg.close()
    return before,path/'scene.svg',{'size':camera['size'],'fill':camera['authorFill'],'parts':[c['part'],c['owner']],
        'id':c['id'],'allowance':camera['sourceStrokeWidthPx']/2+1,
        'assistance':{'selectedForeground':'front','acceptedHairPair':c['id'],'materialOwnerInputToAnalyzer':False,
                      'pairScore':result,'firstFailedBind':error,'subsequentOperatorAxis':[root.tolist(),tip.tolist()]}}


def review(browser,work,before,out,case):
    active=work/'active.json';shutil.copyfile(before,active)
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(active),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        origin=server.stdout.readline().strip();pg=browser.new_page(viewport={'width':1240,'height':900});pg.goto(origin)
        pg.wait_for_function('!!window.studio');pg.evaluate('studio.pause()')
        pg.locator('summary').filter(has_text='结构分析与局部确认').click()
        pg.locator('select[data-link]').select_option(case['id']);pg.get_by_text('共同运动的填色',exact=True).click()
        note=pg.get_by_role('textbox',name='确认依据',exact=True).first
        note.fill('复核原稿两段黑线和可见填色的共同边界；保留其他独立图形')
        with pg.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.measurePairMaterials',timeout=180000) as response:
            pg.locator('[data-fill-measure]').click()
        assert response.value.ok,response.value.text()
        e=response.value.json();write_json(out/'measurement.json',e);target=case['fill']
        checked=pg.locator('[data-fill-rows] input:checked')
        proposed=checked.evaluate_all('items=>items.map(el=>el.value)')
        if target not in [q['target'] for q in e['candidates']]:
            raise AssertionError('原作者填色没有进入可确认候选 '+target)
        for item in pg.locator('[data-fill-rows] input').all():item.set_checked(item.input_value()==target)
        old=rig(pg);rev=pg.evaluate('studio.snapshot().revision')
        confirm={'op':'structure.pairMaterials','id':case['id'],'evidence':e,'targets':[target],'note':'复核原稿边缘'}
        update={'op':'structure.bindConnection','id':case['id'],'materialsOnly':True}
        occupied={'op':'meshLink.set','value':{'id':'existing-owner','sourceKind':'curve','source':old['curves'][0]['id'],'target':target}}
        conflict=error_for(pg,{'op':'batch','commands':[occupied,confirm,update]})
        assert '已有独立材质绑定' in conflict and rig(pg)==old and pg.evaluate('studio.snapshot().revision')==rev,conflict
        invalid=error_for(pg,{**confirm,'targets':[case['parts'][0]]})
        assert '边缘证据' in invalid,invalid
        pg.locator('[data-fill-preview]').click()
        assert '草案' in pg.locator('#msg').inner_text() and pg.evaluate('studio.snapshot().revision')==rev,pg.locator('#msg').inner_text()
        pg.get_by_role('button',name='返回文档',exact=True).click();pg.locator('[data-fill-apply]').click()
        pg.wait_for_function("studio.snapshot().rig.meshLinks.some(l=>l.evidence?.materialRole==='paired-fill')")
        new=rig(pg);assert [v['target'] for v in new['meshLinks'] if v.get('evidence',{}).get('materialRole')=='paired-fill']==[target]
        for key in ['spine','controls','widths','tolerance','evidence']:
            assert old['curves'][0].get(key)==new['curves'][0].get(key),key
        assert pg.evaluate('studio.snapshot().animation.tracks.swing')==TRACK
        exec_cmd(pg,{'op':'undo'});assert rig(pg)==old
        exec_cmd(pg,{'op':'redo'});assert rig(pg)==new
        stale=error_for(pg,{'op':'structure.pairMaterials','id':case['id'],'evidence':e,'targets':[target],'note':'stale'})
        assert '版本' in stale,stale
        snapshot=pg.evaluate('studio.snapshot()')
        assert snapshot['source']==json.loads(before.read_bytes())['source']
        retained=next(c for c in snapshot['structure']['connections'] if c['id']==case['id'])['review']['materials']
        scope={k:e[k] for k in ['sourceMeasurement','candidateCountMeasured','nativeEdgePrefilter','unsupportedPaints'] if k in e}
        assert all(retained[k]==v for k,v in scope.items())
        saved=out/'after.svgrig.json'
        with pg.expect_download() as d:pg.locator('#save').evaluate('b=>b.click()')
        d.value.save_as(saved);pg.close()
        pg=editor(browser,work,saved,'reopened');assert rig(pg)==new and pg.evaluate('studio.snapshot().source')==snapshot['source'];pg.close()
        return saved,{'measurementSuggested':e['suggested'],'prechecked':proposed,'operatorConfirmed':[target],
            'sourcePrerequisites':case['assistance'],'unchangedCurveDriversAndGain':True,'draftUndoRedoReopen':True,
            'staleEvidence':stale,'invalidOwner':invalid,'conflictingBindingRollback':conflict,'svgUnchanged':True,**scope}
    finally:server.terminate();server.wait(timeout=15)


def verify(out,authors,video):
    for author in authors:
        dest=out/author;dest.mkdir(parents=True,exist_ok=True)
        path=prepare(dest/'input') if author=='ftolosa' else None
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp)
            if author=='ftolosa':
                before,scene,case=independent(browser,work,dest,path)
            else:
                before=PARENT/'openmoji/reviewed.svgrig.json';scene=PARENT/'independent/arc-2/scene.svg'
                chosen=json.loads((PARENT/'openmoji/checks.json').read_bytes())['choice']
                case={'size':[576,576],'fill':'native-path-1','parts':chosen['parts'],'id':chosen['connection'],'allowance':9,
                      'assistance':{'selectedForeground':'front','acceptedHairPair':chosen['connection'],'source':'c194497 reviewed source pair'}}
            after,reviewed=review(browser,work,before,dest,case)
            write_json(dest/'editor.json',reviewed);case['original'],case['frontMask']=original_and_mask(browser,scene,case['size'],'front')
            a,first=sample(browser,work,before,case);b,second=sample(browser,work,after,case)
            check=comparison(a,b,case);comparison_image(first,second,dest/'poses.png')
            write_json(dest/'playback.json',{'camera':case['size'],'allowancePx':case['allowance'],'before':a,'after':b,'gates':check})
            print(author,check,flush=True)
        if video:
            width,height=case['size']
            # The public MP4 exporter pads odd dimensions to an even canvas.
            export(after,dest/'after.mp4',{'format':'mp4','width':width,'height':height,'fps':24})
            if author=='ftolosa':export(before,dest/'before.mp4',{'format':'mp4','width':width,'height':height,'fps':24})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    parser.add_argument('--case',action='append',choices=['openmoji','ftolosa']);parser.add_argument('--video',action='store_true')
    args=parser.parse_args();verify(args.out.resolve(),args.case or ['openmoji','ftolosa'],args.video)
