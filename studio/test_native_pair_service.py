"""Use the local editor's foreground picker and query its persisted native endpoint evidence."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from score_hair_continuations import write_json


def verify(root):
    scene=root/'independent/arc-2/scene.svg'
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        project=Path(tmp)/'active.json';write_json(project,import_project(scene))
        server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
        try:
            origin=server.stdout.readline().strip();page=browser.new_page(viewport={'width':1200,'height':830});page.goto(origin)
            page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
            page.get_by_text('检查遮挡下的原生笔触',exact=True).click()
            page.locator('[data-ss="front"]').fill('front');page.locator('[data-ss="size"]').fill('576')
            with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.nativePairs',timeout=90000) as response:
                page.get_by_role('button',name='从前件两侧的原稿端点寻找配对').click()
            assert response.value.ok,response.value.text()
            observed=response.value.json()
            page.wait_for_function('!!studio.snapshot().structure?.hairTracks?.nativePairScopes')
            assert len(observed['connections'])==1 and len(json.loads(project.read_bytes())['structure']['connections'])>=1
            page.evaluate("studio.dispatch({op:'undo'})")
            assert not page.evaluate('!!studio.snapshot().structure?.hairTracks?.nativePairScopes')
            page.evaluate("studio.dispatch({op:'redo'})");page.reload()
            page.wait_for_function('!!window.studio?.snapshot()?.structure?.hairTracks?.nativePairScopes')
            stale=page.evaluate("""async value=>{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({op:'structure.nativePairImport',value,expectRevision:studio.snapshot().revision})});return [r.status,(await r.json()).error]}""",observed)
            assert stale[0]==400 and '过期' in stale[1],stale
            write_json(root/'editor-service.json',{'foreground':'front','selection':observed['selection'],'measuredPairs':len(observed['connections']),
                      'undoRedoReopen':True,'staleReplay':stale})
        finally:server.terminate();server.wait(timeout=15)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);verify(parser.parse_args().out.resolve())
