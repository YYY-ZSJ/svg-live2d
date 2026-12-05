"""Rebuild an omitted source group through the editor, after the registered prediction."""
import argparse
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from check_workflow import CASE, ROOT, browser_for, import_project, open_page, pack, picture, screenshot, diff

def exercise(out):
    freeze=json.loads((CASE/'freeze.json').read_text('utf8'))
    motion=json.loads((CASE/'reference.json').read_text('utf8'))['motion']
    base=import_project(CASE/freeze['original'])
    assert base['source']['sha256']==freeze['originalSha256']
    with TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(tmp);source=tmp/'source.json';candidates=tmp/'prediction.json';analyzed=tmp/'analyzed.json'
        source.write_text(json.dumps(base),encoding='utf8')
        subprocess.run(['node',str(ROOT/'cli.mjs'),'analyze',source,candidates,'--project',analyzed],check=True,stdout=subprocess.DEVNULL)
        analysis=json.loads(candidates.read_text('utf8'))
        predicted=sum(p['kind']=='accessory' for p in analysis['parts']);assert predicted==0
        edit=tmp/'edit.html';pack(analyzed,edit,'editor')
        ui=open_page(browser,edit,(1000,800),capture=False)
        group=motion['foregroundGroup'];ui.locator('#search').fill(group)
        ui.locator('#layerList').get_by_role('button',name=group,exact=True).click()
        panel=ui.locator('details').filter(has=ui.get_by_text('结构分析与局部确认',exact=True));panel.locator('summary').click()
        form=panel.locator('fieldset').filter(has=ui.get_by_text('从选区补建部件',exact=True))
        form.locator('[data-name]').fill('ornament');form.locator('[data-kind]').select_option('accessory')
        for field,key in [('root','referenceRoot'),('tip','referenceTip')]:
            form.locator('[data-'+field+']').fill(', '.join(map(str,motion[key])))
        form.locator('[data-note]').fill('从原画局部确认可见发饰和转轴')
        form.get_by_role('button',name='保存选区为部件').click()
        state=ui.evaluate("studio.snapshot().structure.parts.find(p=>p.id==='review/ornament')")
        assert state and state['targets']==[group] and state['inference'] is None
        panel.locator('[data-driver]').fill('sway')
        panel.locator('[data-preview]').click()
        assert not ui.evaluate("studio.snapshot().rig.bones?.length")
        panel.locator('[data-return]').click();panel.locator('[data-bind]').click()
        has_bone="Boolean(studio.snapshot().rig.bones?.some(b=>b.id==='auto/review/ornament'))"
        assert ui.evaluate(has_bone);ui.locator('#undo').click();assert not ui.evaluate(has_bone)
        ui.locator('#redo').click();assert ui.evaluate(has_bone)
        ui.evaluate("""keys=>studio.dispatch({op:'batch',commands:[{op:'track',name:'sway',keys},
            {op:'style',id:'path6070',name:'fill',value:'#aad4d9'}]})""",[[t,v,'linear'] for t,v in motion['keys']])
        with ui.expect_download() as saving:ui.locator('#save').click()
        saved=tmp/'reviewed.json';saving.value.save_as(saved);ui.close()
        manual=tmp/'manual.html';player=tmp/'player.html';pack(CASE/'replay/wikipe.svgrig.json',manual);pack(saved,player)
        a=open_page(browser,manual,(400,760));b=open_page(browser,player,(400,760))
        maximum=0;pixels=0;frames=1+motion['fps']*motion['seconds'];extremes=[]
        for i in range(frames):
            t=i/motion['fps']
            assert abs(a.evaluate('t=>studio.seek(t).pose.sway',t)-b.evaluate('t=>studio.seek(t).pose.sway',t))<1e-9
            image=picture(screenshot(b));m=diff(picture(screenshot(a)),image)
            maximum=max(maximum,m['max_rgb']);pixels=max(pixels,m['pixels_gt2'])
            if t in (0,1,3,4):extremes.append(image.crop(tuple(motion['roi'])))
        assert maximum==0
        from PIL import Image
        w,h=extremes[0].size;sheet=Image.new('RGB',(w*len(extremes),h))
        for i,img in enumerate(extremes):sheet.paste(img,(i*w,0))
        sheet.save(out/'review-poses.png')
        # Save only the actual authored part and comparison. The stand-alone source is reproducible above.
        return {'preRegistration':freeze['originalSha256'],'automaticAccessoryCount':predicted,'localDecision':state,
                'interaction':{'operator':'Codex controlled UI','localPartRecords':1,'sharedSourceGroup':group,
                    'axisEndpointsSupplied':2,'realPersonTimeSeconds':None},'frames':frames,'fps':motion['fps'],
                'maxRgbDifferenceFromManual':maximum,'maxPixelsGreaterThanTwo':pixels,'bindingUndoRedo':True,'downloadReopen':True}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);args=p.parse_args()
    args.out.mkdir(exist_ok=True,parents=True);report=exercise(args.out)
    (args.out/'review.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    print({k:report[k] for k in ['automaticAccessoryCount','frames','maxRgbDifferenceFromManual']})
