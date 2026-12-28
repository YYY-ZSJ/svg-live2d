"""Exercise shared selection, disk backup and offline recovery through the actual browser and CLI."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import CHROME_FLAGS, HERE, browser_for, pack

SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path id="A" d="M2 2h20v20H2z" fill="#d43"/><path id="B" d="M30 30h20v20H30z" fill="#35d"/></svg>'


def cli(*args, command=None, ok=True):
    proc = subprocess.run(['node', str(HERE/'cli.mjs'), *map(str,args)], input=json.dumps(command) if command else None,
                          capture_output=True, text=True, encoding='utf8')
    if (proc.returncode == 0) != ok:
        raise AssertionError(proc.stderr or proc.stdout)
    return json.loads(proc.stdout) if ok else proc.stderr


def offline(api, working, folder):
    html=folder/'editor.html'
    pack(working,html,'editor')
    options={'executable_path':os.environ['CHROME']} if os.getenv('CHROME') else {'channel':'chrome'}
    profile=folder/'browser-profile'
    def reopen():
        ctx=api.chromium.launch_persistent_context(profile,headless=True,args=CHROME_FLAGS,**options)
        page=ctx.new_page();page.goto(html.as_uri());page.wait_for_function('!!window.studio')
        return ctx,page
    ctx,page=reopen()
    try:
        page.evaluate("studio.setSelection(['B','A'])")
        page.evaluate("studio.dispatch({op:'style',id:'A',name:'fill',value:'#00aa55'})")
        page.evaluate("studio.recovery.flush()")
        first=page.evaluate("studio.recovery.list()")[0]
        before=page.locator('#drawing').screenshot()
        page.evaluate("""() => {const other=studio.snapshot();other.title='第二份工程';studio.load(other);
                                studio.dispatch({op:'project.set',title:'第二份 · 已修改'});}""")
        page.evaluate("studio.recovery.flush()")
        assert len(page.evaluate('studio.recovery.list()'))==2
    finally:
        ctx.close()
    ctx,page=reopen()
    try:
        assert page.evaluate('studio.snapshot().revision')==0
        page.get_by_text('自动保存与恢复',exact=True).click()
        select=page.locator('details').filter(has=page.get_by_text('打开恢复副本',exact=True)).locator('select')
        select.select_option(first['id'])
        page.get_by_role('button',name='打开恢复副本',exact=True).click()
        page.wait_for_function("studio.inspect('A').attrs.fill==='#00aa55'")
        assert page.evaluate('studio.getSelection()')==['B','A']
        assert page.locator('#drawing').screenshot()==before
        page.evaluate("studio.dispatch({op:'undo'})")
        assert page.evaluate("studio.inspect('A').attrs.fill")=='#d43'
        page.evaluate("studio.dispatch({op:'redo'})")
        assert page.locator('#drawing').screenshot()==before
        assert page.evaluate("studio.capabilities('group').fields")==['members','id','splitRuns?']
        page.evaluate('studio.recovery.flush()')
        page.get_by_role('button',name='刷新列表',exact=True).click()
        page.wait_for_function('n=>document.querySelector("[data-delete-edit]").parentElement.querySelectorAll("option").length===n',arg=3)
        select.select_option(first['id'])
        remove=page.get_by_role('button',name='删除恢复记录',exact=True)
        page.once('dialog',lambda d:d.dismiss());remove.click()
        assert len(page.evaluate('studio.recovery.list()'))==3
        page.once('dialog',lambda d:d.accept());remove.click()
        rows=page.evaluate('studio.recovery.list()')
        assert len(rows)==2 and all(row['id']!=first['id'] for row in rows)
        assert page.locator('#drawing').screenshot()==before
    finally:
        ctx.close()
    return {'separateDrafts':2,'browserRestart':True,'sourcePixelsRestored':True,'undoRedo':True,'deleteOneAfterConfirmation':True}


def live(api, working, folder):
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(working),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
    try:
        url=server.stdout.readline().strip()
        if not url.startswith('http://127.0.0.1:'):raise AssertionError(server.stderr.readline())
        with browser_for(api) as browser:
            ui=browser.new_page();player=browser.new_page()
            for page,suffix in [(ui,''),(player,'/player')]:
                page.goto(url+suffix);page.wait_for_function('!!window.studio')
            ui.locator('#search').fill('B')
            ui.locator('#layerList button[title="B"]').click()
            player.wait_for_function("studio.getSelection().join(',')==='B'")
            assert cli('selection',working)['ids']==['B']
            box=cli('box-selection',working,'[0,0,64,64]')
            assert box==['A','B']
            shared=cli('live',url,'-',command={'op':'selection.set','ids':box})
            assert shared['revision']==0 and shared['selection']['ids']==box
            for page in [ui,player]:page.wait_for_function("studio.getSelection().join(',')==='A,B'")
            headers={'Content-Type':'application/json'}
            try:
                urlopen(Request(url+'/api/command',data=b'{"op":"selection.set","ids":[],"expectRevision":0,"expectSelectionSequence":0}',headers=headers))
                raise AssertionError('stale selection committed')
            except HTTPError as err:
                assert err.code==409
            assert cli('info',working)['historyCursor']==0
            fresh=browser.new_page();fresh.goto(url)
            fresh.wait_for_function("window.studio?.getSelection().join(',')==='A,B'")
            assert json.load(urlopen(url+'/api/selection'))['ids']==box
            assert json.load(urlopen(url+'/api/capabilities?op=selection.set'))['scope']=='workspace'
            raw=working.read_bytes()
            cli('live',url,'-',command={'op':'style','id':'A','name':'fill','value':'#29d'})
            ui.wait_for_function("studio.inspect('A').attrs.fill==='#29d'")
            assert ui.evaluate('(async()=> (await studio.recovery.previous()).revision)()')==0
            assert json.load(urlopen(url+'/api/recovery'))['workspace']['selection']==box
            assert Path(str(working)+'.bak').read_bytes()==raw
            cli('live',url,'-',command={'op':'selection.set','ids':[]})
            cli('apply',working,'-',command={'op':'style','id':'missing','name':'fill','value':'red'},ok=False)
            assert Path(str(working)+'.bak').read_bytes()==raw
    finally:
        server.terminate();server.wait(timeout=10)
    working.write_bytes(b'{')
    recover=folder/'recover.json'
    cli('recover',working,recover)
    assert recover.read_bytes()==raw and working.read_bytes()==b'{'
    cli('recover',working,recover,ok=False)
    assert cli('info',recover)['selection']['ids']==['A','B']
    return {'httpSelectionConflict':409,'uiCliPlayerSelection':box,'diskRecoverySha256':hashlib.sha256(raw).hexdigest(),
            'corruptOriginalPreserved':True,'backupPreservedAcrossFailedEdit':True}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path);args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api:
        folder=Path(tmp);source=folder/'fixture.svg';source.write_text(SVG,encoding='utf8')
        path=folder/'character.json';path.write_text(json.dumps(import_project(source)),encoding='utf8')
        report={'offline':offline(api,path,folder),'live':live(api,path,folder)}
    if args.output:args.output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    print(json.dumps(report,ensure_ascii=False))


if __name__=='__main__':main()
