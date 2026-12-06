"""Review and drive a measured connection on each complete character, at the registered view and poses."""
import argparse
import copy
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from export_media import export
from observe import browser_for,pack
from prepare_full_strand_scene import STUDY as JZA
from prepare_native_pair_holdout import VIEW,SIDE
from score_hair_continuations import write_json
from test_continuation_play import exercise
from test_export_media import difference,pixels,screenshot_surface,truth_page


def source_and_reference(author,root,record):
    case=record['fixture']
    if author=='jza':
        scene=JZA/'full-scene'/case/'scene.svg';ref=JZA/'prepared'/case/'hidden-reference.json'
        spec=json.loads((JZA/'protocol.json').read_bytes())
        size=json.loads((JZA/'full-scene/inputs.json').read_bytes())[case]['size']
        return scene,ref,spec,size,'screen'
    folder=root/'independent'/case
    return folder/'scene.svg',folder/'reference.json',{'view':VIEW,'pixels':[SIDE,SIDE]},[SIDE,SIDE],'front'


def with_author_stroke(model,selected,reference,spec):
    ref=copy.deepcopy(model);wanted=set(selected['parts'])
    truth=next(r for r in json.loads(reference.read_bytes()) if {'ink-'+str(i) for i,_ in r['ends']}==wanted)
    x,y,w,h=spec['view'];width,height=spec['pixels']
    xy=[(x+col*w/width,y+row*h/height) for col,row in truth['hiddenPx']]
    stack=[ref['source']['svg']]
    while stack:
        node=stack.pop()
        if node[1].get('id')==selected['parts'][0]:
            node[1]['d']+=' M'+' L'.join(f'{a:.5f} {b:.5f}' for a,b in xy)
            return ref
        stack.extend(v for v in node[2:] if isinstance(v,list))
    raise ValueError('所选原稿笔触丢失')


def original_and_mask(browser,scene,size,front):
    page=browser.new_page(viewport={'width':size[0],'height':size[1]},device_scale_factor=1)
    page.goto(scene.as_uri());page.evaluate("m=>{const r=document.documentElement;r.setAttribute('width',m[0]);r.setAttribute('height',m[1]);}",size)
    orig=pixels(page.screenshot(omit_background=True))
    page.evaluate("""id=>{const root=document.documentElement;for(let n=document.getElementById(id);n!==root;n=n.parentElement)
      for(const s of n.parentElement.children)if(s!==n&&s.style&&!['defs','style'].includes(s.localName))s.style.display='none';}""",front)
    mask=pixels(page.screenshot(omit_background=True))[:,:,3]==255;page.close()
    assert mask.any()
    return orig,mask


