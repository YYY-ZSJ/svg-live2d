"""Test point-level material decisions on real shared source paths in Studio."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

from playwright.sync_api import expect,sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from source_samples import sample
from test_export_display import local_editor
from test_workspace_recovery import cli
from verify_structure import command,write
from vision_anime_structure import run as analyze_anime

COHORT=HERE/'examples/holdout/material-seed-transfer'


def read(path):
    return json.loads(path.read_bytes())


def inspect_points(project,model,case,rows,work):
    w,h=read((COHORT/case)/'reference.json')['rasterSize'];vx,vy,vw,vh=model['view']
    points=[[vx+(r['xy'][0]+.5)*vw/w,vy+(r['xy'][1]+.5)*vh/h] for r in rows]
    source=sample(project,points,max(w,h),islands=True)
    check=work/'points.json';write(check,points);output=work/'samples.json'
    subprocess.run(['node',str(HERE/'cli.mjs'),'source-samples',str(project),str(output),'--points',str(check),
                    '--side',str(max(w,h)),'--islands'],check=True)
    assert read(output)==source and all(r['target']==rows[0]['target'] for r in source['samples'])
    return source


def mark_in_editor(page,project,name,out,source,rows):
    addr=page.url+'api/command';rev=read(project)['revision'];target=rows[0]['target']
    request={'op':'structure.sampleSource','expectRevision':rev,'points':[s['point'] for s in source['samples']],
             'islands':True,'pixelSize':max(source['size'])}
    assert page.request.post(addr,data=request).json()==source
    page.get_by_text('结构分析与局部确认',exact=True).click()
    summary=page.get_by_text('检查原画覆盖',exact=True);summary.click();panel=summary.locator('..')
    kinds=[]
    for row,ref in zip(source['samples'],rows):
        kind=ref['reference']
        if kind in kinds:continue
        panel.locator('[data-source-xy]').fill(', '.join(map(str,row['point'])))
        panel.get_by_text('检查此点',exact=True).click()
        expect(panel.locator('[data-save]')).to_be_enabled(timeout=30000)
        island=source['islands'][row['island']]
        expect(panel.locator('[data-support]')).to_contain_text(str(island['supportPixels']))
        panel.locator('[data-kind]').select_option(kind);panel.locator('[data-note]').fill('依据已登记原稿可见点 '+kind)
        panel.locator('svg').screenshot(path=str(out/(name+'-'+kind+'.png')))
        panel.locator('[data-save]').click();kinds.append(kind)
        page.wait_for_function('n=>studio.snapshot().structure.paintWitnesses?.length===n',arg=len(kinds))
    marked=read(project)['structure']['paintWitnesses'];assert [r['kind'] for r in marked]==kinds
    assert len({r['islandSha256'] for r in marked})==(1 if name=='salvor' else 2)
    assert not any(t==target for t,*_ in cli('material-input',project)['owners'])
    if name=='salvor':
        state=page.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',target)
        assert state=='conflicting-visible-points',state
        failed=page.request.post(page.url+'api/preview',data={'op':'structure.bind','id':target,'expectRevision':read(project)['revision']})
        assert failed.status==400 and '冲突' in failed.json()['error'],failed.text()
    rank=page.request.post(addr,data={'op':'structure.motionTargets','expectRevision':read(project)['revision'],
                  'kind':kinds[0],'region':source['islands'][0]['bounds'],'limit':64}).json()
    assert not any(r['part']==target for r in rank['candidates'])
    matches=[r for r in rank['geometryOnly'] if r['part']==target]
    assert matches and matches[0]['pointMaterials']==sorted(kinds),matches
    panel.locator('[data-local]').click()
    expect(page.locator('[data-rs="target"]')).to_have_value(target)
    page.wait_for_function('id=>studio.getSelection().includes(id)',arg=target)
    panel.locator('[data-remove]').click()
    page.wait_for_function('n=>studio.snapshot().structure.paintWitnesses.length===n',arg=len(kinds)-1)
    page.evaluate('studio.dispatch({op:"undo"})');assert marked==read(project)['structure']['paintWitnesses']
    page.evaluate('studio.dispatch({op:"redo"})');assert len(read(project)['structure']['paintWitnesses'])==len(kinds)-1
    page.evaluate('studio.dispatch({op:"undo"})')
    page.evaluate('studio.dispatch({op:"structure.analyze"})');assert marked==read(project)['structure']['paintWitnesses']
    page.evaluate('studio.dispatch({op:"undo"})')
    stale=page.request.post(addr,data={'op':'structure.paintWitness','expectRevision':read(project)['revision'],
                               'kind':'hair','note':'旧观察','value':source})
    assert stale.status==400 and '修订' in stale.json()['error']
    return marked,matches[0]


def exercise(work,out,name,target):
    case=COHORT/name;model=import_project(case/'original.svg');project=work/(name+'.json');write(project,model)
    side=max(read(case/'reference.json')['rasterSize'])
    parts=analyze_anime(project,side,fusion='adjacent');command(project,[{'op':'structure.import','value':parts}])
    rows=[p for p in read(COHORT/'first-pass'/(name+'.json'))['points']['initial'] if p['target']==target]
    source=inspect_points(project,model,name,rows,work)
    with sync_playwright() as api,browser_for(api) as browser:
        with local_editor(browser,project) as page:
            marked,rank=mark_in_editor(page,project,name,out,source,rows)
            with page.expect_download() as download:page.locator('#save').click()
            saved=work/(name+'.svgrig.json');download.value.save_as(saved)
        saved_model=read(saved);assert saved_model['source']==model['source'] and saved_model['rig']==model['rig']
        html=work/'offline.html';pack(saved,html,'editor');reopened=open_page(browser,html,(920,760),False)
        assert reopened.evaluate('studio.snapshot().structure.paintWitnesses')==marked
        reopened.evaluate('id=>studio.dispatch({op:"style",id,name:"fill",value:"#a02090"})',target)
        assert reopened.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',target)=='stale'
        reopened.evaluate('studio.dispatch({op:"undo"})');assert reopened.evaluate('studio.snapshot().source')==model['source']
        reopened.close()
    return {'case':name,'source':source['sourceFingerprint'],'target':target,'size':source['size'],
            'islands':[{k:v for k,v in r.items() if k!='runs'} for r in source['islands']],
            'registeredPoints':[{**r,'island':s['island']} for r,s in zip(rows,source['samples'])],
            'confirmedWitnesses':marked,'motionCandidate':rank,'uiCliServiceAndReopen':True,
            'undoRedo':True,'priorObservationRejected':True,'humanSeconds':None},saved


def main(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        results=[];work=Path(folder)
        with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as archive:
            for name,target in [('salvor','path2999'),('hotta','dp_path002')]:
                record,saved=exercise(work,out,name,target);results.append(record)
                archive.write(saved,saved.name);print(name,[(i['supportPixels'],i['totalVisiblePixels']) for i in record['islands']],flush=True)
        write(out/'checks.json',results)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);main(parser.parse_args().output)
