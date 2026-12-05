"""Drag multiple parameter keys, curve tangents, a named event and clip layers in the actual editor."""
import argparse
import json
import shutil
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_motion_events_browser import cli


def project(tmp):
    src=tmp/'mouse.json';shutil.copyfile(HERE/'examples/mouse-head.svgrig.json',src)
    cmd={'op':'batch','commands':[
        {'op':'motion-clip','id':'comp','label':'组合','duration':2,'tracks':{
        'roll':[[0,0,'linear'],[.2,1,[.15,.2,.9,.8]],[.7,-2,[.3,.65,.7,.8]],[1.2,2],[2,0]],
        'pitch':[[0,0],[.35,1],[1.1,2],[2,0]]}},
        {'op':'motion-clip','id':'steady','duration':2,'tracks':{'roll':[[0,-4],[2,-4]]}},
        {'op':'motion-layer','id':'first','clip':'comp','start':.25,'end':2.5},
        {'op':'motion-layer','id':'second','clip':'steady','start':0,'end':3.5}]}
    cli('apply',src,'-',command=cmd);return src


def screen(svg,x,y):
    return svg.evaluate('(s,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [p.x,p.y]}',[x,y])


def move(p,target,point,end=True):
    box=target.bounding_box();p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
    p.mouse.down();p.mouse.move(*point,steps=5)
    if end:p.mouse.up()


def graph(p):
    p.get_by_text('时间轴与关键帧',exact=True).click();p.locator('[data-m="owner"]').select_option('comp');p.locator('[data-m="track"]').select_option('roll')
    g=p.locator('[data-curve="graph"]');g.scroll_into_view_if_needed()
    keys=lambda:p.evaluate("studio.snapshot().animation.clips.find(c=>c.id==='comp').tracks.roll")
    source=keys();old=p.evaluate('studio.snapshot().revision')
    for i,mods in [(1,[]),(2,['Control'])]:g.locator(f'[data-curve-key="{i}"]').click(modifiers=mods)
    assert g.locator('[aria-pressed="true"]').count()==2
    move(p,g.locator('[data-curve-key="2"]'),screen(g,34+276*.9/2,128-115*4/10),False)
    assert keys()==source
    p.mouse.up();after=keys();assert p.evaluate('studio.snapshot().revision')==old+1
    diff=[after[1][0]-source[1][0],after[1][1]-source[1][1]]
    assert abs(diff[0]-.2)<.02 and abs(diff[1]-1)<.12,diff
    for i in [1,2]:
        assert abs(after[i][0]-source[i][0]-diff[0])<1e-10 and abs(after[i][1]-source[i][1]-diff[1])<1e-10 and source[i][2]==after[i][2]
    p.locator('#undo').click();assert keys()==source
    p.locator('#redo').click();assert keys()==after
    g.locator('[data-curve-key="1"]').click();before=keys()[1][2]
    stop=(after[1][0]+.1,after[1][1]+.25*(after[2][1]-after[1][1]))
    move(p,g.locator('[data-curve-handle="0"]'),screen(g,34+276*stop[0]/2,128-115*((stop[1]+5)/10)))
    assert keys()[1][2]!=before
    return {'delta':diff,'tangentBefore':before,'tangentAfter':keys()[1][2]}


