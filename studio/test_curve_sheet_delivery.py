"""Exercise the editable joined source, history, cropped view and compositor PNG through installed entry points."""
import argparse
import copy
import json
import subprocess
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from hair_fork_fixture import prepare
from hair_fork_metrics import bound,image_points,premul,sample
from observe import HERE,browser_for,open_page,pack
from test_export_media import truth_page,screenshot_surface,difference,pixels
from test_hair_fork_authored import runtime_page,capture


def compositor(source,to,view,size,t):
    cmd=['node',str(HERE/'cli.mjs'),'export-media',str(source),str(to),'--time',str(t),'--view',*map(str,view),
         '--width',str(size[0]),'--height',str(size[1]),'--rasterizer','display']
    data=json.loads(subprocess.check_output(cmd,encoding='utf8'))
    assert data['rasterizer']=='display'


def edit_and_reopen(browser,work,source,editor,model):
    page=open_page(browser,editor,(1300,900),False)
    group=page.get_by_text('参数形状、骨骼与附件',exact=True).locator('..');group.locator('summary').first.click()
    group.get_by_label('建模类别').select_option('curve');group.get_by_label('建模条目').select_option('right-tip')
    assert group.get_by_label('连续材料').is_checked()
    config=group.get_by_label('建模命令');cmd=json.loads(config.input_value())
    cmd['value']['controls'][-1]['drivers'][0]['gain']=-8
    config.fill(json.dumps(cmd));group.get_by_role('button',name='保存曲线的材料归属').click()
    query="studio.snapshot().rig.curves.find(c=>c.id==='right-tip').controls.at(-1).drivers[0].gain"
    page.wait_for_function(query+'===-8')
    page.evaluate("studio.dispatch({op:'undo'})");assert page.evaluate(query)==-19
    page.evaluate("studio.dispatch({op:'redo'})");assert page.evaluate(query)==-8
    edited=work/'saved.svgrig.json'
    with page.expect_download() as saved:page.locator('#save').click()
    saved.value.save_as(edited);page.close()
    new=json.loads(edited.read_text(encoding='utf8'))
    assert model['source']==new['source'] and new['rig']['curves'][1]['id']=='left-tip'
    a=work/'saved-player.html';pack(edited,a)
    original=work/'original-player.html';pack(source,original)
    size=(512,512);view=model['view'];frozen=truth_page(browser,original,size,view);restored=truth_page(browser,a,size,view)
    changes=[]
    for t in (0,.25,.5,1,1.5,1.75,2):
        changes.append(difference(screenshot_surface(frozen,t),screenshot_surface(restored,t))['over2'])
    assert changes[0]==changes[3]==changes[-1]==0 and min(changes[i] for i in (1,2,4,5))>100
    frozen.close();restored.close()
    return {'originalGain':-19,'savedGain':-8,'undoGain':-19,'redoGain':-8,'sourceIdentical':True,
            'times':[0,.25,.5,1,1.5,1.75,2],'movingPixelsOver2ComparedWithOriginal':changes}


def mirrored_frame(browser,work,model,original):
    derived=copy.deepcopy(model)
    g=next(child for child in derived['source']['svg'][2:] if isinstance(child,list) and child[1].get('id')=='hair-material')
    mirror='matrix(-1 0 0 1 853 0)';item,contents=g[1],g[2:]
    g[1]={'id':'hair-material','transform':mirror};item.pop('id');item['transform']=mirror;g[2:]=[['g',item,*contents]]
    file=work/'mirrored.svgrig.json';file.write_text(json.dumps(derived),encoding='utf8')
    player=work/'mirrored.html';pack(file,player);size=(546,481)
    a=truth_page(browser,original,size);b=truth_page(browser,player,size,geometry=True);rows=[]
    for t in [0,.5,1.5]:
        observations=b.evaluate('t=>renderTruth(t).modeling',t)
        assert not observations['folded'] and 'hair-material' in observations['meshes']
        err=difference(screenshot_surface(a,t),screenshot_surface(b,t))
        assert err['max']<=4,(t,err)
        rows.append({'time':t,**err,'folds':0})
    a.close();b.close()
    return {'size':size,'targetAndInverseChildTransform':mirror,'comparisons':rows}


def density(browser,work,source,model):
    a,_=runtime_page(browser,work,source,model,1024);b,_=runtime_page(browser,work,source,model,512,2);results=[]
    for t in [0,.25,.5,1.5,2]:
        a.evaluate('t=>frame(t)',t);b.evaluate('t=>frame(t)',t)
        err=difference(pixels(a.screenshot(omit_background=True)),pixels(b.screenshot(omit_background=True)))
        assert err['max']<=4,(t,err);results.append({'time':t,**err})
    a.close();b.close()
    return {'displayPixels':[1024,1024],'cssWidths':[1024,512],'devicePixelRatios':[1,2],'comparisons':results}


def independent_overlay(browser,work,original):
    source=work/'two-inks.svg'
    source.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">'
                      '<rect id="red" x="34" y="15" width="12" height="50" opacity=".5" fill="#e02030"/>'
                      '<rect id="blue" x="34" y="15" width="12" height="50" opacity=".5" fill="#2060f0"/></svg>',encoding='utf8')
    m=import_project(source);m['rig']['parameters']=original['rig']['parameters'];m['animation']=original['animation'];m['pose']=original['pose']
    base={'spine':[[40,15],[40,40],[40,65]],'widths':[[0,6],[1,6]],'controls':original['rig']['curves'][0]['controls']}
    m['rig']['curves']=[{**base,'id':c,'target':c} for c in ['red','blue']]
    file=work/'two-inks.json';file.write_text(json.dumps(m),encoding='utf8');p,_=runtime_page(browser,work,file,m,320)
    binding=bound(p.evaluate('frame(0).maps.blue'),np.array([[42.13,35.41]]));observed=[]
    # Known source-over of blue over red in premultiplied RGBA, allowing 8-bit alpha rounding.
    expected=[224*.25+32*.5,32*.25+96*.5,48*.25+240*.5,255*.75]
    for t in [0,.5,1.5,2]:
        maps=p.evaluate('t=>frame(t).maps',t);q=image_points(maps['blue'],binding)
        color=sample(premul(capture(p)),q,m['view'])[0]
        assert max(abs(color-expected))<2,(t,color.tolist());observed.append(color.tolist())
    p.close();return {'twoIndependentObjects':['red','blue'],'expectedPremultiplied':expected,'times':[0,.5,1.5,2],'observed':observed}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        work=Path(folder);cfg,m,source,_=prepare(work,'sheet');editor=work/'edit.html';pack(source,editor,'editor')
        result={'editing':edit_and_reopen(browser,work,source,editor,m),'mirroredLocal':mirrored_frame(browser,work,m,editor),
                'density':density(browser,work,source,m),'independentOverlap':independent_overlay(browser,work,m),'compositorPng':[]}
        for camera,view,size in [('registered',cfg['view'],(1024,1024)),('crop',[411.5,148,27,25],(517,409))]:
            live=truth_page(browser,editor,size,view,camera=True)
            for t in [0,.5,1.5]:
                path=work/f'{camera}-{t}.png';compositor(source,path,view,size,t)
                err=difference(pixels(path.read_bytes()),screenshot_surface(live,t))
                result['compositorPng'].append({'view':view,'size':size,'time':t,**err})
                if t==.5:(out/(camera+'.png')).write_bytes(path.read_bytes())
                assert err['max']==0,(camera,t,err)
            live.close()
        result['browser']=browser.version
    (out/'delivery.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    print(json.dumps(verify(p.parse_args().output),ensure_ascii=False))
