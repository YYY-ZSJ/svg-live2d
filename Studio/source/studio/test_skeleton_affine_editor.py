"""Check native affine controls and a skinned, clipped gradient against browser matrix primitives."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import diff,picture,sheet


def prepare(folder):
    project=folder/'fixture.json'
    cmd="import {modelingFixture} from './test_modeling_fixture.mjs';console.log(JSON.stringify(modelingFixture()));"
    project.write_bytes(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE))
    entry=folder/'edit.html';pack(project,entry,'editor');return project,entry


def setup(browser,entry,folder):
    p=open_page(browser,entry,(1250,870),capture=False)
    p.evaluate("""()=>{const m=studio.snapshot(),b=m.rig.bones[0],ds={};
      for(const [k,gain] of Object.entries({angle:9,scaleX:.16,scaleY:.08,shear:13}))ds[k]=[{parameter:'flex',gain}];
      studio.dispatch({op:'batch',commands:[
        {op:'param.set',id:'flex',value:{min:-1,max:1},initial:0},
        {op:'skeleton.set',value:{id:'carrier',length:20,x:25,y:50,angle:0,drivers:ds}},
        {op:'skeleton.set',value:{...b,parent:'carrier',x:0,y:0}},
        {op:'track',name:'flex',keys:[[0,0],[.8,1],[2.2,-1],[3,0]]}]});}""")
    group=p.locator('details').filter(has=p.get_by_label('建模类别')).first
    group.locator('summary').first.click();group.get_by_label('建模类别').select_option('skeleton')
    group.get_by_label('建模条目').select_option('carrier')
    for label,value in [('骨骼横向缩放','1.12'),('骨骼纵向缩放','-.85'),('骨骼剪切角（°）','19')]:
        group.get_by_label(label).fill(value)
    group.get_by_role('button',name='应用骨骼局部变换').click()
    b=p.evaluate("studio.snapshot().rig.bones.find(b=>b.id==='carrier')")
    assert [b['scaleX'],b['scaleY'],b['shear']]==[1.12,-.85,19]
    group.get_by_label('建模条目').select_option('upper');group.get_by_label('父变换继承方式').select_option('stretch')
    group.get_by_role('button',name='应用骨骼局部变换').click()
    get_mode="studio.snapshot().rig.bones.find(b=>b.id==='upper').inherit??'normal'"
    assert p.evaluate(get_mode)=='stretch';p.locator('#undo').click();assert p.evaluate(get_mode)=='normal'
    p.locator('#redo').click();assert p.evaluate(get_mode)=='stretch'
    with p.expect_download() as dl:p.locator('#save').click()
    saved=folder/'affine.svgrig.json';dl.value.save_as(saved);p.locator('#file').set_input_files(saved)
    assert p.evaluate(get_mode)=='stretch'
    # Drag the displayed endpoint of a reflected local bone under a sheared parent frame.
    p.evaluate("()=>{const b=studio.snapshot().rig.bones.find(b=>b.id==='lower');studio.dispatch({op:'skeleton.set',value:{...b,scaleX:-1.3}});}")
    group.get_by_label('建模条目').select_option('lower')
    group.get_by_text('图上编辑骨点与网格',exact=True).click()
    errors={}
    for mode in ('normal','direction','directionUpright','worldStretch'):
        group.get_by_label('父变换继承方式').select_option(mode)
        if mode.startswith('direction'):
            group.get_by_label('定长方向偏角').fill('11')
        group.get_by_role('button',name='应用骨骼局部变换').click()
        handle=group.locator('circle[data-handle="tip"]');handle.scroll_into_view_if_needed()
        x,y,wanted=handle.evaluate("""e=>{const m=e.ownerSVGElement.getScreenCTM(),v=new DOMPoint(e.cx.baseVal.value,e.cy.baseVal.value).matrixTransform(m);
          const q=new DOMPoint(v.x+13,v.y-11).matrixTransform(m.inverse());return [v.x,v.y,[q.x,q.y]];}""")
        p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+13,y-11,steps=4);p.mouse.up()
        pos=p.evaluate("""()=>{const m=studio.preview({turn:0,bend:0,flex:0}).modeling.bones.lower;
          const len=studio.snapshot().rig.bones.find(b=>b.id==='lower').length;return [m[4]+len*m[0],m[5]+len*m[1]];}""")
        drag_error=sum((a-b)**2 for a,b in zip(pos,wanted))**.5
        assert drag_error<.01,(mode,pos,wanted,drag_error)
        errors[mode]=drag_error
        p.locator('#undo').click()
    p.close();return saved,errors


# DOMMatrix native transform primitives and independently specified stretch-only inheritance:
# this carrier's signed X is positive and Y is reflected at every sampled pose.
REFERENCE="""q=>{
 const actual=studio.preview(q,{inspectGeometry:true}).modeling,root=document.querySelector('#drawing svg');
 const asArray=m=>[m.a,m.b,m.c,m.d,m.e,m.f],point=(m,p)=>{const v=new DOMPoint(...p).matrixTransform(m);return [v.x,v.y];};
 function world({flex=0,bend=0,turn=0}){
   const t=new DOMMatrix().translate(25,50).rotate(9*flex);
   const carrier=t.skewX(19+13*flex).scale(1.12+.16*flex,-.85+.08*flex);
   const upper=new DOMMatrix().translate(25,50).skewX(-19-13*flex).scale(1.12+.16*flex,.85-.08*flex).rotate(turn);
   const lower=upper.translate(49,0).rotate(bend);
   return {carrier,upper,lower};
 }
 const pose=world(q),base=world({}),delta={};
 let boneError=0;for(const id of Object.keys(pose)){
   const m=asArray(pose[id]);boneError=Math.max(boneError,...m.map((v,i)=>Math.abs(v-actual.bones[id][i])));
   delta[id]=pose[id].multiply(base[id].inverse());
 }
 const skin=studio.snapshot().rig.skins.find(s=>s.target==='sleeve'),vs=skin.mesh.vertices;
 const out=vs.map(([x,y],i)=>{const w=skin.vertexWeights[i],p=[x+25,y+50],a=point(delta.upper,p),b=point(delta.lower,p);
   return a.map((v,j)=>v*w.upper+b[j]*w.lower);});
 const tested=actual.meshes.sleeve.surfaceMap.svg,error=Math.max(...out.map((p,i)=>Math.hypot(...p.map((v,j)=>v-tested[i][j]))));
 const palm=root.getElementById('palm'),toRoot=root.getScreenCTM().inverse().multiply(palm.getScreenCTM());
 const handError=Math.hypot(...point(delta.lower,[123,50]).map((v,i)=>v-point(toRoot,[0,0])[i]));
 const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],minus=(a,b)=>a.map((v,i)=>v-b[i]);
 function surface(p){
   for(const tri of skin.mesh.triangles){const [a,b,c]=tri.map(id=>vs[id]),ab=minus(b,a),ac=minus(c,a),ap=minus(p,a),det=cross(ab,ac);
     const v=cross(ap,ac)/det,w=cross(ab,ap)/det,u=1-v-w;
     if(Math.min(u,v,w)<-1e-8)continue;
     const [A,B,C]=tri.map(id=>out[id]),mapped=A.map((_,j)=>A[j]*u+B[j]*v+C[j]*w);
     return point(root.getScreenCTM(),mapped);
   }
   throw Error('测试材质点在网格之外');
 }
 return {boneError,error,handError,pixels:[[24,-7],[36,6],[64,6],[89,-5],[30,-18],[71,18]].map(surface)};
}"""


def verify(browser,original,saved,folder,out):
    first=folder/'original.html';e=folder/'editor.html';v=folder/'player.html';pack(original,first);pack(saved,e,'editor');pack(saved,v)
    original_page=open_page(browser,first,(600,400));p=open_page(browser,v,(600,400));editor=open_page(browser,e,(600,400))
    for page in [p,original_page]:page.evaluate('studio.seek(0)')
    rest=picture(screenshot(p));assert diff(rest,picture(screenshot(original_page)))['max_rgb']==0;original_page.close()
    poses=[{'flex':0,'turn':0,'bend':0},{'flex':1,'turn':22,'bend':33},{'flex':-.85,'turn':-19,'bend':-21},{'flex':.65,'turn':8,'bend':-28}]
    colors=None;material_error=0;max_bone=max_mesh=max_hand=0;images=[]
    for pose in poses:
        r=p.evaluate(REFERENCE,pose);im=picture(screenshot(p)).convert('RGB');images.append(im)
        samples=[im.getpixel((round(x),round(y))) for x,y in r['pixels']]
        if colors is None:colors=samples
        material_error=max(material_error,max(abs(x-y) for s,t in zip(samples,colors) for x,y in zip(s,t)))
        max_bone=max(max_bone,r['boneError']);max_mesh=max(max_mesh,r['error']);max_hand=max(max_hand,r['handError'])
    # Chromium's skew and screen CTMs carry single-precision round-off at this view size.
    assert max(max_bone,max_mesh,max_hand)<5e-5,(max_bone,max_mesh,max_hand)
    assert max(colors[0])-min(colors[0])>50 and colors[-1]==colors[-2] and material_error<=4,(colors,material_error)
    largest=diff(images[0],images[1])['pixels_gt2'];assert largest>6000
    for t in [0,.4,.8,1.5,2.2,2.7,3]:
        a=p.evaluate('t=>studio.seek(t)',t);b=editor.evaluate('t=>studio.seek(t)',t)
        assert a['modeling']['bones']==b['modeling']['bones'] and diff(picture(screenshot(p)),picture(screenshot(editor)))['max_rgb']==0
    assert diff(rest,picture(screenshot(p)))['max_rgb']==0;p.close();editor.close()
    sheet(out/'affine-sleeve.png',list(zip(['静止','屈臂下摆','抬臂上摆','反向弯曲'],images)),250)
    return {'boneMatrixMax':max_bone,'meshSurfaceMax':max_mesh,'palmOriginMax':max_hand,'materialSamples':len(colors)*len(poses),
            'materialMaxChannel':material_error,'firstMotionChangedPixels':largest,'restVsOriginalMaxRGB':0,
            'editorPlayerTimelineSamples':7,'editorPlayerAndLoopMaxRGB':0,'uiUndoRedoAndReopen':True}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path)
    args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        root=Path(tmp);original,entry=prepare(root);saved,drag_error=setup(browser,entry,root);report=verify(browser,original,saved,root,args.output)
        report['reflectedTipDragError']=drag_error['normal']
        report['tipDragByMode']=drag_error
        if args.project:args.project.write_bytes(saved.read_bytes())
        report['browser']=browser.version
    data=json.dumps(report,ensure_ascii=False,indent=2);(args.output/'affine-browser.json').write_text(data,encoding='utf8',newline='\n');print(data)


if __name__=='__main__':main()
