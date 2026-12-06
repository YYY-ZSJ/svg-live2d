"""Exercise authored clip instances against native screen geometry in two complete characters."""
import argparse
import hashlib
import json
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_creation_chain import capture, write
from test_export_media import difference, pixels
from test_workspace_keys import live


CASE=HERE/'examples/posed-edit-evidence/clip-instances'
PROTOCOL=json.loads((CASE/'protocol.json').read_bytes())
CONTROL='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 130"><defs><path id="source" d="M0 0L.8 .12L.6 .7L0 .6Z" transform="scale(.85 1)"/><clipPath id="shared" clipPathUnits="objectBoundingBox" transform="translate(8 5)"><use id="member" href="#source" x=".04" y=".06" transform="translate(.02 .03)"/></clipPath></defs><g transform="translate(8 9) rotate(7)"><rect id="first" x="4" y="4" width="65" height="50" fill="#92a6bc" clip-path="url(#shared)"/><path id="second" d="M90 14h120v72H90Z" fill="#fc9530" clip-path="url(#shared)"/></g></svg>'


def marker(page):
    return page.evaluate('''()=>{const h=document.querySelector('#handle'),p=new DOMPoint(h.cx.baseVal.value,h.cy.baseVal.value).matrixTransform(h.getScreenCTM());return [p.x,p.y]}''')


def selected(page):
    return page.evaluate('''async()=>{const w=studio.snapshot().workspace,{pointsOf}=await import('studio/path-data.mjs');
      const n=pointsOf(studio.inspect(w.selected).attrs.d)[w.point];return {id:w.selected,instance:w.clipInstance,point:w.point,node:n};}''')


def click_source(page,case):
    # Locate visible paint using the browser's actual hit test and independent source geometry.
    return page.evaluate('''c=>{const svg=document.querySelector('#drawing svg'),paint=svg.getElementById(c.paint);
      if(c.source==='tassel-backing'){
        const p=svg.getElementById(c.source),m=p.getScreenCTM();
        for(const [x,y] of [[245.5,154.5],[241.4,162],[239,147],[238.3,163.8]])
          for(let dx=-3;dx<=3;dx+=.25)for(let dy=-3;dy<=3;dy+=.25){const q=new DOMPoint(x+dx,y+dy).matrixTransform(m);
            if(document.elementFromPoint(q.x,q.y)===paint)return [q.x,q.y];}
      }else{
        const b=paint.getBBox(),m=paint.getScreenCTM();
        for(let y=.05;y<1;y+=.06)for(let x=.05;x<1;x+=.06){const q=new DOMPoint(b.x+x*b.width,b.y+y*b.height).matrixTransform(m);
          if(paint.contains(document.elementFromPoint(q.x,q.y)))return [q.x,q.y];}
      }
      throw Error('登记区域找不到实际可点击的原生填色');}''',case)


def world_matrix(page,case):
    return page.evaluate('''c=>{const s=document.querySelector('#drawing svg'),node=s.getElementById(c.source),owner=s.getElementById(c.paint);
      let m=DOMMatrix.fromMatrix(c.source==='tassel-backing'?node.getScreenCTM():owner.getScreenCTM());
      if(c.source==='source'){
        const b=owner.getBBox();m=m.translate(8,5).translate(b.x,b.y).scale(b.width,b.height).translate(.02,.03).translate(.04,.06).scale(.85,1);
      }
      return [m.a,m.b,m.c,m.d,m.e,m.f];}''',case)


def projected(m,p):
    a,b,c,d,e,f=m;x,y=p;return (a*x+c*y+e,b*x+d*y+f)


def native_clip_edges(page,case):
    m=world_matrix(page,case);vertices=[projected(m,p) for p in [(0,0),(.8,.12),(.6,.7),(0,.6)]]
    center=projected(m,(.35,.35));rows=[];image=pixels(page.screenshot())
    color={'first':(146,166,188),'second':(252,149,48)}[case['paint']]
    for a,b in zip(vertices,vertices[1:]+vertices[:1],strict=True):
        middle=[(p+q)/2 for p,q in zip(a,b)];u=[v-w for v,w in zip(center,middle)];n=math.hypot(*u)
        samples=[[v+sign*3*d/n for v,d in zip(middle,u)] for sign in (1,-1)]
        hits=page.evaluate('ps=>ps.map(([x,y])=>document.elementFromPoint(x,y)?.id)',samples)
        assert hits[0]==case['paint'] and hits[1]!=case['paint'],(case,hits,samples)
        rgb=[image[int(y),int(x),:3].tolist() for x,y in samples]
        assert max(abs(p-q) for p,q in zip(rgb[0],color))<=2 and max(abs(p-q) for p,q in zip(rgb[1],color))>8,(case,rgb)
        rows.append({'hits':hits,'pixels':rgb})
    return rows


def drag(page,case,delta):
    pre=selected(page);m=world_matrix(page,case);p=pre['node'];start=marker(page)
    expected=projected(m,(p['x'],p['y']));error=math.dist(start,expected);assert error<.05,(pre,error)
    revision=page.evaluate('studio.snapshot().revision');page.mouse.move(*start);page.mouse.down()
    page.mouse.move(start[0]+delta[0],start[1]+delta[1],steps=5);page.mouse.up()
    page.wait_for_function('v=>studio.snapshot().revision===v+1',arg=revision,timeout=5000)
    node=selected(page)['node'];actual=projected(m,(node['x'],node['y']));err=math.dist(actual,(start[0]+delta[0],start[1]+delta[1]))
    assert err<.06,(case,actual,err)
    return {'selection':pre,'screenErrorPx':error,'writtenErrorPx':err,'before':[p['x'],p['y']],'after':[node['x'],node['y']]}


