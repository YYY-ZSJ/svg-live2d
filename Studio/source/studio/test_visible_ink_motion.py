"""Independently locate the original mouse character's four visible interior paint strokes on moving SVG surfaces."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright
from hair_fork_metrics import premul
from observe import HERE,browser_for,pack
from test_curve_sheet_coverage import hide_layers
from test_export_media import pixels,truth_page
from test_export_display import export_bytes
from test_hair_fork_authored import capture
from test_ink_positions import score_positions

AREA=HERE/'examples/hair-hand-evidence'
PAINT='strand-paint-lines'


def original_reference(browser,source,index,size,work):
    tree=ET.parse(source)
    groups={e.get('id'):e for e in tree.iter() if e.get('id')}
    for name in ('hand-pose','strand-body'):groups[name].set('display','none')
    for i,element in enumerate(groups[PAINT]):
        if i!=index:element.set('display','none')
    root=tree.getroot();root.set('width',str(size[0]));root.set('height',str(size[1]))
    path=work/'reference.svg';tree.write(path,encoding='utf-8',xml_declaration=True)
    page=browser.new_page(viewport=dict(zip(('width','height'),size)))
    page.goto(path.as_uri());image=premul(capture(page));page.close()
    return image


def group_with_id(node,id_):
    if not isinstance(node,list):return None
    if node[1].get('id')==id_:return node
    for child in node[2:]:
        match=group_with_id(child,id_)
        if match is not None:return match


def observe_ink(browser,work,spec,path_id,score=score_positions,render=None,export_samples=None):
    model=json.loads((AREA/spec['sourceProject']).read_bytes())
    if render:model['rig']['meshLinks'][0]['render']=render
    paint=group_with_id(model['source']['svg'],PAINT)
    ids=[n[1]['id'] for n in paint[2:] if isinstance(n,list)]
    reference=original_reference(browser,AREA/spec['art'],ids.index(path_id),spec['truthSize'],work)
    hide_layers(model['source']['svg'],{'hand-pose','strand-body',*ids}-{path_id})
    file=work/'isolated.json';file.write_text(json.dumps(model),encoding='utf8')
    html=work/'view.html';pack(file,html)
    pg=truth_page(browser,html,spec['pixelSize'],geometry=True)
    methods=set()
    def maps(t):
        mesh=pg.evaluate('t=>renderTruth(t).modeling.meshes["strand-paint-lines"]',t)
        report=mesh.get('rendering')
        if report:methods.add(report.get('reason',report['method']))
        return {PAINT:mesh['surfaceMap']}
    def frame(t,samples=export_samples):
        mapping=maps(t)
        if samples is None:return mapping,premul(capture(pg))
        w,h=spec['pixelSize']
        png=export_bytes(pg,dict(format='png',width=w,height=h,time=t,supersample=samples))
        image=pixels(png)
        assert image.shape==(h,w,4)
        return mapping,premul(image)
    x,y,w,h=spec['view'];step=spec['rowStepSvg']
    cfg={'view':spec['view'],'anchors':{PAINT:[[x,k] for k in range(y+step,y+h,step)]}}
    try:
        result=score(spec,cfg,path_id,reference,maps(0),frame)
        if render:result['rendering']=sorted(methods)
        return result
    finally:pg.close()


def registration():
    spec=json.loads((AREA/'ink-position-protocol.json').read_bytes())
    for name,key in [('sourceProject','projectSha256LF'),('art','svgSha256LF')]:
        actual=hashlib.sha256((AREA/spec[name]).read_bytes().replace(b'\r\n',b'\n')).hexdigest()
        if actual!=spec[key]:raise ValueError('登记的源图或动作工程内容变化 '+spec[name])
    return spec


def main(output,render=None,export_samples=None,output_scale=1):
    spec=registration()
    # Additional output-density study. Keep anchors, search distances and acceptance in original display units.
    if output_scale!=1:spec=dict(spec,pixelSize=[v*output_scale for v in spec['pixelSize']])
    rows=[]
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        for id_ in spec['testedPaths']:
            work=Path(folder)/id_;work.mkdir()
            result=observe_ink(browser,work,spec,id_,render=render,export_samples=export_samples);rows.append(result)
            print(id_,{k:result.get(k) for k in ('uniqueAnchors','attempted','located','maxPx','nonuniqueCrossings','passedTwoPx','rendering')},flush=True)
    output.parent.mkdir(parents=True,exist_ok=True)
    result={'registration':'05d95f0' if render else 'f61e98f','strokes':rows}
    if export_samples:result['pngSupersample']=export_samples
    if output_scale!=1:result.update(outputSize=spec['pixelSize'],outputScale=output_scale,displaySide=spec['displaySide'])
    output.write_text(json.dumps(result,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    return all(row['passedTwoPx'] is True and row['shiftedControl']['rejected'] for row in rows)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    p.add_argument('--export-samples',type=int,choices=[1,2,4])
    p.add_argument('--output-scale',type=int,choices=[1,2,4],default=1,help='额外分辨率实验，保持原稿与显示单位')
    p.add_argument('--render',choices=['path']);args=p.parse_args()
    raise SystemExit(0 if main(args.output,args.render,args.export_samples,args.output_scale) else 1)
