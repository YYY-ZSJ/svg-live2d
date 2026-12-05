"""Drive actual SVG key/tangent handles and compare the saved graph with player and file CLI."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_motion_events_browser import cli


def project(tmp):
    path=tmp/'mouse.svgrig.json';shutil.copyfile(HERE/'examples/mouse-head.svgrig.json',path)
    cli('apply',path,'-',command={'op':'batch','commands':[
        {'op':'motion-clip','id':'tilt','duration':1.6,'tracks':{'roll':[[0,0,'linear'],[.7,4,[.2,.8,.75,.9]],[1.6,-2]]}},
        {'op':'motion-layer','id':'take','clip':'tilt','start':0,'end':1.6}]})
    return path


def open_graph(page):
    box=page.locator('details').filter(has=page.locator('[data-curve="graph"]'))
    box.locator('summary').click();box.locator('[data-m="owner"]').select_option('tilt');box.locator('[data-m="track"]').select_option('roll')
    graph=box.locator('[data-curve="graph"]');graph.scroll_into_view_if_needed();return graph


def keys(page):
    return page.evaluate("studio.snapshot().animation.clips.find(c=>c.id==='tilt').tracks.roll")


def drag(page,graph,selector,t,v,release=True):
    marker=graph.locator(selector);stop=graph.evaluate("""(g,[t,v])=>{
      const tick=g.querySelector('path').getBBox(),a=new DOMPoint(tick.x+tick.width*t/1.6,tick.y+tick.height*(5-v)/10);
      const screen=a.matrixTransform(g.getScreenCTM());return [screen.x,screen.y];
    }""",[t,v]);bounds=marker.bounding_box()
    page.mouse.move(bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2)
    page.mouse.down();page.mouse.move(*stop,steps=5)
    if release:page.mouse.up()


def offline(browser,tmp,source,output):
    ed=tmp/'ed.html';pack(source,ed,'editor');page=open_page(browser,ed,(1280,850),False);g=open_graph(page)
    snapshot=page.evaluate('studio.snapshot()');rev=snapshot['revision'];old=keys(page);before=page.evaluate('studio.seek(.25).pose.roll')
    drag(page,g,'[data-curve-handle="0"]',.112,3.6,False)
    assert page.evaluate('studio.snapshot().revision')==rev and keys(page)==old
    page.mouse.up();page.wait_for_function('r=>studio.snapshot().revision===r',arg=rev+1)
    new=keys(page);assert abs(new[0][2][0]-.16)<.035 and abs(new[0][2][1]-.9)<.04,new
    after=page.evaluate('studio.seek(.25).pose.roll');assert abs(before-after)>.45,(before,after)
    g.screenshot(path=str(output/'curve.png'))
    drag(page,g,'[data-curve-key="1"]',.95,2.6);page.wait_for_function('r=>studio.snapshot().revision===r',arg=rev+2)
    moved=keys(page);assert abs(moved[1][0]-.95)<.02 and abs(moved[1][1]-2.6)<.1 and moved[1][2]==old[1][2],moved
    drag(page,g,'[data-curve-key="1"]',1.12,-1,False);page.keyboard.press('Escape');page.mouse.up()
    assert keys(page)==moved and page.evaluate('studio.snapshot().revision')==rev+2
    drag(page,g,'[data-curve-key="1"]',.64,-1,False)
    page.evaluate("studio.dispatch({op:'motion-event',id:'remote_edit',time:.16})");page.mouse.up()
    assert keys(page)==moved and page.evaluate('studio.snapshot().revision')==rev+3
    assert '版本' in page.locator('#msg').inner_text()
    for expected in [moved,new,old]:page.locator('#undo').click();assert keys(page)==expected
    for expected in [new,moved]:page.locator('#redo').click();assert keys(page)==expected
    with page.expect_download() as download:page.locator('#save').click()
    saved=tmp/'curve-save.json';download.value.save_as(saved)
    player=tmp/'curve-player.html';pack(saved,player);p=open_page(browser,player,(680,760))
    samples=[]
    for t in [0,.25,moved[1][0],1.2,1.6]:
        value=p.evaluate('t=>studio.seek(t).pose.roll',t);expected=cli('sample',saved,t)['roll']
        assert value==expected==page.evaluate('t=>studio.seek(t).pose.roll',t);samples.append([t,value])
    assert json.loads(saved.read_text(encoding='utf8'))['source']['svg']==snapshot['source']['svg']
    p.close();page.close();return saved,{'start':old,'afterTangent':new,'afterKey':moved,'sampleAtQuarter':[before,after],
       'playerCliSamples':samples,'oneRevisionPerDrag':True,'cancelAndStaleDrag':True,'undoRedoSaved':True}


def live(browser,saved):
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(saved),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
    try:
        url=server.stdout.readline().strip()
        if not url.startswith('http://127.0.0.1:'):raise RuntimeError(server.stderr.readline() or url)
        editor=browser.new_page(viewport={'width':1280,'height':850});player=browser.new_page()
        for p,route in [(editor,''),(player,'/player')]:p.goto(url+route);p.wait_for_function('!!window.studio')
        g=open_graph(editor);start=keys(editor);rev=editor.evaluate('studio.snapshot().revision')
        drag(editor,g,'[data-curve-handle="1"]',.71,.3)
        for p in (editor,player):p.wait_for_function('r=>studio.snapshot().revision===r',arg=rev+1)
        end=keys(editor);assert end!=start and keys(player)==end
        for action,target,version in [('undo',start,rev+2),('redo',end,rev+3)]:
            editor.locator('#'+action).click()
            for p in (editor,player):p.wait_for_function('r=>studio.snapshot().revision===r',arg=version);assert keys(p)==target
        wanted=cli('sample',saved,.5)['roll']
        assert wanted==editor.evaluate('studio.seek(.5).pose.roll')==player.evaluate('studio.seek(.5).pose.roll')
        for p in (editor,player):p.close()
        return {'source':start[0][2],'edited':end[0][2],'sampleAtHalf':wanted,'diskAndBothClientsAgree':True}
    finally:server.terminate();server.wait(timeout=8)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);out=p.parse_args().output;out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);saved,report=offline(browser,tmp,project(tmp),out)
        result={'character':'mouse-head','clip':'tilt','offline':report,'live':live(browser,saved)}
    (out/'curve.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps({'offline':True,'live':True}))