def verify_case(browser,work,out,case,project,delta):
    name=case['source'];html=work/(name+'.html');pack(project,html,'editor');page=open_page(browser,html,(1520,950),False)
    duration=page.evaluate('studio.snapshot().animation.duration');times=sorted({0,min(.375,duration),min(1.5,duration),duration});t=case.get('time',0)
    v=case['inputView'];view={'id':'original','view':v,'width':round(v[2]),'height':round(v[3])}
    page.evaluate('s=>studio.seek(s)',t);page.locator('#editMode').click();interval=page.evaluate('studio.snapshot().history.cursor');pt=click_source(page,case)
    page.mouse.click(*pt);normal=page.evaluate('studio.getSelection()');assert normal!=[name],(case,normal)
    page.locator('#pickClipContour').click();page.mouse.click(*pt);check=selected(page)
    assert (check['id'],check['instance'])==(name,{'owner':case['paint'],'member':case['member']}),(case,check)
    edges={}
    if name=='source':
        edges={owner:native_clip_edges(page,{**case,'paint':owner}) for owner in ('first','second')}
        page.evaluate("studio.dispatch({op:'selection.set',ids:['source'],point:0,clipInstance:{owner:'first',member:'member'}})")
        first=marker(page);expected=world_matrix(page,{**case,'paint':'first'})
        assert math.dist(first,projected(expected,(0,0)))<.05
        mismatch=page.evaluate('''()=>{try{studio.setSelection(['source'],0,{clipInstance:{owner:'source',member:'member'}});return false}
          catch(e){return e.message.includes('重新定位')}}''');assert mismatch
        page.evaluate('s=>studio.setSelection([s.id],s.point,{clipInstance:s.instance})',check)
        assert math.dist(first,marker(page))>20
    assert page.evaluate('studio.snapshot().history.cursor')==interval
    prior=page.evaluate('studio.source()');_,before=capture(page,work/(name+'-before.zip'),view,times)
    action=drag(page,case,delta);after_xml=page.evaluate('studio.source()');assert after_xml!=prior
    _,after=capture(page,work/(name+'-after.zip'),view,times)
    changes=[difference(a,b) for a,b in zip(before,after,strict=True)];assert max(d['over2'] for d in changes)>0,(case,changes)
    page.locator('#undo').click();assert page.evaluate('studio.source()')==prior;page.locator('#redo').click();assert page.evaluate('studio.source()')==after_xml
    saved=work/(name+'.json')
    with page.expect_download() as download:page.locator('#save').click()
    download.value.save_as(saved);page.close()
    states={}
    for role in ('editor','player'):
        reopened=work/(name+'-'+role+'.html');pack(saved,reopened,role);tab=open_page(browser,reopened,(1520,950),False)
        state=selected(tab);assert state['instance']==check['instance'] and state['id']==name
        _,images=capture(tab,work/(name+'-'+role+'.zip'),view,times);peak=max(difference(a,b)['max'] for a,b in zip(after,images,strict=True));assert peak==0
        states[role]=peak;tab.close()
    if out:
        from PIL import Image
        Image.fromarray(after[times.index(t)].astype('uint8')).save(out/(name+'-edited.png'))
    record={'paint':case['paint'],'plainClick':normal,'clipPick':check,'drag':action,'times':times,'sameCameraChanges':changes,'reopenedMax':states}
    if edges:record['nativeEdges']=edges
    return record


def shared_selection(browser,project):
    with live(project) as url:
        pages=[browser.new_page(viewport={'width':1250,'height':900}) for _ in range(2)]
        for page in pages:
            page.goto(url);page.wait_for_function('Boolean(window.studio)');page.locator('#editMode').click()
        a,b=pages;rev=a.evaluate('studio.snapshot().revision');orig=a.evaluate('studio.snapshot().history.cursor')
        for owner in ('first','second'):
            a.evaluate('owner=>studio.dispatch({op:"selection.set",ids:["source"],point:0,clipInstance:{owner,member:"member"}})',owner)
            for page in pages:page.wait_for_function('owner=>studio.snapshot().workspace.clipInstance?.owner===owner',arg=owner)
            assert math.dist(marker(a),marker(b))<.05
            assert a.request.get(url+'/api/selection').json()['clipInstance']['owner']==owner
        b.evaluate("studio.select('second')");a.wait_for_function("studio.getSelection()[0]==='second'&&!studio.snapshot().workspace.clipInstance")
        assert a.evaluate('studio.snapshot().revision')==rev and a.evaluate('studio.snapshot().history.cursor')==orig
        for page in pages:page.close()


def run(out):
    if out:out.mkdir(exist_ok=True,parents=True)
    rows=[]
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as api,browser_for(api) as browser:
        work=Path(directory)
        for case,delta in zip(PROTOCOL['sources'],[(6,-3),(202,-48)],strict=True):
            original=HERE.parent/case['path'];assert hashlib.sha256(original.read_bytes()).hexdigest()==case['sha256']
            project=original
            if original.suffix=='.svg':project=work/'independent.json';write(project,import_project(original))
            rows.append(verify_case(browser,work,out,case,project,delta))
        raw=work/'bbox.svg';raw.write_text(CONTROL,encoding='utf8');project=work/'bbox.json';write(project,import_project(raw))
        case={'source':'source','paint':'second','member':'member','inputView':[0,0,240,130]}
        rows.append(verify_case(browser,work,out,case,project,(14,8)))
        shared_selection(browser,project)
    if out:write(out/'results.json',rows)
    return rows


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--evidence',type=Path);args=parser.parse_args()
    print([(r['paint'],r['drag']['writtenErrorPx']) for r in run(args.evidence)])
