"""Select one suggestion on the complete OlKu character, retain the original alternatives, bind and reopen."""
import argparse
from pathlib import Path
import tempfile

from playwright.sync_api import expect,sync_playwright
from observe import HERE,browser_for
from test_export_display import local_editor
from test_material_fusion import cli
from test_workspace_recovery import cli as query
from verify_seed_transfer import prepare,read
from verify_structure import write
from vision_anime_editor_check import playback,track


def edit(page,project,work,seeds,ref,codes,table):
    before=read(project);rev=before['revision'];by_id={p['id']:p for p in before['structure']['parts']}
    file=work/'suggestions.json';cli('review-paint',project,file,'--method','context');value=read(file)
    truth={table.get(int(codes[y,x])) for x,y in ref['samples']['hair']}
    suggested={p['id']:p for p in value['parts'] if 'appearanceSuggestion' in p and by_id[p['id']]['kind']!=p['kind']}
    target=next(id_ for id_,p in suggested.items() if id_ in truth and p['kind']=='hair')
    op={'op':'structure.applyPaintSuggestions','value':value,'parts':[target],'expectRevision':rev}
    url=page.url+'api/command'
    assert page.request.post(url,data={**op,'parts':[target,next(iter(seeds))]}).status==400
    assert page.request.post(url,data={**op,'value':{**value,'sourceFingerprint':'0'*64}}).status==400
    preview=page.request.post(page.url+'api/preview',data=op);assert preview.ok
    page.get_by_text('结构分析与局部确认',exact=True).click()
    summary=page.get_by_text('用已确认部件复核归属',exact=True);summary.click();panel=summary.locator('..')
    panel.locator('select').select_option('context');panel.locator('[data-paint]').click()
    boxes=panel.locator('fieldset input');expect(boxes).to_have_count(len(suggested),timeout=120_000)
    assert read(project)==before and panel.locator('[data-apply]').is_disabled()
    row=panel.locator('fieldset > div').filter(has=page.locator('input[value="'+target+'"]'))
    # Select the evidence, then the proposed original paint, in the actual authoring UI.
    seed=suggested[target]['appearanceSuggestion']['seed']
    row.get_by_text('查看依据 '+seed,exact=True).click()
    page.wait_for_function('id=>studio.getSelection().includes(id)',arg=by_id[seed]['targets'][0])
    row.get_by_text('查看绘片',exact=True).click();row.locator('input').check();panel.locator('[data-apply]').click()
    page.wait_for_function('n=>studio.snapshot().revision===n',arg=rev+1)
    after=read(project);new={p['id']:p for p in after['structure']['parts']}
    assert [k for k in new if new[k]!=by_id[k]]==[target]
    match=new[target]['appearanceSuggestion'];assert match=={**suggested[target]['appearanceSuggestion'],'method':value['localAppearanceReview']['method']}
    assert new[target]['status']=='candidate' and new[target]['appearancePrior']['kind']==by_id[target]['kind']
    assert page.request.post(url,data=op).status==409
    for cmd,parts in [('undo',before['structure']),('redo',after['structure'])]:
        page.evaluate('op=>studio.dispatch({op})',cmd);assert page.evaluate('studio.snapshot().structure')==parts
    owners=lambda:{id_:origin for id_,kind,origin in query('material-input',project)['owners']}
    assert owners()[target].startswith('review-guided/')
    page.evaluate('id=>studio.dispatch({op:"structure.reject",id,note:"核对依据撤回"})',seed)
    assert target not in owners() and page.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',target)=='stale'
    rejected=page.request.post(page.url+'api/preview',data={'op':'structure.bind','id':target,'expectRevision':read(project)['revision']})
    assert rejected.status==400 and '参考部件' in rejected.json()['error']
    page.evaluate('studio.dispatch({op:"undo"})');assert owners()[target].startswith('review-guided/')
    parent=panel.locator('..');parent.locator(':scope > label > [data-part]').select_option(target)
    parent.locator(':scope > label > [data-note]').fill('对照原稿四个登记点，选择这片与发色相连的可见头发')
    parent.locator(':scope > [data-confirm]').click()
    page.wait_for_function('id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"',arg=target)
    parent.locator(':scope > [data-bind]').click()
    page.wait_for_function('id=>studio.snapshot().rig.skins?.some(s=>s.target===id)',arg=target)
    page.evaluate('commands=>studio.dispatch({op:"batch",commands})',track())
    return {'part':target,'previousKind':by_id[target]['kind'],'seed':seed,'suggestion':match,
            'proposedParts':len(suggested),'selectedParts':1,'otherPartsIdentical':True,
            'checkedOriginalAndSeedOnCanvas':True,'invalidSelectionAtomic':True,'withdrawnSeedExcluded':True,'staleRevision':409,'humanSeconds':None}


def main(out):
    cohort=HERE/'examples/holdout/material-blind-5b';case='olku';entry=read(cohort/'freeze.json')['cases'][case]
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as temp:
        work=Path(temp);project=work/'project.json';model,rgb,codes,table,ref,seeds,_=prepare(cohort/case,entry,project)
        with sync_playwright() as api,browser_for(api) as browser:
            with local_editor(browser,project) as page:
                report=edit(page,project,work,seeds,ref,codes,table)
                with page.expect_download() as saved:page.locator('#save').click()
                reopened=work/'export.json';saved.value.save_as(reopened)
            assert read(reopened)['source']==model['source']
            report['frames']=playback(browser,reopened,work,out,'olku')
    write(out/'authoring.json',report);print(report)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);main(parser.parse_args().out)
