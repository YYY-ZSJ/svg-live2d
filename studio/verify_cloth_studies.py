"""Reopen an editable garment with a refused contact and rerun its original poses from the Studio panel."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE, rule, write_report
from observe import browser_for
from test_cloth_exposure import check_in_panel, player
from test_cloth_transfer import read
from test_creation_chain import capture
from verify_cloth_contact_points import narrow_sleeve


def field(page,key):
    return page.locator(f'[data-e="{key}"]')


def verify(browser,tmp,out):
    name='left-sleeve';root=EVIDENCE/'sobek-flower'
    case=read(root/'freeze.json')['cases'][name]
    raw=read(root/'confirmed-span'/name/(name+'.svgrig.json'))
    spec={**rule(name,'material-contour',case),'contourMode':'source-span'}
    view={'id':name,'view':case['view'],'width':case['pixels'],'height':case['pixels']}
    page=player(browser,tmp,'unsaved',raw,'editor')
    full=page.evaluate('r=>studio.exposure(r)',spec)
    assert full['proposal']['spanWindow'] and not full['fullRestCheck']['changedPixels']
    spec=narrow_sleeve(spec)
    first=page.evaluate('r=>studio.exposure(r)',spec)
    assert first['rejectedContours'][0]['code']=='grid-edge'
    check_in_panel(page,spec)
    assert not field(page,'apply').is_enabled()
    _,before=capture(page,tmp/'before.zip',view,spec['times'])
    field(page,'rest').fill('{"slide":0}');spec['rest']={'slide':0}
    field(page,'save-study').click()
    assert page.evaluate('studio.snapshot().exposureStudies')==[spec]
    assert not page.evaluate('studio.snapshot().exposures?.length??0')
    page.locator('#undo').click();assert not page.evaluate('studio.snapshot().exposureStudies')
    page.locator('#redo').click();assert page.evaluate('studio.snapshot().exposureStudies')==[spec]
    stored=out/'sobek-pending-contact.svgrig.json'
    with page.expect_download() as download:page.locator('#save').click()
    download.value.save_as(stored);page.close()
    saved=read(stored)
    assert saved['source']==raw['source'] and saved['history']['cursor']==raw['history']['cursor']+1
    cli=['node',str(Path(__file__).resolve().parent/'cli.mjs')]
    project=tmp/'command-edit.svgrig.json';project.write_bytes(stored.read_bytes())
    updated={**spec,'evidence':spec['evidence']+' 程序化复查。'}
    command=json.dumps({'op':'exposure.saveStudy','rule':updated,'expectRevision':saved['revision']},ensure_ascii=False).encode()
    draft=tmp/'draft.json'
    subprocess.run([*cli,'preview',project,'-',draft],input=command,check=True,capture_output=True)
    assert read(draft)['exposureStudies']==[updated] and read(project)['exposureStudies']==[spec]
    subprocess.run([*cli,'apply',project,'-'],input=command,check=True,capture_output=True)
    assert read(project)['exposureStudies']==[updated]
    subprocess.run([*cli,'undo',project],check=True,capture_output=True)
    assert read(project)['exposureStudies']==[spec]
    editor=player(browser,tmp,'reopened',raw,'editor')
    editor.locator('#file').set_input_files(stored)
    editor.wait_for_function('studio.snapshot().exposureStudies?.length===1')
    editor.locator('details').filter(has=field(editor,'analyze')).locator('summary').click()
    field(editor,'load-study').click()
    assert field(editor,'source-span').is_checked() and json.loads(field(editor,'roi').input_value())==spec['roi']
    assert json.loads(field(editor,'rest').input_value())==spec['rest'] and not field(editor,'apply').is_enabled()
    field(editor,'analyze').click()
    field(editor,'diagnosis').wait_for()
    with editor.expect_download() as download:field(editor,'report').click()
    downloaded=tmp/'recheck.json';download.value.save_as(downloaded);report=read(downloaded)
    assert report['proposal'] is None and report['rejectedContours']==first['rejectedContours']
    assert report['rule']==spec and len(report['samples'])==len(spec['times'])
    field(editor,'forget-study').click()
    assert editor.evaluate('studio.snapshot().exposureStudies')==[]
    editor.locator('#undo').click();assert editor.evaluate('studio.snapshot().exposureStudies')==[spec]
    # Removing the source is a normal editing action; the independent study can be re-pointed afterwards.
    editor.evaluate("id=>studio.dispatch({op:'delete',id})",case['material'])
    field(editor,'load-study').click()
    issue=editor.locator('#msg').inner_text();assert case['material'] in issue and '不存在' in issue
    editor.locator('#undo').click();field(editor,'load-study').click()
    assert '可重新检查' in editor.locator('#msg').inner_text()
    editor.close()
    independent=player(browser,tmp,'player',saved)
    _,after=capture(independent,tmp/'after.zip',view,spec['times']);independent.close()
    delta=[int(np.any(a!=b,axis=2).sum()) for a,b in zip(before,after)]
    assert max(delta)==0
    old=read(EVIDENCE/'patterned-kimono'/'confirmed-span'/'piping'/'piping.svgrig.json')
    legacy=player(browser,tmp,'confirmed',old,'editor')
    legacy.locator('details').filter(has=field(legacy,'analyze')).locator('summary').click()
    assert field(legacy,'studies').input_value()=='applied/cloth-contact'
    field(legacy,'load-study').click()
    assert field(legacy,'forget-study').is_disabled()
    field(legacy,'save-study').click()
    copy=legacy.evaluate('studio.snapshot()')
    assert copy['exposureStudies']==[old['exposures'][0]['rule']] and copy['exposures']==old['exposures']
    legacy.close()
    return {'reopenedRule':spec,'rejectedContours':report['rejectedContours'],'legacyRuleImported':True,
            'sourceUnchanged':True,'recheckedPoses':len(report['samples']),'independentPlayerChangedPixelsPerPose':delta,
            'saveUndoRedoAndRemoveUndo':True,'cliPreviewApplyUndo':True,'missingTargetDiagnostic':issue,'realUserMinutes':None}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as scratch,sync_playwright() as api,browser_for(api) as driver:
        data=verify(driver,Path(scratch),out);write_report(out/'saved-study.json',data)
        print(data)