def paint_effect(page,full,target):
    targets=[target] if isinstance(target,str) else target
    previous=page.evaluate("""ids=>{const nodes=ids.map(id=>document.querySelector('[data-model-surface="'+CSS.escape(id)+'"]')??document.getElementById(id));
      if(nodes.some(n=>!n))throw Error('绘片缺失 '+ids);
      return nodes.map(n=>{const saved=n.getAttribute('style');n.style.setProperty('display','none','important');return saved;});}""",targets)
    try:missing=pixels(page.screenshot(omit_background=True))
    finally:
        page.evaluate("""([ids,styles])=>ids.forEach((id,i)=>{const n=document.querySelector('[data-model-surface="'+CSS.escape(id)+'"]')??document.getElementById(id);
          if(styles[i]===null)n.removeAttribute('style');else n.setAttribute('style',styles[i]);})""",[targets,previous])
    def premult(m):return np.dstack(((m[:,:,:3]*m[:,:,3:]+127)//255,m[:,:,3]))
    return premult(full)-premult(missing)


def inspect_playback(browser,work,project,selected,source,out):
    scene,ref,spec,size,front=source
    art,mask=original_and_mask(browser,scene,size,front)
    original=json.loads(project.read_bytes());other=work/'complete.json'
    write_json(other,with_author_stroke(original,selected,ref,spec))
    html=work/'reviewed.html';control_html=work/'complete.html'
    pack(project,html);pack(other,control_html)
    pg=truth_page(browser,html,size,geometry=True);control=truth_page(browser,control_html,size)
    first=None;effects={};paint={t:[] for t in selected['parts']};poses={};exposure=[];front_error=0;mesh_error=0.;travel=0.;folded=[]
    for i in [*range(49),36,12,0]:
        t=i/24
        info=pg.evaluate('t=>renderTruth(t).modeling',t)
        if info['folded']:folded.append(i)
        a,b=[np.array(info['meshes'][target]['surfaceMap']['svg']) for target in selected['parts']]
        mesh_error=max(mesh_error,float(np.abs(a-b).max()))
        if first is None:first=a.copy()
        travel=max(travel,float(np.linalg.norm(a-first,axis=1).max()))
        rgba=pixels(pg.screenshot(omit_background=True))
        if i in poses:assert difference(rgba,poses[i])['max']==0
        elif i in (0,12,36,48):poses[i]=rgba
        front_error=max(front_error,int(np.abs(rgba[mask]-art[mask]).max()))
        exposure.append(difference(rgba,screenshot_surface(control,t))['over8'])
        if len(exposure)<=49 and i in (0,12,36):
            for target in paint:
                effect=paint_effect(pg,rgba,target)
                if i==0:effects[target]=effect
                else:paint[target].append(int((np.abs(effect-effects[target]).max(axis=2)>8).sum()))
    pg.close();control.close()
    sheet=Image.new('RGBA',(3*size[0],size[1]))
    for i,key in enumerate((0,12,36)):sheet.paste(Image.fromarray(poses[key].astype('uint8')),(i*size[0],0))
    sheet.thumbnail((1400,640));sheet.save(out/'poses.png')
    neutral=difference(poses[0],art);loop=difference(poses[0],poses[48])
    return {'size':size,'sampledFrames':49,'extraSeeks':[1.5,.5,0],'seeksIdentical':True,'rangeDegrees':[-14,14],
            'actualPaintEffectChangePixelsOver8':paint,'neutralVersusSource':neutral,'loop':loop,'fullyOpaqueFrontMaxDelta':front_error,
            'foldedFrames':folded,'sharedMeshMaxAbsSvg':mesh_error,'maxTravelSvg':travel,'missingPaintPixelsOver8':exposure,
            'passesStrokePlayback':not folded and neutral['over8']==0 and loop['max']==0 and front_error==0 and mesh_error<1e-8
                             and travel>0 and all(max(d)>0 for d in paint.values())}


def replay(root,video):
    scores=json.loads((root/'scores.json').read_bytes())
    movies=[];failed=[]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp)
        for author in ('jza','openmoji'):
            chosen=scores[author]['selectedForLocalReview'];out=root/author;source=source_and_reference(author,root,chosen)
            project,_=exercise(browser,work,out/'candidates.svgrig.json',out,chosen['connection'])
            check=inspect_playback(browser,work,project,chosen,source,out)
            write_json(out/'checks.json',{'choice':chosen,'localReview':'reference-assisted test operator; no timed human decision',
                                         'editorPreviewUndoRedoSaveReopen':True,**check})
            if not check['passesStrokePlayback']:failed.append(author)
            if video:movies.append((project,out/'replay.mp4',check['size']))
            print(author,check['passesStrokePlayback'],check['neutralVersusSource'],check['actualPaintEffectChangePixelsOver8'],flush=True)
    for project,movie,size in movies:
        export(project,movie,{'format':'mp4','width':size[0],'height':size[1],'fps':24})
    if failed:raise AssertionError('完整回放检查未通过 '+', '.join(failed))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);parser.add_argument('--video',action='store_true')
    args=parser.parse_args();replay(args.out.resolve(),args.video)
