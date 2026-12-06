"""Independent, pre-registered full-figure check of a master toe paint and a linked, wider sole."""
import argparse
import hashlib
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference
from test_limb_binding import BASE
from verify_lotus_surface import extend_in_editor,pictures,read
from verify_structure import command,write

PROTOCOL=BASE/'span/surface-extension/independent.json'


def source_geometry(browser,path,case,work):
    entry=work/'rest.html';pack(path,entry);page=open_page(browser,entry,(700,720),False)
    try:return page.evaluate('''([owner,sole])=>{
      const svg=document.querySelector('#drawing svg'),a=svg.getElementById(owner),b=svg.getElementById(sole);
      const local=a.getScreenCTM(),toRoot=svg.getScreenCTM().inverse().multiply(local);
      const box=a.getBBox(),other=b.getBBox(),matrix=local.inverse().multiply(b.getScreenCTM());
      const corners=[[0,0],[1,0],[1,1],[0,1]].map(([x,y])=>new DOMPoint(other.x+x*other.width,other.y+y*other.height).matrixTransform(matrix));
      const lo=[Math.min(box.x,...corners.map(p=>p.x)),Math.min(box.y,...corners.map(p=>p.y))];
      const hi=[Math.max(box.x+box.width,...corners.map(p=>p.x)),Math.max(box.y+box.height,...corners.map(p=>p.y))];
      const p=new DOMPoint(box.x+box.width/2,box.y).matrixTransform(toRoot);
      return {owner:[box.x,box.y,box.width,box.height],bounds:[...lo,hi[0]-lo[0],hi[1]-lo[1]],axis:[p.x,p.y],soleInMaster:corners.map(p=>[p.x,p.y])};
    }''',[case['master'],case['linked']])
    finally:page.close()


def rig_commands(box,case):
    x,y,w,h=box['owner'];axis=box['axis'];verts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x+w/2,y+h/2]]
    rows=[{'ankle':1} for _ in range(4)]+[{'body':1}]
    return [{'op':'param.set','id':'bend','value':{'label':'侧鞋形变','min':-8,'max':8},'initial':0},
            {'op':'skeleton.set','value':{'id':'body','x':0,'y':0,'length':1,'angle':0}},
            {'op':'skeleton.set','value':{'id':'ankle','x':axis[0],'y':axis[1],'length':1,'angle':0,'parent':'body','drivers':{'angle':[{'parameter':'bend','gain':1}]}}},
            {'op':'skin.set','value':{'id':'toe','target':case['master'],'mesh':{'vertices':verts,'triangles':[[i,(i+1)%4,4] for i in range(4)]},'vertexWeights':rows,'render':'path'}},
            {'op':'meshLink.set','value':{'id':'sole','source':'toe','target':case['linked'],'render':'path'}},
            {'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'bend','keys':[[i/2,d,'linear'] for i,d in enumerate(case['driveDegrees'])]}]


def posed_vertices(browser,path,case,work):
    entry=work/(path.stem+'-observe.html');pack(path,entry);page=open_page(browser,entry,(740,720),False)
    try:return page.evaluate('''([times,id])=>times.map(t=>{const {pose}=studio.seek(t);return studio.preview(pose,{inspectGeometry:true}).modeling.meshes[id].surfaceMap.svg.slice(0,5)})''',[case['times'],case['master']])
    finally:page.close()


def run(out):
    out.mkdir(parents=True,exist_ok=True);case=read(PROTOCOL);src=(PROTOCOL.parent/case['source']).resolve();assert hashlib.sha256(src.read_bytes()).hexdigest()==case['sha256']
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
        work=Path(t);raw=work/'raw.json';small=work/'small.json';big=work/'wide.json';model=import_project(src);write(raw,model);write(small,model)
        geo=source_geometry(browser,raw,case,work);command(small,rig_commands(geo,case));extend_in_editor(browser,small,big,'toe',geo['bounds'],work)
        a=np.asarray(posed_vertices(browser,small,case,work));b=np.asarray(posed_vertices(browser,big,case,work));delta=float(np.max(np.abs(a-b)));assert delta<1e-10
        view={'id':'full','view':model['view'],'width':case['raster'][0],'height':case['raster'][1]}
        ref=pictures(browser,raw,work,view,[0])[0];with_small=pictures(browser,small,work,view,case['times']);with_big=pictures(browser,big,work,view,case['times']);changes=[]
        for t,old,new in zip(case['times'],with_small,with_big):
            changes.append({'t':t,'expandedVsNarrow':difference(old,new),'oppositeShoeVsNative':difference(ref[570:,199:],new[570:,199:]),'upperBodyVsNative':difference(ref[:535],new[:535])})
        assert all(not c['upperBodyVsNative']['max'] and not c['oppositeShoeVsNative']['max'] for c in changes)
        assert difference(ref,with_big[0])['max']==0 and difference(ref,with_big[-1])['max']==0
        assert max(x['expandedVsNarrow']['over8'] for x in changes)>0
        x,y,w,h=geo['bounds'];assert all(x-1e-8<=px<=x+w+1e-8 and y-1e-8<=py<=y+h+1e-8 for px,py in geo['soleInMaster'])
        write(out/'replay.json',{'samples':changes,'geometry':geo,'poseVertexError':delta,'editSaveUndoRedoCli':True,'source':case['sha256'],'humanSeconds':None})
        with zipfile.ZipFile(out/'firkin.zip','w',zipfile.ZIP_DEFLATED) as z:z.write(big,'editable.svgrig.json');z.writestr('CREDITS.txt','Cartoon man 15, Firkin, CC0. https://openclipart.org/detail/237788\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);run(parser.parse_args().output)