def arrangement(p):
    p.get_by_text('时间轴编排',exact=True).click();chart=p.locator('[data-arr="svg"]');owner=p.locator('[data-arr="owner"]')
    chart.scroll_into_view_if_needed();owner.select_option('comp')
    tracks=lambda:p.evaluate("studio.snapshot().animation.clips.find(c=>c.id==='comp').tracks")
    initial=tracks();a=chart.locator('[data-arr-key="roll"]').nth(1);b=chart.locator('[data-arr-key="pitch"]').nth(1)
    a.click();b.click(modifiers=['Control']);assert chart.locator('[aria-pressed="true"]').count()==2
    start_revision=p.evaluate('studio.snapshot().revision');target_time=initial['pitch'][1][0]+.15
    move(p,b,screen(chart,67+(350-67)*target_time/2,23+2*23));changed=tracks()
    assert p.evaluate('studio.snapshot().revision')==start_revision+1
    cross_dt=changed['pitch'][1][0]-initial['pitch'][1][0]
    assert abs(cross_dt-.15)<.015 and abs(changed['roll'][1][0]-initial['roll'][1][0]-cross_dt)<1e-10
    assert changed['roll'][1][1:]==initial['roll'][1][1:]
    owner.select_option('');p.locator('[data-arr="name"]').fill('抬头')
    xy=screen(chart,67+(350-67)*1.3/5,23);p.mouse.dblclick(*xy)
    p.wait_for_function("studio.snapshot().animation.events?.[0]?.name==='抬头'")
    move(p,chart.locator('[data-arr-event="event_1"]'),screen(chart,67+(350-67)*1.85/5,23))
    marker=p.evaluate("studio.snapshot().animation.events[0]");assert abs(marker['time']-1.85)<.035,marker
    before=p.evaluate('studio.seek(1.3).pose.roll');assert before==-4
    one=chart.locator('[data-arr-layer="first"]');two=chart.locator('[data-arr-layer="second"]')
    box=one.bounding_box();other=two.bounding_box();dx=screen(chart,67+283*.45/5,0)[0]-screen(chart,67,0)[0]
    dest=[box['x']+box['width']/2+dx,other['y']+other['height']/2];rev=p.evaluate('studio.snapshot().revision')
    move(p,one,dest)
    layers=p.evaluate('studio.snapshot().animation.layers');assert [l['id'] for l in layers]==['second','first'],layers
    assert p.evaluate('studio.snapshot().revision')==rev+1
    assert abs(layers[1]['start']-.7)<.025 and abs((layers[1]['end']-layers[1]['start'])-2.25)<1e-12
    after=p.evaluate('studio.seek(1.3).pose.roll');assert abs(after-before)>.2
    p.locator('#undo').click();assert p.evaluate('studio.seek(1.3).pose.roll')==before
    p.locator('#redo').click();assert p.evaluate('studio.seek(1.3).pose.roll')==after
    return {'multiTrackShift':cross_dt,'marker':marker,'layers':[l['id'] for l in layers],'shiftedStart':layers[1]['start'],'rollBeforeAfter':[before,after]}


def verify(tmp,out,browser):
    src=project(tmp);html=tmp/'editor.html';pack(src,html,'editor');p=open_page(browser,html,(1270,880),False)
    curve=graph(p);arr=arrangement(p);p.locator('[data-arr="svg"]').screenshot(path=str(out/'arrangement.png'))
    p.locator('[data-curve="graph"]').screenshot(path=str(out/'multi-curve.png'))
    saved=tmp/'result.json'
    with p.expect_download() as dl:p.locator('#save').click()
    dl.value.save_as(saved)
    player=tmp/'reopened.html';pack(saved,player);q=open_page(browser,player,(740,650))
    for t in [0,.5,1.3,1.85,2.6,5,.5]:
        assert q.evaluate('t=>studio.seek(t).pose',t)==p.evaluate('t=>studio.seek(t).pose',t)==cli('sample',saved,t)
    hits=q.evaluate('studio.eventsBetween(0,5)');assert [e['name'] for e in hits]==['抬头']
    assert hits[0]['time']==arr['marker']['time']
    assert p.evaluate('studio.snapshot().source.svg')==json.loads(src.read_text(encoding='utf8'))['source']['svg']
    q.close();p.close();return {'curve':curve,'arrangement':arr,'events':hits,'saveReopenPoseCount':7}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        result=verify(Path(d),out,browser)
    (out/'checks.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8');print(json.dumps(result,ensure_ascii=False))
