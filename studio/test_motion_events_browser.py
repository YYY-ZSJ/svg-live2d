"""Editor, player and two live clients exercise the same events on a real mouse character."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack


def cli(*args, command=None):
    result = subprocess.run(['node', str(HERE/'cli.mjs'), *map(str, args)],
                            input=json.dumps(command) if command is not None else None,
                            capture_output=True, text=True, encoding='utf-8', check=True)
    return json.loads(result.stdout)


def setup(tmp):
    project = json.loads((HERE/'examples/mouse-head.svgrig.json').read_text(encoding='utf-8'))
    project['animation'] = {'duration': 1.2, 'loop': False, 'tracks': {'roll': [[0, 0], [.6, 4], [1.2, 0]]}}
    source = tmp/'mouse-events.svgrig.json'
    source.write_text(json.dumps(project), encoding='utf-8')
    cli('apply', source, '-', command={'op':'batch','commands':[
        {'op':'motion-event','id':'begin','time':0}, {'op':'motion-event','id':'finish','time':1.2},
        {'op':'motion-clip','id':'gesture','duration':.4},
        {'op':'motion-event','clip':'gesture','id':'touch','time':.15,'payload':{'part':'ear'}},
        {'op':'motion-layer','id':'backwards','clip':'gesture','offset':.4,'rate':-1,'loop':True},
    ]})
    return source


def capture(page):
    page.evaluate("""() => {window.hits=[];window.addEventListener('studio-motion-event', e=>window.hits.push(e.detail));}""")


def editor_panel(page):
    details = page.locator('details').filter(has=page.locator('[data-event="write"]'))
    details.locator('summary').click()
    return lambda name: details.locator(f'[data-event="{name}"]')


def type_event(field, name, time, payload):
    field('existing').select_option('')
    field('id').fill(name); field('time').fill(str(time)); field('name').fill(name)
    field('payload').fill(json.dumps(payload,ensure_ascii=False)); field('write').click()


def offline(browser,tmp,source,output):
    editor=tmp/'editor.html'; pack(source,editor,'editor')
    ui=open_page(browser,editor,(1300,850),capture=False); capture(ui); f=editor_panel(ui)
    type_event(f,'blink',.45,{'gain':.7,'note':'眼睑闭合'})
    ui.wait_for_function("studio.snapshot().animation.events.some(e=>e.id==='blink'&&e.time===.45)")
    f('time').fill('.5'); f('write').click(); f('seek').click()
    ui.wait_for_function("document.querySelector('#current').textContent==='0.50'")
    f('delete').click(); ui.locator('#undo').click(); ui.locator('#redo').click()
    assert not ui.evaluate("studio.snapshot().animation.events.some(e=>e.id==='blink')")
    ui.locator('#undo').click()
    with ui.expect_download() as download: ui.locator('#save').click()
    reopened=tmp/'reopened.svgrig.json'; download.value.save_as(reopened)
    assert not ui.evaluate('window.hits')
    expected=cli('events',reopened,0,1.2,'--include-start')
    assert [e['id'] for e in expected]==['begin','touch','blink','touch','touch','finish'],expected
    assert ui.evaluate('studio.eventsBetween(0,1.2,{includeStart:true})')==expected
    ui.evaluate('()=>{studio.seek(1.1);studio.seek(.1);studio.seek(0);studio.play();}')
    ui.wait_for_function("window.hits.at(-1)?.id==='finish'")
    assert ui.evaluate('window.hits')==expected
    assert f('hits').locator('li').count()==len(expected)
    f('hits').scroll_into_view_if_needed(); f('hits').locator('..').screenshot(path=str(output/'editor.png'))
    player=tmp/'player.html';pack(reopened,player,'player')
    p=open_page(browser,player,(640,720));capture(p)
    p.evaluate('()=>{studio.seek(.5);studio.play();}');p.wait_for_function("window.hits.at(-1)?.id==='finish'")
    resumed=p.evaluate('window.hits')
    expected_resume=ui.evaluate('studio.eventsBetween(.5,1.2)')
    assert resumed==expected_resume,(resumed,expected_resume)
    assert p.evaluate('studio.seek(.5).pose')==ui.evaluate('studio.seek(.5).pose')
    p.evaluate("""() => {studio.dispatch({op:'motion-settings',loop:true});studio.seek(1.1);window.hits=[];
      const stop=e=>{if(e.detail.cycle===1&&e.detail.id==='touch'){window.removeEventListener('studio-motion-event',stop);studio.pause();}};
      window.addEventListener('studio-motion-event',stop);studio.play();}""")
    p.wait_for_function("window.hits.at(-1)?.id==='touch'")
    wrapping=p.evaluate('window.hits')
    assert [e['id'] for e in wrapping]==['finish','begin','touch']
    assert wrapping==p.evaluate('t=>studio.eventsBetween(1.1,t)',wrapping[-1]['elapsed'])
    p.close();ui.close();return reopened,{'playback':expected,'resumedAtMarker':resumed,'masterLoop':wrapping,'undoRedoReopen':True,'seekSideEffects':0}


def live(browser,source):
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(source),'0'],
                            stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8')
    try:
        url=server.stdout.readline().strip()
        if not url.startswith('http://127.0.0.1:'): raise RuntimeError(server.stderr.readline() or url)
        editor=browser.new_page();player=browser.new_page()
        for p,path in [(editor,''),(player,'/player')]:
            p.goto(url+path);p.wait_for_function('!!window.studio');capture(p)
        f=editor_panel(editor);f('owner').select_option('gesture')
        type_event(f,'fold',.27,{'cloth':'collar'})
        condition="studio.snapshot().animation.clips[0].events.some(e=>e.id==='fold')"
        for p in (editor,player):p.wait_for_function(condition)
        cli('live',url,'-',command={'op':'undo'})
        for p in (editor,player):p.wait_for_function('!'+condition)
        editor.locator('#redo').click()
        for p in (editor,player):p.wait_for_function(condition)
        assert any(e['id']=='fold' for e in json.loads(source.read_text(encoding='utf8'))['animation']['clips'][0]['events'])
        command={'op':'transport','time':.5,'playing':False}
        cli('live',url,'-',command=command)
        for p in (editor,player):
            p.wait_for_function("document.querySelector('#current').textContent==='0.50'")
            assert not p.evaluate('window.hits')
        cli('live',url,'-',command={**command,'playing':True})
        expected=editor.evaluate('studio.eventsBetween(.5,1.2)')
        for p in (editor,player):
            p.wait_for_function("window.hits.at(-1)?.id==='finish'")
            assert p.evaluate('window.hits')==expected
            p.evaluate('window.hits=[]')
        # The late client downloads and mounts its own packed SVG. Give it a genuine live interval to join.
        cli('live',url,'-',command={'op':'batch','commands':[
            {'op':'motion-settings','duration':3},{'op':'motion-event','id':'finish','time':3},
            {'op':'motion-layer','id':'backwards','end':3}]})
        for p in (editor,player):p.wait_for_function("studio.snapshot().animation.duration===3")
        cli('live',url,'-',command={'op':'transport','time':0,'playing':True})
        editor.wait_for_function("window.hits.some(e=>e.id==='touch')")
        joining=browser.new_page()
        joining.add_init_script("window.hits=[];window.addEventListener('studio-motion-event',e=>window.hits.push(e.detail));")
        joining.goto(url+'/player')
        whole=editor.evaluate('studio.eventsBetween(0,3,{includeStart:true})')
        for p in (editor,player,joining):p.wait_for_function("window.hits.at(-1)?.id==='finish'")
        for p in (editor,player):assert p.evaluate('window.hits')==whole,(p.evaluate('window.hits'),whole)
        late=joining.evaluate('window.hits')
        assert late and late[0]['elapsed']>.25 and late==whole[-len(late):],late
        joining.close()
        for p in (editor,player):p.close()
        return {'editorPlayerAgree':True,'clipEventSaved':True,'resumeFromSeconds':.5,'playback':expected,
                'lateJoinTakeDuration':3,'freshStart':whole,'lateJoin':late}
    finally:
        server.terminate();server.wait(timeout=8)


def verify(output):
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);source=setup(tmp);saved,packed=offline(browser,tmp,source,output)
        result={'fixture':'mouse-head','durationSeconds':1.2,'offline':packed,'live':live(browser,saved)}
    (output/'events.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    result=verify(parser.parse_args().output)
    print(json.dumps({'offline':len(result['offline']['playback']),'live':len(result['live']['playback']),'editorPlayerAgree':result['live']['editorPlayerAgree']}))
