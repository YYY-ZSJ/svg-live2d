"""Exercise an editable, shared shoe paint stack with parameter shapes and ankle bones together."""
import json
import subprocess

import numpy as np
from observe import HERE, pack
from test_export_media import difference, screenshot_surface, truth_page
from verify_skin_regions import export_and_edit, read
from verify_structure import command, write


def mixed_source_edit(browser, saved, case, work):
    project=read(saved);skin=project['rig']['skins'][0]
    bone=next(b['id'] for b in project['rig']['bones'] if b.get('evidence',{}).get('side')=='right')
    vertices=np.asarray(skin['mesh']['vertices']);weights=np.array([w.get(bone,0) for w in skin['vertexWeights']]);active=weights>0
    ys=vertices[:,1];low=ys[active].min();span=np.ptp(ys[active]);assert span>0
    offsets=[[0,round(float((y-low)*w*-.08),6)] for y,w in zip(ys,weights)]
    name='soleFlex';form={'id':name,'target':skin['target'],'axes':[{'parameter':name,'keys':[0,1]}],
                          'keys':[{'at':[1],'value':{'offsets':offsets}}]}
    steps=[{'op':'param.set','id':name,'value':{'label':'鞋底压缩','min':0,'max':1},'initial':0},
           {'op':'form.set','value':form},{'op':'track','name':name,'keys':[[0,0],[1.25,1],[2,0]]}]
    size=tuple(case['rasterSize']);mixed=work/'mixed.json';write(mixed,project);command(mixed,steps)
    only_form=work/'form-only.json';write(only_form,read(mixed))
    command(only_form,[{'op':'track','name':b,'keys':[[0,0],[2,0]]} for b in project['animation']['tracks']]);t=1.25
    def frame(path):
        html=path.with_suffix('.html');pack(path,html);page=truth_page(browser,html,size)
        try:return screenshot_surface(page,t)
        finally:page.close()
    combined=frame(mixed);bones=frame(saved);shape=frame(only_form)
    changes={'formContribution':difference(combined,bones),'boneContribution':difference(combined,shape)}
    assert all(v['over8']>10 for v in changes.values()),changes

    # Edit an authored contour node close to the flexed side's toe, in its native path space.
    page=truth_page(browser,saved.with_suffix('.html'),size);screenshot_surface(page,0);target=case['sharedFill']
    points=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'points',str(saved),target]))
    roi=case['zones'][0]['coreROI'];x,y=roi[0]+8,roi[3]-7
    chosen=page.evaluate('''([id,pts,x,y])=>{const el=document.querySelector('svg').getElementById(id),mat=el.getScreenCTM();
      return pts.map(p=>{const v=new DOMPoint(p.x,p.y).matrixTransform(mat);return {...p,dist:Math.hypot(v.x-x,v.y-y)}})
        .sort((a,b)=>a.dist-b.dist)[0]}''',[target,points,x,y]);page.close()
    assert chosen['dist']<25,chosen
    edited=work/'edited-node.json';write(edited,read(mixed));command(edited,[{'op':'point','id':target,'index':chosen['index'],
        'x':chosen['x'],'y':chosen['y']-span*.08}]);node_frame=frame(edited)
    changes['controlPointEdit']=difference(combined,node_frame);assert changes['controlPointEdit']['over8']>0,changes
    exported,style=export_and_edit(browser,edited,case,edited.with_suffix('.html'),work)
    return {**changes,**style,'editedPath':target,'editedPoint':chosen['index'],'mixedTime':t},exported
