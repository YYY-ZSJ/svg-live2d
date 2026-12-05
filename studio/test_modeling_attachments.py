"""Measure shared mesh deformation, material-local clipping and bone attachments in the offline Studio."""
import argparse
import json
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack,screenshot
from test_skeleton_affine_editor import prepare
from verify_head import picture,diff,sheet


def artwork(tmp):
    original,_=prepare(tmp);m=json.loads(original.read_text());svg=m['source']['svg']
    defs=next(n for n in svg[2:] if n[0]=='defs')
    defs.extend([['linearGradient',{'id':'amber'},['stop',{'offset':'0','stop-color':'#e8842b'}],['stop',{'offset':'1','stop-color':'#8e341d'}]],
                 ['clipPath',{'id':'shortCut'},['rect',{'x':'0','y':'-12','width':'42','height':'24'}]],
                 ['mask',{'id':'shortMask','maskUnits':'userSpaceOnUse','x':'0','y':'-15','width':'104','height':'30'},
                   ['rect',{'x':'0','y':'-15','width':'42','height':'30','fill':'white'}]]])
    character=next(n for n in svg[2:] if n[1].get('id')=='character');sleeve=next(n for n in character[2:] if n[1].get('id')=='sleeve')
    alt=json.loads(json.dumps(sleeve));alt[1].update(id='sleeve-alt',transform='translate(2 -1) scale(.96 1.05)')
    for part in alt[2:]:part[1]['id']+='-alt'
    alt[2][1]['fill']='url(#amber)';character.insert(character.index(sleeve)+1,alt)
    m['rig']['slots'].append({'id':'sleeveMat','active':'teal','choices':{'teal':'sleeve','amber':'sleeve-alt'}})
    proj=tmp/'materials.json';proj.write_text(json.dumps(m),encoding='utf8');entry=tmp/'materials-editor.html';pack(proj,entry,'editor');return entry


def setup(browser,tmp):
    p=open_page(browser,artwork(tmp),(1320,900),capture=False);panel=p.locator('details').filter(has=p.get_by_label('建模类别')).first
    panel.locator('summary').first.click();panel.get_by_label('建模类别').select_option('meshLink')
    panel.get_by_label('附件或材质 ID').fill('silk-link');panel.get_by_label('共享主网格').select_option('woven')
    panel.get_by_label('附件或材质 SVG 对象').fill('sleeve-alt');panel.get_by_role('button',name='保存附件或链接材质').click()
    assert p.evaluate('studio.snapshot().rig.meshLinks')==[{'id':'silk-link','target':'sleeve-alt','source':'woven'}]
    for name,kind,raw in [('tool-tip','point','[49,0]'),('hit-area','bounds','[[3,-2],[14,0],[6,7]]'),('short','clip','')]:
        panel.get_by_label('建模类别').select_option('attachment');panel.get_by_role('button',name='新建',exact=True).click()
        panel.get_by_label('附件或材质 ID').fill(name);panel.get_by_label('附件类型').select_option(kind)
        if kind=='clip':
            panel.get_by_label('附件或材质 SVG 对象').fill('sleeve-alt');panel.get_by_label('裁剪或蒙版资源').select_option('shortCut')
            panel.get_by_label('启用附件的插槽').select_option('wardrobe');panel.get_by_label('启用附件的选项').select_option('ochre')
        else:
            panel.get_by_label('附件运动骨').select_option('lower');panel.get_by_label('附件局部坐标').fill(raw)
            if kind=='point':panel.get_by_label('点附件方向').fill('23')
        panel.get_by_role('button',name='保存附件或链接材质').click()
        assert panel.get_by_label('建模条目').input_value()==name,(name,p.locator('#msg').inner_text())
    p.evaluate("studio.dispatch({op:'slot.select',id:'sleeveMat',choice:'amber'})")
    with p.expect_download() as dl:p.locator('#save').click()
    saved=tmp/'attachments.svgrig.json';dl.value.save_as(saved);p.locator('#file').set_input_files(saved)
    assert len(p.evaluate('studio.snapshot().rig.attachments'))==3
    p.locator('#undo').click();assert p.evaluate('studio.observe().modeling.slots.sleeveMat')=='teal'
    p.locator('#redo').click();assert p.evaluate('studio.observe().modeling.slots.sleeveMat')=='amber';p.close();return saved


def compare(a,b):return max(math.dist(p,q) for p,q in zip(a,b))


