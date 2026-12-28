"""Compare offline downloads against independent CLI builds after editing the open project."""
import argparse
import json
import subprocess
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
from observe import HERE,pack
from rig_browser import snapshot


def cli(*args):
    subprocess.run(['node',HERE/'cli.mjs',*args],cwd=HERE,check=True,stdout=subprocess.DEVNULL)


def exports(page,work):
    raw=work/'start.json';editor=work/'editor.html'
    script="""import fs from 'node:fs';import {scout} from './example-scout.mjs';
    const m=scout();m.title+=' </script> $& __MODEL__ __FILM__';
    fs.writeFileSync(process.argv[1],JSON.stringify(m));"""
    subprocess.run(['node','--input-type=module','-e',script,raw],cwd=HERE,check=True)
    pack(raw,editor,'editor')
    page.goto(editor.as_uri());page.wait_for_function('!!window.studio')
    page.evaluate("""async()=>{
      studio.pause();
      await studio.dispatch({op:'create',id:'local-marker',tag:'circle',attrs:{cx:'42',cy:'44',r:'6',fill:'#008c98'}});
    }""")
    saved=page.evaluate('studio.snapshot()')
    project=work/'current.json';project.write_text(json.dumps(saved,ensure_ascii=False),'utf8')
    page.locator('#openExport').click()
    assert page.locator('[data-ex="format"]').input_value()=='png'
    snapshot(page,'publish')
    for width in (375,320):
        page.set_viewport_size({'width':width,'height':710})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert page.locator('#mediaExport').evaluate("e=>e.scrollWidth<=e.clientWidth")
    snapshot(page,'publish-compact')
    for key in ('release','scene','stream','sdk'):
        with page.expect_download() as task:page.click('[data-ex="'+key+'"]')
        file=work/(key+('.zip' if key=='sdk' else '.html'))
        task.value.save_as(file)
        if key=='sdk':continue
        target=work/(key+'.cli.html')
        if key=='release':pack(project,target,'release')
        else:cli(key,project,target)
        assert file.read_bytes()==target.read_bytes(),key
    assert saved==page.evaluate('studio.snapshot()')
    cli('sdk',project,work/'cli','--phaser')
    expected={f.name for f in (work/'cli').iterdir()}
    with ZipFile(work/'sdk.zip') as z:
        assert z.testzip() is None
        assert len(z.infolist())==len(expected) and set(z.namelist())==expected
        for name in expected:assert z.read(name)==(work/'cli'/name).read_bytes(),name
        data=json.loads(z.read('model.json'))
        assert 'history' not in data and 'workspace' not in data and data['source']==saved['source']
        z.extractall(work/'sdk')
    print(len(expected),'SDK files and 3 stand-alone pages match CLI')
    return data


def reopen(page,work,data):
    page.set_viewport_size({'width':1320,'height':900})
    payload=(work/'sdk/model.json').read_text('utf8')
    page.goto((work/'release.html').as_uri())
    page.wait_for_function('!!window.svgLive2D')
    assert page.evaluate('JSON.stringify(svgLive2D.model)')==payload
    page.goto((work/'scene.html').as_uri())
    page.wait_for_function('!!window.sceneDesk')
    assert page.evaluate('JSON.stringify(sceneDesk.snapshot().models[0].model)')==payload
    assert page.evaluate('()=>{sceneDesk.seek(3);return sceneDesk.observe().actors.length}')==1
    page.goto((work/'stream.html').as_uri())
    page.wait_for_function('window.streamStudio?.stats().animationFrames>2')
    assert json.loads(page.locator('#model').text_content())==data
    assert page.evaluate('streamStudio.stats().camera')=='off'
    assert page.evaluate("JSON.parse(document.getElementById('vision').textContent)===null")
    page.goto((work/'sdk/index.html').as_uri())
    page.wait_for_function('window.svgLive2D?.actors.length===1')
    assert page.evaluate('JSON.stringify(svgLive2D.model)')==payload
    page.select_option('#count','10')
    page.wait_for_function('svgLive2D.actors.length===10')
    page.select_option('#renderer','batch')
    page.wait_for_function('svgLive2D.batch&&svgLive2D.actors.length===10')
    page.click('#trigger')
    snapshot(page,'published-sdk')
    page.select_option('#renderer','parallel')
    page.wait_for_function('svgLive2D.batch?.workers>0&&svgLive2D.actors[9]?.elapsed>.05')
    page.click('#trigger')
    page.select_option('#sampling','linear')
    page.wait_for_function("svgLive2D.batch?.workers>0&&svgLive2D.batch.stats.sampling==='linear'")
    snapshot(page,'published-workers')
    page.select_option('#count','30')
    page.select_option('#count','1')
    page.wait_for_function('svgLive2D.batch?.workers===1&&svgLive2D.actors.length===1')
    assert page.locator('#stage canvas').count()==1
    page.select_option('#renderer','svg')
    page.wait_for_function('!svgLive2D.batch&&svgLive2D.actors[0]?.svg')
    assert page.locator('#stage canvas').count()==0


def verify(work):
    work.mkdir(parents=True)
    errors=[]
    with sync_playwright() as api,api.chromium.launch(channel='chrome') as browser:
        ctx=browser.new_context(offline=True,viewport={'width':1240,'height':870})
        ctx.on('request',lambda r:errors.append(r.url[:150]) if r.url.startswith(('http:','https:')) else None)
        ctx.on('weberror',lambda e:errors.append(str(e.error)[:220]))
        page=ctx.new_page()
        page.set_default_timeout(12000)
        data=exports(page,work)
        reopen(page,work,data)
        ctx.close()
    assert not errors,errors
    print('Offline release, film, stream (no devices) and 10 WebGL actors reopened, parallel playback and renderer switches passed')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    verify(parser.parse_args().output.resolve())
