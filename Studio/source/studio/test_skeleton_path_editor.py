"""Check native open/closed guide paths on two existing characters against Chromium's own arc-length geometry."""
import argparse
import json
import math
import shutil
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import diff,picture,sheet


# Reference samples come from the browser's SVGGeometryElement. Root-space integration accounts for
# a rotated/anisotropic projected parent, for which local path length is not the root-space length.
REFERENCE="""({guide,angles})=>{
 const el=document.querySelector('#drawing svg').getElementById(guide),root=document.querySelector('#drawing svg');
 const n=2048,l=el.getTotalLength(),m=root.getScreenCTM().inverse().multiply(el.getScreenCTM());
 const poly=Array.from({length:n+1},(_,i)=>el.getPointAtLength(l*i/n).matrixTransform(m)),s=[0];
 for(let i=1;i<=n;i++)s.push(s[i-1]+Math.hypot(poly[i].x-poly[i-1].x,poly[i].y-poly[i-1].y));
 const total=s[n],closed=el.getAttribute('d').trim().toLowerCase().endsWith('z');
 const sample=dist=>{if(closed)dist=(dist%total+total)%total;let a=0,b=n;
  while(b-a>1){const mid=(a+b)>>1;if(s[mid]<=dist)a=mid;else b=mid;}
  const t=(dist-s[a])/(s[a+1]-s[a]);return ['x','y'].map(k=>poly[a][k]+(poly[a+1][k]-poly[a][k])*t);};
 return angles.map(p=>{const v=total*p/100,q=sample(v),a=closed&&Math.abs(p%100)<1e-10?q:sample(v-total*.0007),b=sample(v+total*.0007);
  return {point:q,angle:Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI,total};});}
"""


def add_markers(page, view):
    width=view[2]/90;cmds=[{'op':'param.set','id':'pathTravel','value':{'min':-120,'max':200,'unit':'%'},'initial':0}]
    for i in range(3):
        target=f'guide-pin-{i}';bone=f'rider-{i}'
        cmds.extend([{'op':'create','tag':'path','id':target,'attrs':{'d':f'M{-width} {-width} L{2*width} 0 L{-width} {width}Z',
             'fill':['#b61e54','#006b72','#d38400'][i],'stroke':'white','stroke-width':str(width*.27)}},
             {'op':'skeleton.set','value':{'id':bone,'x':0,'y':0,'angle':0,'length':width*2,**({'parent':'rider-0'} if i==1 else {})}},
             {'op':'skin.set','value':{'id':'skin-'+bone,'target':target,'weights':{bone:1}}}])
    page.evaluate('commands=>studio.dispatch({op:"batch",commands})',cmds)


def configure_by_ui(page, guide):
    main=page.locator('details').filter(has=page.get_by_label('建模类别')).first
    main.locator('summary').first.click();main.get_by_label('建模类别').select_option('constraint')
    main.get_by_text('沿 SVG 路径放置骨骼',exact=True).click();main.get_by_label('路径约束 ID').fill('route')
    main.get_by_label('导向 SVG 路径').select_option(guide)
    for i in range(3):
        main.get_by_label('待加入的骨骼').select_option(f'rider-{i}');main.get_by_role('button',name='追加骨骼').click()
    main.get_by_label('路径位置单位').select_option('percent');main.get_by_label('骨骼间距模式').select_option('percent');main.get_by_label('骨骼间距',exact=True).fill('7')
    main.get_by_role('button',name='保存路径约束').click()
    assert '3 根骨骼' in main.get_by_label('路径约束诊断').inner_text(),(guide,page.locator('#msg').inner_text(),main.get_by_label('路径约束 ID').input_value())
    rule=page.evaluate("studio.snapshot().rig.constraints.find(c=>c.id==='route')")
    rule['drivers']={'position':[{'parameter':'pathTravel','gain':1}]};rule['tolerance']=.002
    page.evaluate("value=>studio.dispatch({op:'constraint.set',value})",rule)


