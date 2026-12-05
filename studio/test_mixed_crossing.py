"""Check the final composition against alternate paint orders and independent spring/skinning calculations."""
import argparse
import copy
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from test_crossing_order import ART,SIZE
from test_export_media import difference,pixels,truth_page,screenshot_surface
from import_svg import import_project
from observe import browser_for,pack

VERTICES=np.array([[0,0],[240,0],[240,160],[0,160],[120,80]],float)
WEIGHTS=np.array([0,.3,.8,.2,.7])
DELTAS=np.array([[0,0],[0,0],[0,0],[0,0],[12,-15]])
ROOT=np.array([20,125])
def wave(t):return float(np.interp(t%2,[0,.5,1,1.5,2],[0,1,0,-1,0]))

def periodic_spring():
    hz=480;dt=1/hz;w=2*math.pi*1.4;z=.75
    def step(t,s):
        x,v=s;return np.array([v,w*w*(8*wave(t)-x)-2*z*w*v])
    s=np.zeros(2);states={}
    for i in range(12*2*hz+1):
        t=i*dt
        if i>=11*2*hz:states[i-11*2*hz]=float(s[0])
        a=step(t,s);b=step(t+dt/2,s+dt*a/2);c=step(t+dt/2,s+dt*b/2);d=step(t+dt,s+dt*c)
        s+=dt*(a+2*b+2*c+d)/6
    return lambda t:states[round(t*hz)]

def rotate(points,origin,angle):
    a=math.radians(angle);r=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])
    return (points-origin)@r.T+origin

def geometry(turn,offset):
    corrected=VERTICES+DELTAS*turn
    inertia=rotate(corrected,ROOT,offset);joint=rotate(inertia,ROOT,max(-5,min(5,8*turn)))
    return inertia+(joint-inertia)*WEIGHTS[:,None]

def project(folder):
    svg=folder/'source.svg';svg.write_text(ART.replace('</g></g></svg>','</g><path id="alt" d="M22 110h55v8H22z" fill="#a77440"/></g></svg>'),encoding='utf8')
    m=import_project(svg);rig=m['rig'];m['title']='半透明发束、袖口与附件';m['workspace']={'playing':False,'mode':'pose'}
    rig.update(parameters={'turn':{'min':-1,'max':1},'angle':{'min':-8,'max':8}},parameterDrivers=[{'source':'turn','target':'angle','keys':[[-1,-8],[1,8]]}],
        bones=[{'id':'base','length':16,'x':20,'y':125,'angle':0},{'id':'hinge','parent':'base','length':32,'x':0,'y':0,'angle':0,'drivers':{'angle':[{'parameter':'angle','gain':1}]}}],
        constraints=[{'id':'stop','type':'limit','bone':'hinge','min':-5,'max':5}],
        skins=[{'id':'hairskin','target':'lock','mesh':{'vertices':VERTICES.tolist(),'triangles':[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]},
                'vertexWeights':[{'base':1-w,'hinge':w} for w in WEIGHTS]}],
        forms=[{'id':'shape','target':'lock','axes':[{'parameter':'turn','keys':[-1,0,1]}],
                'keys':[{'at':[v],'value':{'offsets':(DELTAS*v).tolist()}} for v in [-1,1]]}],
        physics=[{'id':'elastic','target':'lock','kind':'rotate','driver':'angle','root':ROOT.tolist(),'gain':1,'frequency':1.4,'damping':.75,'limit':7,'initial':'cycle'}],
        slots=[{'id':'attachment','choices':{'sleeve':'sleeve','band':'alt'},'active':'sleeve','parameter':'turn','stops':[{'at':-1,'choice':'band'},{'at':-.6,'choice':'sleeve'}]}],
        crossings=[{'id':name,'parent':'scene','lower':'lock','upper':'sleeve','parameter':'turn','range':r,'region':[i*120,0,120,160]} for i,(name,r) in enumerate([('left',[.25,1]),('right',[-1,-.25])])])
    m['pose']={'turn':0,'angle':0};m['animation']={'duration':2,'loop':True,'tracks':{'turn':[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,-1,'linear'],[2,0]]}}
    m['provenance']={'source':'手绘合成回归','structure':'人工指定发束、袖口、两处交叉、附件与骨轴；全自动结构成绩另列'}
    return m,svg

