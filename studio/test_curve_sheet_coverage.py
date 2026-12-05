"""Observe the author's fading ink alone and a matched whole-material joint crop before and after."""
import argparse
import io
import json
import tempfile
from pathlib import Path
from xml.etree import ElementTree as ET
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from hair_fork_fixture import prepare
from hair_fork_metrics import bound,image_points,premul,sample
from observe import browser_for
from test_hair_fork_authored import runtime_page,capture,native,white


def hide_layers(node,ids):
    if not isinstance(node,list):return
    if node[1].get('id') in ids:node[1]['display']='none'
    for child in node[2:]:hide_layers(child,ids)


def interior_probes(reference,rest,view):
    # Distinguish a genuine fading interior from partial coverage of a very thin outline.
    y,x=np.mgrid[8:reference.shape[0]-8:8,8:reference.shape[1]-8:8]
    def user(q,start,size,pixels):return start+(q.ravel()+.5)*size/pixels
    pts=np.column_stack((user(x,view[0],view[2],reference.shape[1]),user(y,view[1],view[3],reference.shape[0])))
    a=sample(reference,pts,view)[:,3];unit=view[2]/1024
    around=np.stack([sample(reference,pts+[dx*unit,dy*unit],view)[:,3] for dx,dy in [(0,0),(-1,0),(1,0),(0,-1),(0,1)]])
    candidates=pts[(a>16)&(a<239)&(np.ptp(around,axis=0)<=8)]
    chosen=candidates[np.linspace(0,len(candidates)-1,min(48,len(candidates))).astype(int)]
    probes={name:[] for name in rest};colors={name:[] for name in rest}
    for p in chosen:
        for name,data in rest.items():
            try:q=bound(data,[p])
            except ValueError:continue
            probes[name]+=q;colors[name].append(sample(reference,np.array([p]),view)[0]);break
    return {name:(item,np.asarray(colors[name])) for name,item in probes.items() if item}


def affine_oracle(page,rest,posed,point,view):
    # Native SVG draws the original paint with the tested triangle's full affine at the same fractional pixel.
    m=np.linalg.solve(np.column_stack((rest,np.ones(3))),posed)
    coeff=m.reshape(-1).tolist()
    page.evaluate("m=>document.getElementById('native-affine').setAttribute('transform','matrix('+m.join(' ')+')')",coeff)
    scale=1024/view[2];screen=(point-np.array(view[:2]))*scale-.5;base=np.floor(screen).astype(int)
    crop=page.screenshot(clip={'x':int(base[0]),'y':int(base[1]),'width':2,'height':2},omit_background=True)
    a=premul(Image.open(io.BytesIO(crop)).convert('RGBA'));x,y=screen-base
    return (1-y)*((1-x)*a[0,0]+x*a[0,1])+y*((1-x)*a[1,0]+x*a[1,1])


def translucent_reference(browser,w,cfg,m,file,full):
    # Select material probes from the untouched artist fade at rest. Hide the two lower paints only in this observation.
    hidden=set(cfg['material']['layer6'])
    xml=ET.parse(full)
    for node in xml.getroot().iter():
        if node.get('id') in hidden:node.set('display','none')
    xml.write(full,encoding='utf8',xml_declaration=True);hide_layers(m['source']['svg'],hidden)
    file.write_text(json.dumps(m),encoding='utf8')
    native_large=premul(native(browser,full,2048));page,_=runtime_page(browser,w,file,m,1024)
    rest=page.evaluate('frame(0).maps');bindings={};weights=[.37,.29,.34]
    interiors=interior_probes(native_large,rest,cfg['view'])
    exact=browser.new_page(viewport={'width':1024,'height':1024});exact.goto(full.as_uri())
    exact.evaluate("""()=>{const child=document.getElementById('hair-material'),g=document.createElementNS(child.namespaceURI,'g');
                         g.id='native-affine';child.before(g);g.append(child)}""")
    for name,data in rest.items():
        tris=np.asarray(data['triangles']);points=np.einsum('i,tij->tj',weights,np.asarray(data['source'])[tris])
        colors=sample(native_large,points,cfg['view'])
        visible=(colors[:,3]>16)&(colors[:,3]<239)
        bindings[name]=(tris[visible],colors[visible])
    errors=[];alpha=[];oracle=[];smooth=[];rest_error=[]
    for f in [0,6,12,24,36,42,48]:
        posed=page.evaluate('n=>frame(n/24).maps',f);observed=premul(capture(page))
        for name,(tris,wanted) in bindings.items():
            q=np.einsum('i,tij->tj',weights,np.asarray(posed[name]['svg'])[tris])
            rgba=sample(observed,q,cfg['view']);d=abs(rgba-wanted);errors.extend(d.max(axis=1));alpha.extend(d[:,3])
            if f==0:rest_error.extend(d[:,3])
            for t,p,pixel in zip(tris,q,rgba):
                reference=affine_oracle(exact,np.asarray(rest[name]['source'])[t],np.asarray(posed[name]['svg'])[t],p,cfg['view'])
                oracle.append(float(abs(reference-pixel).max()))
        for name,(anchors,wanted) in interiors.items():
            q=image_points(posed[name],anchors);smooth.extend(abs(sample(observed,q,cfg['view'])-wanted).max(axis=1))
    exact.close();page.close();aa=np.concatenate([v[:,3] for _,v in bindings.values()])
    assert aa.size>=8 and min(aa)<128<max(aa),(aa.size,aa.tolist())
    return {'sourcePath':'path26924','underlyingPaintHiddenForThisObservation':sorted(hidden),'frames':[0,6,12,24,36,42,48],
            'triangleBarycentric':weights,'sourceAlphaRange':[float(min(aa)),float(max(aa))],'uniqueProbes':int(aa.size),
            'observations':len(errors),'alphaP95':float(np.percentile(alpha,95)),'alphaMax':float(max(alpha)),
            'premultipliedP95':float(np.percentile(errors,95)),'premultipliedMax':float(max(errors)),
            'neutralToSupersampledAlphaMax':float(max(rest_error)),'nativeAffineP95':float(np.percentile(oracle,95)),
            'nativeAffineMax':float(max(oracle)),'interiorProbes':sum(len(points) for points,_ in interiors.values()),
            'interiorObservations':len(smooth),'interiorToSupersampledP95':float(np.percentile(smooth,95)) if smooth else None,
            'interiorToSupersampledMax':float(max(smooth)) if smooth else None}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as root,sync_playwright() as api,browser_for(api) as browser:
        crops=[];rect=(319,405,369,435);frame=5
        for mode in ['separate','sheet']:
            w=Path(root)/mode;w.mkdir();cfg,m,file,full=prepare(w,mode);p,_=runtime_page(browser,w,file,m,1024)
            p.evaluate('n=>frame(n/24)',frame);im=capture(p);p.close();crops.append(white(im).crop(rect))
        card=Image.new('RGB',(800,240))
        for i,pic in enumerate(crops):card.paste(pic.resize((400,240),Image.Resampling.NEAREST),(i*400,0))
        card.save(out/'joint-before-after.png')
        report={'image':'joint-before-after.png','orderedConditions':['separate','sheet'],'frame':frame,'sourcePixelCrop':rect,
                'zoom':8,'interpolation':'nearest','fade':translucent_reference(browser,w,cfg,m,file,full)}
    (out/'coverage.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    print(json.dumps(verify(p.parse_args().output),ensure_ascii=False))
