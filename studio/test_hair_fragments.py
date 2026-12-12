"""Keep the original strand paint editable in two layers and weave a real hand through their shared motion."""
import argparse
import copy
import hashlib
import json
import re
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,screenshot_surface,truth_page

NS='{http://www.w3.org/2000/svg}'
ET.register_namespace('',NS[1:-1])
ET.register_namespace('xlink','http://www.w3.org/1999/xlink')
SOURCE=HERE/'examples/mouse-head-source/character.svg'
VIEW=[32,340,256,192]
SIZE=(1024,768)
SPLIT=160
CURVE='rest-strand'
FILL='strand-body'
INK='strand-paint-lines'


def make_source(file):
    root=ET.parse(SOURCE).getroot();objects={e.get('id'):e for e in root.iter() if e.get('id')}
    art=ET.Element(NS+'svg',{'id':'drawing','viewBox':' '.join(map(str,VIEW)),'width':'256','height':'192'})
    defs=ET.SubElement(art,NS+'defs');scene=ET.SubElement(art,NS+'g',{'id':'scene'})
    lock=objects['hair_back_L2'];drawing=ET.SubElement(scene,NS+'g',{'id':'strand-pieces','stroke-linecap':'round','stroke-linejoin':'round'})
    paper=ET.SubElement(drawing,NS+'g',{'id':FILL,'data-spine':lock.get('data-spine')})
    ink=ET.SubElement(drawing,NS+'g',{'id':INK})
    paint=[el for el in lock if el.tag==NS+'path']
    for i,el in enumerate(paint):(paper if i==0 else ink).append(copy.deepcopy(el))
    hand=ET.SubElement(scene,NS+'g',{'id':'hand-pose','transform':'translate(-215,-761)'})
    hand.append(copy.deepcopy(objects['hand_right']))
    # Retain transitive SVG paint servers including inherited gradients, without copying unrelated body parts.
    queue=[scene];known={el.get('id') for el in scene.iter()}
    while queue:
        for el in queue.pop().iter():
            for k,v in el.attrib.items():
                refs=[v[1:]] if k.split('}')[-1]=='href' and v.startswith('#') else re.findall(r'url\(#([^)]*)\)',v)
                for ref in refs:
                    if ref in known:continue
                    donor=copy.deepcopy(objects[ref]);known.update(c.get('id') for c in donor.iter());defs.append(donor);queue.append(donor)
    ET.ElementTree(art).write(file,encoding='utf-8',xml_declaration=True)
    return len(paint)


