"""Verify editable parent rotation/child lattice, independent arm skin and a real blink animation."""
import argparse
import json
import math
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from test_skeleton_affine_editor import prepare
from verify_head import diff,picture,sheet


def select(p,target):
    p.evaluate("id=>studio.dispatch({op:'selection.set',ids:[id]})",target)


def save(p,file):
    with p.expect_download() as download:p.locator('#save').click()
    download.value.save_as(file)


def create_controls(browser,entry,tmp):
    p=open_page(browser,entry,(1240,900),capture=False)
    p.evaluate("""()=>{for(const id of ['twist','curve'])studio.dispatch({op:'param.set',id,value:{min:-1,max:1},initial:0});}""")
    select(p,'character');ui=p.locator('details').filter(has=p.get_by_label('建模类别')).first
    ui.locator('summary').first.click();ui.get_by_label('建模类别').select_option('deformer')
    ui.get_by_text('父子旋转与弯曲变形器',exact=True).click()
    # The details toggle populates the parameters and resets the ID in the same refresh.
    ui.get_by_label('变形参数',exact=True).select_option('twist')
    ui.get_by_label('变形器 ID').fill('shoulder-turn')
    ui.get_by_label('正向极值角度或格点位移').fill('22');ui.get_by_role('button',name='建立变形器').click()
    ui.get_by_role('button',name='绑定当前 SVG 对象').click()
    select(p,'sleeve');ui.get_by_role('button',name='新建',exact=True).click()
    ui.get_by_label('变形器 ID').fill('fabric-warp');ui.get_by_label('变形方式').select_option('warp');ui.get_by_label('上级变形器').select_option('shoulder-turn')
    ui.get_by_label('变形参数',exact=True).select_option('curve');ui.get_by_label('正向极值角度或格点位移').fill('11')
    ui.get_by_role('button',name='建立变形器').click();ui.get_by_role('button',name='绑定当前 SVG 对象').click()
    ui.get_by_label('控制格点序号').fill('4');ui.get_by_label('格点横向位移').fill('4.5');ui.get_by_label('格点纵向位移').fill('2.5')
    ui.get_by_role('button',name='写入控制格点').click()
    get="studio.snapshot().rig.deformers.find(x=>x.id==='fabric-warp')"
    assert p.evaluate(get)["keys"][-1]["value"]["offsets"][4]==[4.5,2.5]
    ui.get_by_label('上级变形器').select_option('');ui.get_by_role('button',name='更改变形器父级并保留静止坐标').click()
    assert not p.evaluate(get)['parent'];p.locator('#undo').click();assert p.evaluate(get)['parent']=='shoulder-turn'
    p.locator('#redo').click();assert not p.evaluate(get)['parent'];p.locator('#undo').click()
    p.evaluate("""()=>{for(const [name,sign] of [['twist',1],['curve',-1]])studio.dispatch({op:'track',name,keys:[[0,0],[1,sign],[2,-sign],[3,0]]});}""")
    output=tmp/'nested.svgrig.json';save(p,output)
    p.locator('#file').set_input_files(output);assert p.evaluate(get)['targets']==['sleeve'];p.close()
    return output


def rotated(q,p,a):
    x,y=q[0]-p[0],q[1]-p[1];c,s=math.cos(math.radians(a)),math.sin(math.radians(a))
    return [p[0]+c*x-s*y,p[1]+s*x+c*y]


def sample_grid(d,q,t):
    if not t:return q
    grid=d['grid'];x,y,w,h=grid['bounds'];cols,rows=grid['cols'],grid['rows']
    u=max(0,min(cols,(q[0]-x)*cols/w));v=max(0,min(rows,(q[1]-y)*rows/h))
    offsets=next(k['value']['offsets'] for k in d['keys'] if k['at']==[1 if t>0 else -1])
    result=list(q)
    for j in range(rows+1):
        for i in range(cols+1):
            weight=max(0,1-abs(u-i))*max(0,1-abs(v-j))*abs(t);delta=offsets[j*(cols+1)+i]
            for axis in [0,1]:result[axis]+=delta[axis]*weight
    return result