def check_positions(page,guide):
    peak=angle_error=length_error=0;checks=0;has_sway=page.evaluate("Object.hasOwn(studio.snapshot().rig.parameters,'sway')")
    for yaw in [0,7,-7]:
        for progress in [-24,0,13,34,63,89,101,113]:
            pose={'pathTravel':progress,'yaw':yaw};
            if has_sway:pose['sway']=0 if yaw==0 else math.copysign(2,yaw)
            r=page.evaluate("p=>studio.preview(p).modeling",pose);angles=[progress+7*i for i in range(3)]
            ref=page.evaluate(REFERENCE,{'guide':guide,'angles':angles});route=r['paths']['route']
            for i,expected in enumerate(ref):
                m=r['bones'][f'rider-{i}'];peak=max(peak,math.dist(m[4:6],expected['point']));checks+=1
                angle_error=max(angle_error,abs((math.degrees(math.atan2(m[1],m[0]))-expected['angle']+180)%360-180));
                length_error=max(length_error,abs(route['length']-expected['total']))
    return {'boneSamples':checks,'yawDegrees':[0,7,-7],'carrierSwayDegrees':[0,2,-2] if has_sway else [],'maxNativePointError':peak,'maxNativeAngleDegrees':angle_error,'maxNativeArcLengthError':length_error}


def run_case(browser,tmp,example,guide,keep):
    project=HERE/'examples'/f'{example}.svgrig.json';model=json.loads(project.read_bytes());editor=tmp/(example+'.html');pack(project,editor,'editor')
    page=open_page(browser,editor,(1200,850),capture=False);page.evaluate('studio.preview({yaw:0})')
    add_markers(page,model['view']);configure_by_ui(page,guide);measure=check_positions(page,guide)
    assert measure['maxNativePointError']<.45 and measure['maxNativeAngleDegrees']<3.0,(example,measure)
    page.evaluate("studio.dispatch({op:'pose',values:{pathTravel:33,yaw:0}})")
    prior=page.evaluate("studio.observe().modeling.paths.route.length")
    old=page.evaluate('id=>studio.inspect(id).attrs.d',guide);view=model['view']
    page.evaluate("""([id,dx,dy])=>{const p=document.querySelector('#drawing svg').getElementById(id).getPointAtLength(0);
      return studio.dispatch({op:'point',id,index:0,x:p.x+dx,y:p.y+dy});}""",[guide,view[2]*.06,view[3]*.02])
    changed=page.evaluate('studio.observe().modeling.paths.route.length');assert abs(prior-changed)>1
    page.evaluate("studio.dispatch({op:'undo'})");assert page.evaluate('id=>studio.inspect(id).attrs.d',guide)==old
    assert math.isclose(page.evaluate('studio.observe().modeling.paths.route.length'),prior,abs_tol=1e-9)
    page.evaluate("studio.dispatch({op:'track',name:'pathTravel',keys:[[0,0],[1,82],[3,-24],[4,0]]})")
    snapshot=page.evaluate('studio.snapshot()');saved=tmp/(example+'-path.svgrig.json');saved.write_text(json.dumps(snapshot,ensure_ascii=False),encoding='utf8');page.close()
    if keep:shutil.copyfile(saved,keep/saved.name)
    play=tmp/(example+'-player.html');edit=tmp/(example+'-reopen.html');pack(saved,play);pack(saved,edit,'editor')
    size=(320,320) if example=='crystal' else (320,400);a=open_page(browser,play,size);b=open_page(browser,edit,size);images=[]
    for t in [0,1,3,4]:
        aa=a.evaluate('t=>studio.seek(t)',t);bb=b.evaluate('t=>studio.seek(t)',t)
        ar=aa['modeling']['paths']['route'];br=bb['modeling']['paths']['route'];assert abs(ar['length']-br['length'])<1e-8,(ar['length'],br['length'])
        assert max(math.dist(i['point'],j['point']) for i,j in zip(ar['targets'],br['targets']))<1e-8
        frame=picture(screenshot(a));assert diff(frame,picture(screenshot(b)))['max_rgb']==0;images.append(frame)
    assert diff(images[0],images[-1])['max_rgb']==0;a.close();b.close()
    return {'source':model['source']['sha256'],'path':guide,'closed':aa['modeling']['paths']['route']['closed'],
            **measure,'originalLength':prior,'afterPathEditLength':changed,'undoRestoresLength':True,'editorVsPlayerAndLoopMaxRgb':0},images


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--projects',type=Path);args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    if args.projects:args.projects.mkdir(parents=True,exist_ok=True)
    report={}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for example,guide in [('crystal','native-path-1'),('pink-costume','native-path-10')]:
            report[example],frames=run_case(browser,Path(tmp),example,guide,args.projects)
            sheet(args.output/(example+'-path.png'),[(s,im) for s,im in zip(['0 s','1 s','3 s'],frames)],230)
        report['browser']=browser.version
    text=json.dumps(report,ensure_ascii=False,indent=2);(args.output/'path-browser.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
