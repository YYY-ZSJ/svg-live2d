"""Review a flattened character at its original samples, then edit and reopen the reconstructed paths."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from test_export_display import local_editor
from test_raster_alpha import paint
from verify_structure import write
from vision_capture import source_page,pixels
from vision_raster_observation import restore


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder);src=work/'wuhon-source.json';model=import_project(HERE/'examples/holdout/anime-parser-2/wuhon/source.svg');write(src,model)
        input_image=work/'original.png'
        with source_page(src,model['view'],192,offline=True) as (drawing,_,_):Image.fromarray(pixels(drawing)).save(input_image)
        with sync_playwright() as api,browser_for(api) as browser:exercise(work,src,input_image,browser,out)


def exercise(work,src,input_image,browser,out):
    project=work/'reconstructed.svgrig.json'
    with local_editor(browser,src) as ui:
        panel=ui.locator('details').filter(has=ui.locator('[data-anime]'));panel.locator(':scope > summary').click()
        panel.locator('[data-raster-fusion]').check()
        with ui.expect_download(timeout=180000) as saved:panel.locator('[data-image]').set_input_files(input_image)
        saved.value.save_as(project)
    m=json.loads(project.read_bytes());s=m['structure'];ref=s['reference']
    assert s['materialFusion']['counts'] and ref['inputEvidence']=='original-raster-rgb'
    assert all(p['visible']['source']=='reconstructed-visible-region' for p in s['parts'])
    rgb,codes,table=restore(m,ref)
    assert (rgb==Image.open(input_image)).all() and set(table.values())=={p['id'] for p in s['parts']}
    dest=work/'again.json'
    subprocess.run(['node',str(HERE/'cli.mjs'),'review-anime',str(project),str(dest),'--fusion'],check=True,stdout=subprocess.DEVNULL)
    again=json.loads(dest.read_bytes())
    assert again['parts']==s['parts'] and again['materialFusion']==s['materialFusion']
    # Changing the observation must invalidate review independently of changing the drawing.
    m['provenance']['rasterObservation']['regionIds'].reverse()
    try:restore(m,ref)
    except ValueError as exc:assert '变化' in str(exc)
    else:raise AssertionError('a changed source-region map was accepted')
    _,paths=paint(browser,work,project,edit=True)
    with local_editor(browser,project) as editor:
        target=editor.locator('#drawing path').first.get_attribute('id')
        editor.evaluate("id=>studio.dispatch({op:'style',id,name:'fill',value:'#153f9d'})",target)
        revision=editor.evaluate('studio.snapshot().revision')
        response=editor.request.post(editor.url+'api/command',data={'op':'structure.animeRefine','fusion':True,'expectRevision':revision})
        assert response.status==400 and '源绘图或资源发生变化' in response.json()['error'],response.text()
        assert editor.evaluate('studio.snapshot().revision')==revision
    result={'source':'wuhon flattened PNG, 192px long side','sourcePngSha256':ref['imageSha256'],'rgbSha256':ref['rgbSha256'],
            'width':rgb.shape[1],'height':rgb.shape[0],'editablePaths':paths,'reconstructedRegions':len(table),
            'observationBytesInJson':len(json.dumps(m['provenance']['rasterObservation'])),
            'regionIdsMatch':True,'repeatScoresAndPartsEqual':True,'staleSourceRejected':True,
            'observationTamperRejected':True,'undoRedoAndIndependentReopen':True,'humanSeconds':None}
    write(out/'checks.json',result);print(result)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);verify(ap.parse_args().out)
