"""Find the retained Chibi Alien skirt by window, inspect on canvas and use the existing local-review/binding workflow."""
import argparse
import json
from pathlib import Path
import tempfile

from playwright.sync_api import expect,sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from test_export_display import local_editor
from test_material_fusion import cli
from verify_structure import command,write
from vision_anime_editor_check import playback,read,track


def prepare(folder):
    case=HERE/'examples/holdout/material-blind-5/lovelylovely22';ref=read(case/'reference.json')
    project=folder/'character.json';model=import_project(case/'original.svg');write(project,model)
    proposal=folder/'parts.json'
    cli('analyze-anime',project,proposal,'--fusion')
    parts=read(proposal);command(project,[{'op':'structure.import','value':parts}])
    vx,vy,vw,vh=model['view'];w,h=ref['rasterSize'];x,y,r,b=ref['motion']['roi']
    region=[vx+x*vw/w,vy+y*vh/h,vx+r*vw/w,vy+b*vh/h]
    return project,region,ref['motion']['referencePaintId']


def edit(page,project,region,expected,work):
    original=read(project);rev=original['revision']
    scope={'op':'structure.motionTargets','kind':'clothing','region':region,'expectRevision':rev}
    url=page.url+'api/command';answer=page.request.post(url,data=scope).json();first=answer['candidates'][0]
    assert first['part']==expected and first['material']=='unknown' and first['basis']=='material-vote'
    dest=work/'scope.json';cli('motion-targets',project,dest,'--kind','clothing','--region',*region)
    assert read(dest)==answer and page.request.post(url,data={**scope,'region':[0,0,0,0]}).status==400
    page.get_by_text('结构分析与局部确认',exact=True).click()
    summary=page.get_by_text('按动作范围找部件',exact=True);summary.click();panel=summary.locator('..')
    panel.locator('[data-region]').fill(' '.join(map(str,region)));panel.locator('[data-measure]').click()
    expect(panel.locator('[data-options]')).to_have_value(expected,timeout=20000)
    expect(panel.locator('output')).to_contain_text(str(first['outsidePixels']))
    assert read(project)==original
    panel.locator('[data-use]').click();page.wait_for_function('id=>studio.getSelection().includes(id)',arg=expected)
    selected=read(project)
    assert all(selected[k]==original[k] for k in ('source','structure','rig','history','revision'))
    expect(page.locator('[data-part]')).to_have_value(expected)
    parent=panel.locator('..');parent.locator(':scope > label > [data-kind]').select_option('clothing')
    parent.locator(':scope > label > [data-note]').fill('局部检查紫色裙布的原稿绘片')
    parent.locator(':scope > [data-confirm]').click()
    page.wait_for_function('id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"',arg=expected)
    parent.locator(':scope > [data-bind]').click()
    page.wait_for_function('id=>studio.snapshot().rig.skins?.some(s=>s.target===id)',arg=expected)
    rig=page.evaluate('studio.snapshot().rig');page.locator('#undo').click()
    page.wait_for_function('id=>!studio.snapshot().rig.skins?.some(s=>s.target===id)',arg=expected)
    page.locator('#redo').click();page.wait_for_function('id=>studio.snapshot().rig.skins?.some(s=>s.target===id)',arg=expected)
    assert rig==page.evaluate('studio.snapshot().rig')
    page.evaluate('cmd=>studio.dispatch(cmd)',{'op':'batch','commands':track()})
    return {'sourceFingerprint':answer['sourceFingerprint'],'region':region,'candidate':first,
            'sourceKindBeforeConfirmation':'unknown','confirmedMaterial':'clothing','operationSeconds':None}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(temp);project,region,expected=prepare(work)
        with local_editor(browser,project) as page:
            record=edit(page,project,region,expected,work)
            with page.expect_download() as saved:page.locator('#save').click()
            reopened=work/'saved.json';saved.value.save_as(reopened)
        record['frames']=playback(browser,reopened,work,out,'skirt')
        record['cliAndUiEqual']=True;record['bindingUndoRedoEqual']=True
        write(out/'workflow.json',record);print(json.dumps(record,ensure_ascii=False))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);verify(ap.parse_args().out)