def author(browser,raw,folder,grouped):
    path=folder/'base.json';m=import_project(raw);path.write_text(json.dumps(m),encoding='utf8')
    html=folder/'author.html';pack(path,html,'editor');ui=open_page(browser,html,(1080,790),False)
    cmds=[{'op':'project.set','title':'鼠耳少女 · 发束与手的两处交叉'},
          {'op':'param.set','id':'swing','value':{'min':-14,'max':14,'default':0}},
          {'op':'curve.fromSpine','fit':True,'fitTargets':[FILL,INK],'value':{'id':CURVE,'target':FILL,'tolerance':.22,'segments':8,
           'controls':[{'u':0,'drivers':[]},{'u':.55,'drivers':[{'parameter':'swing','gain':.48}]},{'u':1,'drivers':[{'parameter':'swing','gain':1}]}]}},
          {'op':'meshLink.set','value':{'id':'paint-link','target':INK,'source':CURVE,'sourceKind':'curve'}},
          {'op':'structure.part','id':'hair','kind':'hair','targets':['strand-pieces'],'note':'角色后发的原可见源片'},
          {'op':'structure.part','id':'costume-study','kind':'body','targets':['scene'],'note':'本次手势的制作组织'},
          {'op':'structure.part','id':'strand','kind':'strand','targets':[FILL,INK],'owner':'review/hair','note':'原发束的渐变底色与十五条局部颜料路径'},
          {'op':'motion-settings','duration':2,'loop':True},
          {'op':'track','name':'swing','keys':[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]}]
    if grouped:
        cmd=cmds[2];cmd.pop('fitTargets');cmd['spineSource']=FILL;cmd['value']['target']='strand-pieces';del cmds[3]
    for name,lo,hi,region in [('outer',0,14,[VIEW[0],VIEW[1],SPLIT-VIEW[0],VIEW[3]]),('inner',-14,-.001,[SPLIT,VIEW[1],VIEW[2]+VIEW[0]-SPLIT,VIEW[3]])]:
        cmds.append({'op':'binding.set','kind':'crossing','value':{'id':name,'parent':'scene','lower':'strand-pieces','upper':'hand-pose','parameter':'swing','range':[lo,hi],'region':region}})
    ui.evaluate("commands=>studio.dispatch({op:'batch',commands})",cmds)
    changed={'op':'structure.confirm','id':'review/strand','value':{'owner':'review/costume-study'},'note':'仅按本次手势重新组织两片'}
    pose=lambda:ui.evaluate("()=>{studio.seek(.5);return [studio.reviewStructure('review/strand').owner,document.querySelector('#drawing').innerHTML]}")
    report=ui.evaluate("studio.reviewStructure('review/strand')")
    assert [f['target'] for f in report['fragments']]==[FILL,INK]
    assert all(f['material']['id']==CURVE and f['localOrders']==['outer','inner'] for f in report['fragments'])
    if grouped:
        assert all(f['material']['sourceTarget']=='strand-pieces' for f in report['fragments'])
        category=ui.get_by_role('combobox',name='建模类别',exact=True)
        ui.locator('summary').filter(has_text='参数形状、骨骼与附件').click()
        category.select_option('curve');ui.get_by_label('建模条目',exact=True).select_option(CURVE)
        assert ui.get_by_label('原画中线来源',exact=True).input_value()==FILL
        assert ui.get_by_label('曲线绘制对象',exact=True).input_value()=='strand-pieces'
        prior=ui.evaluate('studio.snapshot().rig.curves')
        ui.get_by_role('button',name='沿中线拟合全部笔触').click()
        assert ui.evaluate('studio.snapshot().rig.curves')==prior
    else:
        assert report['fragments'][1]['material']['link']=='paint-link'
    before=pose();ui.evaluate('cmd=>studio.dispatch(cmd)',changed);after=pose()
    assert before[0]!=after[0] and before[1]==after[1]
    ui.evaluate("studio.dispatch({op:'undo'})");assert before==pose()
    ui.evaluate("studio.dispatch({op:'redo'})");assert after==pose()
    ui.evaluate('studio.seek(0)')
    with ui.expect_download() as d:ui.locator('#save').evaluate('b=>b.click()')
    saved=folder/('group.json' if grouped else 'split.json');d.value.save_as(saved);ui.close()
    return saved,[*cmds,changed]


