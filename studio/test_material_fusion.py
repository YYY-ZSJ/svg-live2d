"""Exercise two-parser review, local ownership, binding and reopened playback on the original wuhon SVG."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from verify_structure import command,write
from vision_anime_editor_check import live_server,playback,read,track


def cli(*args):
    subprocess.run(['node',str(HERE/'cli.mjs'),*map(str,args)],check=True,stdout=subprocess.DEVNULL)


def candidates(folder,adjacent):
    source=HERE/'examples/holdout/anime-parser-2/wuhon/source.svg'
    project=folder/'source.svgrig.json';write(project,import_project(source))
    first=folder/'anime.json';natural=folder/'natural.json';fused=folder/'fusion.json'
    cli('analyze-anime',project,first);cli('analyze',project,natural,'--offline')
    original=read(first)
    guard=max((p for p in original['parts'] if p['kind']=='face'),key=lambda p:p['observations']['pixels'])
    command(project,[{'op':'structure.import','value':original},{'op':'structure.confirm','id':guard['id'],
                    'value':{'kind':'face'},'note':'本次回归中的局部确认，检查再次计算可保留决定'}])
    cli('review-anime',project,fused,'--expert-file',natural,'--adjacent-paints' if adjacent else '--fusion')
    return project,guard['id'],read(fused)


def edit(page,project,guard,expected):
    panel=page.locator('details').filter(has=page.locator('[data-anime]'))
    panel.locator(':scope > summary').click()
    old=read(project);prior={p['id']:p for p in old['structure']['parts']};rev=old['revision']
    post=lambda route,cmd:page.request.post(route,data={'expectRevision':rev,**cmd})
    conflict=post('/api/command',{'op':'structure.animeRefine','fusion':True,'withoutExpert':True})
    assert conflict.status==400 and '独立解析器' in conflict.json()['error']
    stale=post('/api/preview',{'op':'structure.import','value':{**expected,'sourceFingerprint':'0'*64}})
    assert stale.status==400 and '不同' in stale.json()['error']
    preview=post('/api/preview',{'op':'structure.import','value':expected});assert preview.ok
    assert preview.json()['model']['structure']['materialFusion']==expected['materialFusion']
    assert page.evaluate('studio.snapshot().revision')==rev
    panel.locator('[data-fusion]').check()
    if expected['materialFusion'].get('context'):
        panel.locator('fieldset').filter(has=page.locator('[data-refine]')).get_by_label('材质依据').select_option('adjacent')
    panel.locator('[data-refine]').click()
    page.wait_for_function('!!studio.snapshot().structure.materialFusion',timeout=180000)
    struct=page.evaluate('studio.snapshot().structure');assert struct['materialFusion']==expected['materialFusion']
    observed={p['id']:p for p in struct['parts']}
    assert observed[guard]['status']=='confirmed' and observed[guard]['confirmation']==prior[guard]['confirmation']
    assert not observed[guard].get('fusionReview')
    for p in expected['parts']:
        assert observed[p['id']].get('fusionReview')==p.get('fusionReview'),p['id']
    modified=[p for p in observed.values() if p['kind']!=prior[p['id']]['kind'] and p['kind'] in ('clothing','accessory','skin','hair')]
    selected=max(modified,key=lambda p:p['observations']['pixels'])['id']
    panel.locator('[data-part]').select_option(selected)
    page.wait_for_function('id=>studio.getSelection().includes(id)',arg=selected)
    assert observed[selected]['kind'] in panel.locator('[data-fusion-result]').inner_text()
    page.locator('#undo').click();page.wait_for_function('!studio.snapshot().structure.materialFusion')
    assert page.evaluate('studio.snapshot().structure')==old['structure']
    page.locator('#redo').click();page.wait_for_function('!!studio.snapshot().structure.materialFusion')
    panel.locator('[data-part]').select_option(selected)
    panel.locator(':scope > label > [data-note]').fill('已在原画上检查本例选区，将材质候选用于回放')
    panel.locator(':scope > [data-confirm]').click()
    page.wait_for_function('id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"',arg=selected)
    panel.locator(':scope > [data-bind]').click()
    page.wait_for_function('id=>studio.snapshot().rig.skins?.some(s=>s.target===id)',arg=selected)
    page.evaluate('cmd=>studio.dispatch(cmd)',{'op':'batch','commands':track()})
    return {'guard':guard,'selected':selected,'before':prior[selected]['kind'],'candidate':observed[selected]['kind'],
            'scores':observed[selected]['fusionReview']['scores'],'changedMovableCandidates':len(modified)}


def run(out,adjacent=False):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        folder=Path(temp);project,guard,expected=candidates(folder,adjacent);original=read(project)['source']
        with live_server(project,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True,base_url=url)
            page.goto(url);page.wait_for_function('!!window.studio')
            result=edit(page,project,guard,expected)
            with page.expect_download() as d:page.locator('#save').click()
            saved=folder/'wuhon-fusion.svgrig.json';d.value.save_as(saved);page.close()
            assert read(saved)['source']==original
            result['frames']=playback(browser,saved,folder,out,'fusion');result['browser']=browser.version
        if adjacent:
            (out/'character.svgrig.json').write_bytes(saved.read_bytes())
        else:
            with zipfile.ZipFile(out/'editable-project.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
                z.write(saved,saved.name);z.writestr('CREDITS.txt','570711 by wuhon, CC0: https://openclipart.org/detail/218284/570711\n')
        result.update(weights=expected['materialFusion']['weightsSha256'],review=expected['materialFusion']['counts'],
                      cliAndLiveCandidatesEqual=True,originalPreserved=True,confirmedPreserved=True,undoRedo=True,
                      sourceMismatchRejected=True,expertConflictRejected=True,previewBeforeCommit=True,humanOperationSeconds=None)
        write(out/'editor.json',result)
        print(json.dumps(result,ensure_ascii=False))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);ap.add_argument('--adjacent-paints',action='store_true')
    opts=ap.parse_args();run(opts.out,opts.adjacent_paints)