def page_for(browser,folder,m,name):
    path=folder/(name+'.json');path.write_text(json.dumps(m),encoding='utf8')
    html=folder/(name+'.html');pack(path,html)
    page=truth_page(browser,html,SIZE)
    page.evaluate("""async()=>{const host=document.body.firstElementChild,m=studio.snapshot();
      const {mountDrawing}=await import('studio/runtime.mjs'),{sampleMotion}=await import('studio/motion-runtime.mjs');
      const d=mountDrawing(host,m);window.renderTruth=t=>d.draw(sampleMotion(m,t),{animation:true,time:t,inspectGeometry:true});
      window.neutral=()=>d.draw({turn:0,angle:0},{animation:false,inspectGeometry:true});}""")
    return page

def verify(out):
    spring=periodic_spring();frames=49
    with TemporaryDirectory() as dir,sync_playwright() as pw,browser_for(pw) as browser:
        tmp=Path(dir);m,svg=project(tmp);actual=page_for(browser,tmp,m,'mixed')
        plain=copy.deepcopy(m);plain['rig']['crossings']=[];normal=page_for(browser,tmp,plain,'normal')
        scene=next(n for n in plain['source']['svg'][2:] if isinstance(n,list) and n[1].get('id')=='scene')
        scene[2],scene[3]=scene[3],scene[2];swap=page_for(browser,tmp,plain,'swapped')
        native=browser.new_page(viewport={'width':240,'height':160});native.goto(svg.as_uri())
        native.evaluate("document.getElementById('alt').setAttribute('display','none')");actual.evaluate('window.neutral()')
        rest=difference(pixels(actual.screenshot(omit_background=True)),pixels(native.screenshot(omit_background=True)))
        peak_v=peak_s=peak_rgba=0;over=0;poses=[];first=None;reverse=0
        for i in [*range(frames),36,12,0,48]:
            t=i/24;v=wave(t);r=actual.evaluate('t=>renderTruth(t)',t)
            ref_s=np.clip(spring(t)-8*v,-7,7);peak_s=max(peak_s,abs(r['physics'][0]['offset']-ref_s))
            expected=geometry(v,ref_s);observed=np.array(r['modeling']['meshes']['lock']['surfaceMap']['svg'])
            peak_v=max(peak_v,float(np.linalg.norm(expected-observed,axis=1).max()))
            assert r['modeling']['slots']['attachment']==('band' if v<-.6 else 'sleeve')
            painted=pixels(actual.screenshot(omit_background=True));ref=screenshot_surface(normal,t);changed=screenshot_surface(swap,t)
            if v>=.25:ref[:,:120]=changed[:,:120]
            if v<=-.25:ref[:,120:]=changed[:,120:]
            delta=difference(painted,ref);peak_rgba=max(peak_rgba,delta['max']);over=max(over,delta['over8'])
            if first is None:first=painted.copy()
            if i in (0,48):reverse=max(reverse,difference(first,painted)['max'])
            if len(poses)<3 and i in (0,12,36):poses.append(painted)
        out.mkdir(exist_ok=True,parents=True);sheet=Image.new('RGBA',(3*240,160))
        for i,img in enumerate(poses):sheet.paste(Image.fromarray(img.astype('uint8')),(i*240,0))
        sheet.save(out/'mixed-crossing.png');(out/'mixed-crossing.svgrig.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        result={'size':SIZE,'frames':frames,'reverseAndLoopSeeks':[1.5,.5,0,2],'maxVertexErrorSvg':peak_v,'maxSpringAngleErrorDegrees':peak_s,
                'nativeRest':rest,'layerComparisonMaxRgba':peak_rgba,'maxPixelsOver8':over,'loopAndReseekMax':reverse,
                'reference':'静止图按原生 SVG；弹簧独立 480Hz RK4 周期解、五点蒙皮解析矩阵；两种完整绘序独立渲染后按区取色'}
        (out/'mixed-crossing.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n');print(result)
        assert peak_v<.001 and peak_s<.0001 and rest['max']==0 and reverse<=1 and over==0,result
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);a=p.parse_args();verify(a.out)
