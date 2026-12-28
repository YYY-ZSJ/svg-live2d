"""Build an editable three-piece hair-material study from a frozen author's SVG."""
import copy
import hashlib
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET

from import_svg import import_project

AREA=Path(__file__).resolve().parent/'examples/hair-fork-evidence'
SVG='{http://www.w3.org/2000/svg}'
XLINK='{http://www.w3.org/1999/xlink}'
ET.register_namespace('','http://www.w3.org/2000/svg')
ET.register_namespace('xlink','http://www.w3.org/1999/xlink')


def closed(points):return 'M'+'L'.join(f'{x} {y}' for x,y in points)+'Z'


def native_layers(root,cfg):
    ids={n.get('id'):n for n in root.iter() if n.get('id')}
    paint=ET.Element(SVG+'g',{'id':'author-material'})
    for group,paths in cfg['material'].items():
        parent=ET.SubElement(paint,SVG+'g',ids[group].attrib)
        for id_ in paths:parent.append(copy.deepcopy(ids[id_]))
    # Only carry paint-server definitions reachable from the three original paths.
    defs=ET.Element(SVG+'defs');queued=[paint];known=set()
    while queued:
        for child in queued.pop().iter():
            for key,value in child.attrib.items():
                refs=re.findall(r'url\(#([^)]*)\)',value)
                if key.endswith('href') and value.startswith('#'):refs.append(value[1:])
                for ref in refs:
                    if ref in known:continue
                    known.add(ref);data=copy.deepcopy(ids[ref]);defs.append(data);queued.append(data)
    defs.append(paint)
    return defs


def source_study(original,cfg,split,assembly='separate'):
    root=ET.Element(SVG+'svg',{'viewBox':' '.join(map(str,cfg['view'])),'width':str(cfg['renderSide']),'height':str(cfg['renderSide'])})
    defs=native_layers(ET.parse(original).getroot(),cfg);root.append(defs)
    def clip(name,outline):
        group=ET.SubElement(defs,SVG+'clipPath',{'id':name})
        ET.SubElement(group,SVG+'path',{'d':closed(outline)})
        return 'url(#'+name+')'
    outer=clip('visible-lock',cfg['boundary'])
    if split and assembly!='sheet':
        xs,ys=zip(*cfg['boundary']);pad=cfg['clipPadding'];l,r=min(xs)-pad,max(xs)+pad;t,b=min(ys)-pad,max(ys)+pad
        joint=cfg['jointY'];spine=cfg['parting'];last=spine[-1]
        borders={'shaft-surface':[(l,t),(r,t),(r,joint),(l,joint)],
                 'left-surface':[(l,joint),*spine,(last[0],b),(l,b)],
                 'right-surface':[*spine,(last[0],b),(r,b),(r,joint)]}
        shared=ET.SubElement(root,SVG+'g',{'id':'paint-sheet','style':'isolation:isolate'}) if assembly=='additive' else root
        for id_,coords in borders.items():
            host=ET.SubElement(shared,SVG+'g',{'style':'mix-blend-mode:plus-lighter'}) if assembly=='additive' else shared
            g=ET.SubElement(host,SVG+'g',{'id':id_})
            if assembly=='binary':
                mask=ET.SubElement(defs,SVG+'mask',{'id':id_+'-ownership','mask-type':'alpha','maskUnits':'userSpaceOnUse',
                        'x':str(l),'y':str(t),'width':str(r-l),'height':str(b-t),'maskContentUnits':'userSpaceOnUse'})
                ET.SubElement(mask,SVG+'path',{'d':closed(coords),'fill':'white','shape-rendering':'crispEdges'})
                owned=ET.SubElement(g,SVG+'g',{'mask':'url(#'+id_+'-ownership)'})
            else:owned=ET.SubElement(g,SVG+'g',{'clip-path':clip(id_+'-ownership',coords)})
            source=ET.SubElement(owned,SVG+'g',{'clip-path':outer})
            ET.SubElement(source,SVG+'use',{XLINK+'href':'#author-material'})
    else:
        source=ET.SubElement(root,SVG+'g',{'id':'hair-material','clip-path':outer})
        ET.SubElement(source,SVG+'use',{XLINK+'href':'#author-material'})
    return ET.ElementTree(root)


def prepare(work,assembly='separate'):
    original=AREA/'paulliu-anime-girl.svg';config=AREA/'fixture.json';freeze=json.loads((AREA/'freeze.json').read_text())
    for p,k in [(original,'sourceSha256'),(config,'referenceSha256')]:
        if hashlib.sha256(p.read_bytes()).hexdigest()!=freeze[k]:raise ValueError('冻结数据摘要不符 '+p.name)
    cfg=json.loads(config.read_text(encoding='utf8'));full=work/'native.svg';split=work/'pieces.svg'
    source_study(original,cfg,False).write(full,encoding='utf8',xml_declaration=True)
    source_study(original,cfg,True,assembly).write(split,encoding='utf8',xml_declaration=True)
    model=import_project(split);model['title']='paulliu · 渐变发束双尖端'
    curves=[]
    for data in cfg['curves']:
        c=dict(data);gain=c.pop('gain');c.update(space='svg-rest',tolerance=cfg['tolerance'],segments=cfg['segments'],
            controls=[{'u':0,'drivers':[]},{'u':.45,'drivers':[{'parameter':'wind','gain':gain*.2}]},
                      {'u':1,'drivers':[{'parameter':'wind','gain':gain}]}])
        if assembly=='sheet':
            c.update(target='hair-material',sheet={'material':'continuous'})
            if c.get('parent'):
                edge='start' if c['parent']['span'][0]==0 else 'end'
                c['sheet']['trim']={edge:cfg['parting']}
        curves.append(c)
    model['rig']['curves']=curves;model['rig']['parameters']={'wind':{'min':-1,'max':1,'default':0}}
    model['pose']={'wind':0};model['animation']={'duration':cfg['duration'],'loop':True,
        'tracks':{'wind':[[0,0,'linear'],[.5,1,'linear'],[1.5,-1,'linear'],[2,0]]}}
    model['provenance']={'author':cfg['author'],'source':cfg['source'],'license':cfg['license'],'originalSha256':cfg['sha256'],
       'visible':'原发束、描边与渐变高光取自公开 SVG 的三个路径。','binding':'Codex 根据静止可见发束指定局部截面、分叉、控制曲线与动作范围。','hiddenGeometry':'unknown'}
    file=work/'hair.svgrig.json';file.write_text(json.dumps(model,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    return cfg,model,file,full