def native_order(m,swapped,unify):
    # Independent artwork reference uses one complete source group and native SVG stacking.
    ref=copy.deepcopy(m);rig=ref['rig'];rig['crossings']=[]
    if unify:
        rig['meshLinks']=[];rig['curves'][0]['target']='strand-pieces'
    ref.pop('structure',None)
    if swapped:
        scene=next(e for e in ref['source']['svg'][2:] if isinstance(e,list) and e[1].get('id')=='scene')
        drawings=[i for i,e in enumerate(scene) if i>=2 and isinstance(e,list)]
        a,b=drawings;scene[a],scene[b]=scene[b],scene[a]
    return ref


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as base,sync_playwright() as api,browser_for(api) as browser:
        work=Path(base);raw=work/'source.svg';path_count=make_source(raw)
        divided,split_cmds=author(browser,raw,work,False);saved,cmds=author(browser,raw,work,True)
        model=json.loads(saved.read_bytes());split=json.loads(divided.read_bytes())
        # These native-order controls obtain the curve from the separately measured 1 + 15 source paths.
        # They have no region masks or alternate drawing clones.
        pages=[]
        for i,m in enumerate([model,split,*[native_order(split,swapped,unify) for unify in (True,False) for swapped in (False,True)]]):
            doc=work/f'compare-{i}.json';doc.write_text(json.dumps(m),encoding='utf8');html=work/f'page-{i}.html';pack(doc,html)
            pages.append(truth_page(browser,html,SIZE,geometry=i==1))
        edge=int((SPLIT-VIEW[0])*SIZE[0]/VIEW[2])
        peak=[0,0];impact=[0,0];isolated_peak=0;isolated_over8=0;geom=0;seam=0;first=None;selected=[]
        for i in [*range(49),36,12,0]:
            t=i/24;state=pages[1].evaluate('t=>renderTruth(t)',t)
            mesh=state['modeling']['meshes']
            endpoints=[np.array(mesh[k]['surfaceMap']['svg']) for k in (FILL,INK)]
            geom=max(geom,float(np.linalg.norm(endpoints[0]-endpoints[1],axis=1).max()))
            a,b=[screenshot_surface(pg,t) for pg in pages[:2]]
            left=state['pose']['swing']>=0;columns=slice(0,edge) if left else slice(edge,None)
            references=[]
            for normal_page,swapped_page in [(pages[2],pages[3]),(pages[4],pages[5])]:
                normal=screenshot_surface(normal_page,t);swapped=screenshot_surface(swapped_page,t)
                reference=normal.copy();reference[:,columns]=swapped[:,columns];references.append(reference)
                k=0 if left else 1;impact[k]=max(impact[k],difference(swapped[:,columns],normal[:,columns])['over8'])
            for n,(rendered,ref) in enumerate(zip([a,b],references)):
                peak[n]=max(peak[n],difference(rendered,ref)['max'])
            mixed=difference(b,references[0]);isolated_peak=max(isolated_peak,mixed['max']);isolated_over8=max(isolated_over8,mixed['over8'])
            if i==0 and first is None:first=[a.copy(),b.copy()]
            if i in (0,48):seam=max(seam,difference(first[0],a)['max'],difference(first[1],b)['max'])
            assert not state['modeling']['folded'],(i,state['modeling']['folded'])
            if i in (0,12,36) and len(selected)<3:selected.append(Image.fromarray(a.astype('uint8')).resize((512,384),Image.Resampling.LANCZOS))
        fit=model['rig']['curves'][0]['fit'];independent=split['rig']['curves'][0]['fit']
        result={'inputSvgSha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'sourceGroup':'hair_back_L2','handSource':'hand_right',
            'derivedView':VIEW,'size':SIZE,'frames':49,'fps':24,'extraSeeks':[1.5,.5,0],'angleDegrees':[-14,14],'originalPaintPaths':path_count,
            'groupEnvelopeFit':fit,'separateEnvelopeFit':independent,'nativeGroupMaxChannelError':peak[0],'independentLayersMaxChannelError':peak[1],
            'separateLayersComparedWithEntireBrushGroup':{'maxPremultipliedChannelDifference':isolated_peak,'maxPixelsOver8':isolated_over8},
            'sharedVertexMaxDistanceSvg':geom,'activeOrderChangedPixelsOver8':impact,'loopMax':seam,'ownerUndoRedoChangesDrawing':False}
        print(result,flush=True)
        assert fit['paths']==independent['paths']==path_count and min(impact)>100 and seam==0 and max(peak)==0 and geom<1e-8,result
        assert isolated_over8==0,result['separateLayersComparedWithEntireBrushGroup']
        sheet=Image.new('RGBA',(1536,384))
        for j,im in enumerate(selected):sheet.paste(im,(j*512,0))
        sheet.save(out/'hair-hand.png');(out/'hair-hand.svgrig.json').write_bytes(saved.read_bytes());(out/'source.svg').write_bytes(raw.read_bytes())
        (out/'separate-layers.svgrig.json').write_bytes(divided.read_bytes())
        for k,v in [('checks',result),('separate-commands',{'op':'batch','commands':split_cmds}),('commands',{'op':'batch','commands':cmds})]:(out/(k+'.json')).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);verify(p.parse_args().out)