def motion(page):
    mesh_error=point_error=bounds_error=angle_error=0
    for choice in ['teal','amber']:
        page.evaluate("choice=>studio.dispatch({op:'slot.select',id:'sleeveMat',choice})",choice)
        for bend in [-40,0,33]:
            pose={'bend':bend,'turn':bend*.4,'smile':.65 if bend else 0,'wardrobe':0}
            m=page.evaluate('p=>studio.preview(p,{inspectGeometry:true}).modeling',pose)
            src=m['meshes']['sleeve']['surfaceMap']['svg'];linked=m['meshes']['sleeve-alt']['surfaceMap']['svg'];mesh_error=max(mesh_error,compare(src,linked))
            ang=math.radians(bend+pose['turn']);u=math.radians(pose['turn']);cx=25+49*math.cos(u);cy=50+49*math.sin(u)
            def bone(x,y):return [cx+math.cos(ang)*x-math.sin(ang)*y,cy+math.sin(ang)*x+math.cos(ang)*y]
            point=m['attachments']['tool-tip'];point_error=max(point_error,math.dist(point['point'],bone(49,0)))
            angle_error=max(angle_error,abs(point['angle']-(23+bend+pose['turn'])))
            bounds_error=max(bounds_error,compare(m['attachments']['hit-area']['points'],[bone(x,y) for x,y in [(3,-2),(14,0),(6,7)]]))
    return {'maxLinkedVertexError':mesh_error,'maxPointError':point_error,'maxBoundsError':bounds_error,'maxPointAngleError':angle_error}


def edit_master_and_mapping(page):
    snap="studio.preview({turn:-9,bend:37,smile:0,wardrobe:0},{inspectGeometry:true}).modeling.meshes"
    world=lambda m,name:m[name]['surfaceMap']['svg']
    before=page.evaluate(snap);page.evaluate("studio.dispatch({op:'skin.weight',id:'woven',vertex:12,bone:'upper',weight:.9})")
    after=page.evaluate(snap)
    moved=math.dist(world(before,'sleeve-alt')[12],world(after,'sleeve-alt')[12])
    assert moved>2 and compare(world(after,'sleeve'),world(after,'sleeve-alt'))<.0001,moved
    assert not any(k in page.evaluate('studio.snapshot().rig.meshLinks[0]') for k in ['mesh','weights','vertexWeights'])
    page.evaluate("studio.dispatch({op:'undo'})")
    page.evaluate("""()=>{const a=studio.snapshot().rig.meshLinks[0];
      studio.dispatch({op:'meshLink.set',value:{...a,materialToSource:[-1,0,0,1,100,0]}});}""")
    m=page.evaluate(snap);expected=[[27+.96*(100-(x-25)),49+1.05*(y-50)] for x,y in world(m,'sleeve')]
    error=compare(expected,world(m,'sleeve-alt'));assert error<.0001,error
    page.evaluate("studio.dispatch({op:'undo'})");return {'reflectedMappingError':error,'weightEditMovedLinkedVertex':moved}


def clipping(page,out):
    frames=[];sources={};pose={'turn':-8,'bend':19,'smile':0}
    for resource in ['shortCut','shortMask']:
        page.evaluate("r=>{const old=studio.snapshot().rig.attachments.find(a=>a.id==='short');studio.dispatch({op:'attachment.set',value:{...old,resource:r}})}",resource)
        for active in [0,1,0]:
            report=page.evaluate('p=>studio.preview(p).modeling',{**pose,'wardrobe':active});assert report['attachments']['short']['active']==bool(active)
            style=page.evaluate("""()=>{const a=document.querySelector('#drawing svg').getElementById('sleeve-alt'),s=getComputedStyle(a);return [s.clipPath,s.maskImage];}""")
            assert (resource in ' '.join(style))==bool(active) and (('cut' in style[0])==(not active or resource=='shortMask')),(resource,active,style)
            im=picture(screenshot(page));key=(resource,active)
            if key in sources:assert diff(sources[key],im)['max_rgb']==0
            sources[key]=im
            if resource=='shortCut' and len(frames)<2:frames.append(im)
        assert diff(sources[(resource,0)],sources[(resource,1)])['pixels_gt2']>2000
    sheet(out/'linked-material.png',list(zip(['替换材质','激活局部裁剪'],frames)),270)
    return {r:diff(sources[r,0],sources[r,1])['pixels_gt2'] for r in ['shortCut','shortMask']}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path);args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);saved=setup(browser,tmp);pa=tmp/'player.html';ed=tmp/'again.html';pack(saved,pa);pack(saved,ed,'editor')
        a=open_page(browser,pa,(600,360));b=open_page(browser,ed,(600,360))
        result=motion(a);assert max(result.values())<.0001,result
        result.update(edit_master_and_mapping(a))
        result['clipAndMaskChangedPixels']=clipping(a,args.output)
        a.evaluate("studio.dispatch({op:'undo'})")
        for t in [0,.4,1,1.5,2.2,3]:
            a.evaluate('t=>studio.seek(t)',t);b.evaluate('t=>studio.seek(t)',t)
            assert diff(picture(screenshot(a)),picture(screenshot(b)))['max_rgb']==0
        if args.project:args.project.write_bytes(saved.read_bytes())
        result.update(browser=browser.version,sourceAndLinkedVisibilityConditions=2,editorPlayerSamples=6,maxRgb=0)
    text=json.dumps(result,ensure_ascii=False,indent=2);(args.output/'linked-attachments.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
