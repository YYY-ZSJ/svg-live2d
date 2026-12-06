"""Operate both actual local parsers through the editor selector; check their persisted evidence and history."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from prepare_full_strand_scene import STUDY
from score_hair_continuations import write_json


def check(out):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api,browser_for(api) as browser:
        file=Path(tmp)/'character.json'
        write_json(file,import_project(STUDY/'full-scene/hand-right/scene.svg'))
        server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(file),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
        try:
            origin=server.stdout.readline().strip()
            page=browser.new_page(viewport={'width':1350,'height':920});page.goto(origin)
            page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
            page.get_by_text('结构分析与局部确认',exact=True).click()
            modes={}
            for button,mode,op in [('分析本图可见部件','single-interval','structure.vision'),('用动漫专用模型分析','single-interval-wide','structure.animeVision')]:
                page.get_by_label('遮挡两侧发丝配对').select_option(mode)
                revision=page.evaluate('studio.snapshot().revision')
                with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')==op,timeout=240000) as measured:
                    page.get_by_role('button',name=button,exact=True).click()
                response=measured.value
                if not response.ok:raise AssertionError(f'{op} {response.status}: {response.text()}')
                page.wait_for_function('r=>studio.snapshot().revision>r',arg=revision,timeout=30000)
                record=page.evaluate('studio.snapshot().structure.hairTracks')
                saved=json.loads(file.read_bytes())['structure']['hairTracks']
                assert record==saved and saved['pairingMode']==mode
                modes[mode]={'actualRangePx':saved['maxGapPx'],'visibleContours':len(saved['visible']),'guesses':len(saved['inferred']),
                             'alternatives':len(saved.get('alternatives',[]))}
            page.evaluate("studio.dispatch({op:'undo'})");assert page.evaluate('studio.snapshot().structure.hairTracks.pairingMode')=='single-interval'
            page.evaluate("studio.dispatch({op:'redo'})");page.reload()
            page.wait_for_function("window.studio?.snapshot().structure?.hairTracks?.pairingMode==='single-interval-wide'")
            body={'op':'structure.vision','hairMode':'unmeasured','expectRevision':page.evaluate('studio.snapshot().revision')}
            try:
                urlopen(Request(origin+'/api/command',data=json.dumps(body).encode(),headers={'Content-Type':'application/json'}))
                raise AssertionError('未知的配对模式应报错')
            except HTTPError as e:
                invalid=json.load(e);assert e.code==400 and '发丝配对' in invalid['error'],invalid
            write_json(out,{'localEditor':modes,'diskMatches':True,'undoRedoReopen':True,'unknownMode':invalid['error']})
        finally:
            server.terminate();server.wait(timeout=15)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path)
    check(p.parse_args().out.resolve())