def sleeve(browser,source,saved,tmp,out):
    baseline=tmp/'base.html';player=tmp/'new.html';editor=tmp/'after.html'
    pack(source,baseline);pack(saved,player);pack(saved,editor,'editor')
    a,b,c=[open_page(browser,k,(600,360)) for k in [baseline,player,editor]]
    m=json.loads(saved.read_bytes());outer,child=m['rig']['deformers'];pivot=[outer['pivot'][0]+25,outer['pivot'][1]+50]
    assert outer['targets']==['character'] and child['parent']==outer['id']
    panels=[];peak=0
    for blend,curve,turn,bend in [(0,0,0,0),(1,-.8,17,32),(-.6,1,-22,12),(.55,.3,-11,-24)]:
        pose={'twist':blend,'curve':curve,'turn':turn,'bend':bend,'smile':0}
        output=b.evaluate("p=>studio.preview(p,{inspectGeometry:true}).modeling.meshes.sleeve.surfaceMap",pose)
        for i,(local,result) in enumerate(zip(output['source'],output['svg'])):
            q=sample_grid(child,local,curve);q=rotated([q[0]+25,q[1]+50],pivot,22*blend)
            upper=rotated(q,[25,50],turn);lower=rotated(rotated(q,[74,50],bend),[25,50],turn)
            weights=m['rig']['skins'][0]['vertexWeights'][i];expected=[upper[k]*weights['upper']+lower[k]*weights['lower'] for k in [0,1]]
            peak=max(peak,math.dist(result,expected))
        panels.append(picture(screenshot(b)))
    assert peak<4e-5,peak
    a.evaluate('studio.seek(0)');before=picture(screenshot(a));assert diff(before,panels[0])['max_rgb']==0
    for t in [0,.2,.5,1,1.5,2,2.6,3]:
        for page in [b,c]:page.evaluate('t=>studio.seek(t)',t)
        assert diff(picture(screenshot(b)),picture(screenshot(c)))['max_rgb']==0
    assert diff(before,picture(screenshot(b)))['max_rgb']==0
    changed=diff(panels[0],panels[1])['pixels_gt2'];assert changed>1000
    sheet(out/'deformer-sleeve.png',list(zip(['原图','父旋转＋子弯曲＋屈臂','负侧旋转','轻微折袖'],panels)),220)
    for q in [a,b,c]:q.close()
    return {'analysedMaterialPoints':4*len(output['svg']),'combinedBoneMeshMaxError':peak,'editorPlayerTimes':8,'restAndReplayMaxRGB':0,'changedPixels':changed}


def mouse(browser,tmp,out):
    source=HERE/'examples'/'mouse-head.svgrig.json';entry=tmp/'mouse.html';pack(source,entry,'editor')
    p=open_page(browser,entry,(460,680));p.evaluate('studio.seek(0)');original=picture(screenshot(p))
    target='hair_front_L8'
    measure=p.evaluate("""id=>{const s=document.querySelector('#board svg'),n=s.getElementById(id),b=n.getBBox();
      const m=s.getScreenCTM().inverse().multiply(n.getScreenCTM());return {bounds:[b.x-2,b.y-2,b.width+4,b.height+4],frame:[m.a,m.b,m.c,m.d,m.e,m.f]};}""",target)
    grid={'bounds':measure['bounds'],'cols':2,'rows':3};axes=[{'parameter':'yaw','keys':[-16,0,16]}]
    x,y,w,h=grid['bounds'];twist={'id':'turn-fringe','kind':'rotation','targets':[],'frame':measure['frame'],'pivot':[x+w,y],
        'axes':axes,'keys':[{'at':[-16],'value':{'angle':-3}},{'at':[16],'value':{'angle':3}}]}
    bend={'id':'bend-fringe','kind':'warp','parent':twist['id'],'targets':[],'grid':grid,'axes':axes,
        'keys':[{'at':[t],'value':{'offsets':[[t*.48*(j/3)**2*(1+.15*i),0] for j in range(4) for i in range(3)]}} for t in [-16,16]]}
    p.evaluate("commands=>studio.dispatch({op:'batch',commands})",[{'op':'deformer.set','value':twist},{'op':'deformer.set','value':bend},
        {'op':'deformer.bind','id':bend['id'],'target':target,'bounds':grid['bounds'],'cols':4,'rows':5}])
    p.evaluate('studio.seek(0)');assert diff(original,picture(screenshot(p)))['max_rgb']==0
    image=[];nonlinear=0
    for yaw,pitch,blink in [(-16,-10,0),(16,10,0),(16,10,1),(-8,4,.5)]:
        desc=p.evaluate("""p=>{const r=studio.preview(p,{inspectGeometry:true}),s=document.querySelector('#board svg');
          return [r.modeling.meshes.hair_front_L8.affine,s.querySelectorAll('clipPath path[d="M0 0Z"]').length,r.modeling.folded];}""",{'yaw':yaw,'pitch':pitch,'blink':blink})
        assert not desc[0] and not desc[2];nonlinear+=1
        if blink==1:assert desc[1]>=2
        image.append(picture(screenshot(p)))
    blink_delta=diff(image[1],image[2])['pixels_gt2'];assert blink_delta>25
    sheet(out/'deformer-mouse.png',list(zip(['左转低头','右转抬头','同姿态闭眼','负侧半闭眼'],image)),176)
    p.close();return {'character':'mouse-head','sourceTarget':target,'nonlinearHairWithNativeBlinkPoses':nonlinear,'closedVsOpenPixelsGT2':blink_delta,'restMaxRGB':0}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path)
    args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(d);original,entry=prepare(tmp);project=create_controls(browser,entry,tmp)
        data={'sleeve':sleeve(browser,original,project,tmp,args.output),'mouse':mouse(browser,tmp,args.output),'browser':browser.version}
        if args.project:args.project.write_bytes(project.read_bytes())
    text=json.dumps(data,indent=2,ensure_ascii=False);(args.output/'deformer-browser.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
