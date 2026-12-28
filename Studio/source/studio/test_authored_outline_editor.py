"""Bind the full-camera proposals, edit their source paint, reopen and play the registered motion."""
import argparse
import json
from pathlib import Path
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from export_media import export
from observe import browser_for,pack
from paired_paint_playback import comparison,comparison_image,isolated_fill,sample
from prepare_paired_paint_holdout import split_painted_outline
from replay_native_pairs import original_and_mask,paint_effect
from score_hair_continuations import write_json
from test_continuation_play import editor,exec_cmd,rig
from test_export_media import difference,screenshot_surface,truth_page
from test_whole_native_editor import choose_and_bind
from verify_authored_outline_pairs import STUDY
from verify_paired_materials import review
from verify_whole_native_pairs import OPENMOJI


def other_witnesses(browser,work,project,case):
    sources={w['source'] for w in case['assistance']['reviewedOutlineWitnesses']}-{case['fill']}
    if not sources:return {}
    html=work/'other-witness.html';pack(project,html);page=truth_page(browser,html,case['size'])
    result={}
    for target in sorted(sources):
        counts={};base=None
        for frame in (0,12,36):
            full=screenshot_surface(page,frame/24)
            visible=np.abs(paint_effect(page,full,target)).max(axis=2)>8
            outside=visible&~isolated_fill(page,case['fill'])
            if base is None:base=outside
            counts[str(frame)]={'visibleContribution':int(visible.sum()),'outsideFill':int(outside.sum()),
                                'newOutsideFill':int((outside&~base).sum())}
        result[target]=counts
    page.close();return result


def edit_and_resume(browser,work,project,case,poses):
    page=editor(browser,work,project,'before-edit')
    existing=rig(page);original=page.evaluate('studio.source()')
    exec_cmd(page,{'op':'style','id':case['parts'][0],'name':'stroke','value':'#6c32cb'})
    edited=page.evaluate('studio.source()');assert edited!=original and rig(page)==existing
    exec_cmd(page,{'op':'undo'});assert page.evaluate('studio.source()')==original
    exec_cmd(page,{'op':'redo'});assert page.evaluate('studio.source()')==edited
    file=work/'edited.json'
    with page.expect_download() as download:page.locator('#save').evaluate('b=>b.click()')
    download.value.save_as(file);page.close()
    html=work/'after-edit.html';pack(file,html);page=truth_page(browser,html,case['size'])
    rest=screenshot_surface(page,0);extreme=screenshot_surface(page,.5);page.close()
    changed=difference(rest,poses[0]);motion=difference(rest,extreme);moving_edit=difference(extreme,poses[12])
    assert all(v['over8']>0 for v in (changed,motion,moving_edit))
    return {'source':case['parts'][0],'stroke':'#6c32cb','restPixelsOver8':changed['over8'],
            'extremePixelsOver8':moving_edit['over8'],'movementAfterEditPixelsOver8':motion['over8'],
            'undoRedoSourceExact':True,'unmodifiedRig':True,'independentReopenedPlayer':True}


def verify(out,author,video):
    dest=out/author;dest.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        if author=='openmoji':data=OPENMOJI/'arc-2';side=576
        else:
            spec=json.loads((STUDY/'protocol.json').read_bytes())['independent']
            # Exercise the first registered cut of the new portrait, including its compound author silhouette.
            data=split_painted_outline(STUDY/spec['original'],spec['registrationOnlyHairSource'],spec['fractions'][0],work/'cut-1');side=864
        scene=data/'scene.svg';reference=json.loads((data/'reference.json').read_bytes())
        camera=json.loads((data/'camera.json').read_bytes()) if author!='openmoji' else {'size':[576,576],'authorFill':'native-path-1','sourceStrokeWidthPx':16}
        with sync_playwright() as api,browser_for(api) as browser:
            before,c,record=choose_and_bind(browser,work,dest,scene,reference,side,authored_outlines=True)
            write_json(dest/'binding.json',record)
            case={'size':camera['size'],'fill':camera['authorFill'],'parts':[c['part'],c['owner']],
                  'id':c['id'],'allowance':camera['sourceStrokeWidthPx']/2+1,'assistance':record}
            after,reviewed=review(browser,work,before,dest,case)
            write_json(dest/'editor.json',reviewed)
            case['original'],case['frontMask']=original_and_mask(browser,scene,case['size'],'front')
            a,first=sample(browser,work,before,case);b,second=sample(browser,work,after,case)
            gates=comparison(a,b,case);comparison_image(first,second,dest/'poses.png')
            audit=other_witnesses(browser,work,after,case)
            if audit:write_json(dest/'other-paint.json',audit)
            edit=edit_and_resume(browser,work,after,case,second)
            write_json(dest/'playback.json',{'camera':case['size'],'allowancePx':case['allowance'],'before':a,'after':b,'gates':gates,'sourceEdit':edit})
            print(author,gates,edit,flush=True)
        if video:export(after,dest/'replay.mp4',{'format':'mp4','width':camera['size'][0],'height':camera['size'][1],'fps':24})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    parser.add_argument('--author',required=True,choices=['openmoji','julio']);parser.add_argument('--video',action='store_true')
    a=parser.parse_args();verify(a.out.resolve(),a.author,a.video)
