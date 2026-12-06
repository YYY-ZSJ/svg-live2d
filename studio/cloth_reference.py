"""Build the registered, independent garment reference and its source-only damaged copy."""
import hashlib
import json
from pathlib import Path
from xml.dom import minidom

from import_svg import import_project


HERE=Path(__file__).resolve().parent
EVIDENCE=HERE/'examples/exposure-evidence/cloth'
COHORT=HERE/'examples/holdout/cohort-5'
FROZEN=json.loads((EVIDENCE/'freeze.json').read_text(encoding='utf8'))


def write_report(path,value):
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n',encoding='utf8',newline='\n')


def source(case,root=COHORT):
    path=root/case['file']
    if hashlib.sha256(path.read_bytes()).hexdigest()!=case['sha256']:
        raise ValueError('独立原画与预登记 SHA-256 不同')
    return path


def elements(document):
    return {n.getAttribute('id'):n for n in document.getElementsByTagName('*') if n.hasAttribute('id')}


def cut_path(d,cut):
    # Only the optional preparation of the two frozen input paths uses Skia and fontTools.
    import pathops
    from fontTools.svgLib.path.parser import parse_path
    from fontTools.pens.svgPathPen import SVGPathPen
    a=pathops.Path();parse_path(d,a.getPen());b=pathops.Path()
    cx,cy,r=[cut[k] for k in ('cx','cy','radius')]
    parse_path(f'M{cx-r} {cy} a{r} {r} 0 1 0 {2*r} 0 a{r} {r} 0 1 0 {-2*r} 0 z',b.getPen())
    result=pathops.op(a,b,pathops.PathOp.DIFFERENCE)
    pen=SVGPathPen(None,ntos=lambda x:format(x,'.10g'));result.draw(pen)
    return pen.getCommands()


def save_damaged_inputs():
    geometry={}
    for name,c in FROZEN['cases'].items():
        doc=minidom.parse(str(source(c)));d=elements(doc)[c['material']].getAttribute('d')
        geometry[name]=cut_path(d,c['cut'])
    write_report(EVIDENCE/'damaged-paths.json',geometry)


def wrap(doc,group_id,nodes):
    parent=nodes[0].parentNode
    siblings=[n for n in parent.childNodes if n.nodeType==n.ELEMENT_NODE]
    first=siblings.index(nodes[0])
    assert siblings[first:first+len(nodes)]==nodes,'待组合前件必须在源层中相邻'
    group=doc.createElementNS('http://www.w3.org/2000/svg','g');group.setAttribute('id',group_id)
    parent.insertBefore(group,nodes[0])
    for n in nodes:group.appendChild(n)


def fixture(folder,name,missing,*,case=None,asset_root=COHORT,damaged_paths=EVIDENCE/'damaged-paths.json'):
    c=case or FROZEN['cases'][name];doc=minidom.parse(str(source(c,asset_root)));by_id=elements(doc)
    material=by_id[c['material']]
    if missing:
        geometry=json.loads(damaged_paths.read_text(encoding='utf8'))
        distorted=geometry[name]
        assert material.getAttribute('d')!=distorted
        material.setAttribute('d',distorted)
        for id_ in c.get('pairedOutlines',[]):by_id[id_].setAttribute('d',geometry[id_])
    back='reviewed-garment'
    if c.get('sharedBackLayers'):
        back='garment-motion'
        wrap(doc,back,[by_id[id] for id in c['sharedBackLayers']])
    wrap(doc,'reviewed-garment',[material]);wrap(doc,'moving-detail',[by_id[id] for id in c['foreground']])
    motion_parts=[(back,'backMove'),('moving-detail','frontMove')]
    for id in c.get('frontAttachments',[]):
        owner='motion-'+id
        wrap(doc,owner,[by_id[id]])
        motion_parts.append((owner,'frontMove'))
    svg=folder/(name+('-missing' if missing else '-reference')+'.svg');svg.write_bytes(doc.toxml(encoding='utf8'))
    m=import_project(svg);m['title']=name+' · '+c['author']+' · '+c['license']
    m['rig']['parameters']={'slide':{'min':0,'max':1,'default':0}}
    m['rig']['forms']=[{'id':id+'-motion','target':id,'axes':[{'parameter':'slide','keys':[0,1]}],
                        'keys':[{'at':[1],'value':{'move':c[k]}}]} for id,k in motion_parts]
    m['animation']={'duration':FROZEN['motion']['duration'],'tracks':{'slide':FROZEN['motion']['keys']}}
    m['pose']={'slide':0};m['provenance']['garmentStudy']={'author':c['author'],'license':c['license'],'url':c['url'],
       'originalSha256':c['sha256'],'condition':'held-out region' if missing else 'full author layer','confirmed':c['basis']}
    return m


def rule(name,mode,case=None):
    c=case or FROZEN['cases'][name];motion=FROZEN['motion']
    return {'id':'cloth-contact','back':'reviewed-garment','front':'moving-detail','material':c['material'],
            'roi':c['roi'],'resolution':c['resolution'],'times':[i/motion['fps'] for i in range(motion['frames'])],
            'evidence':c['basis'],**({'coverage':mode} if mode else {})}


if __name__=='__main__':
    save_damaged_inputs()
