"""Verify keyboard actions, protected editing fields, and the same selection and playback in two live editors."""
import contextlib
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for

@contextlib.contextmanager
def live(project):
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
    try:
        url=server.stdout.readline().strip()
        if not url.startswith('http://127.0.0.1:'):raise RuntimeError(server.stderr.readline() or url)
        yield url
    finally:server.terminate();server.wait(timeout=8);server.stdout.close();server.stderr.close()

class WorkspaceKeys(unittest.TestCase):
    def test_shared_state_shortcuts_draft_escape_and_editable_focus(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            src=Path(tmp)/'draw.json';cli=['node',str(HERE/'cli.mjs')]
            subprocess.run(cli+['new',str(src),'快捷键练习','140','90'],stdout=subprocess.DEVNULL,check=True)
            commands=[{'op':'create','tag':'g','id':'figure'},{'op':'create','tag':'g','id':'arm','parent':'figure'}]
            # Populate the nested layer's second page so F must navigate the tree and page.
            commands.extend({'op':'create','tag':'g','id':'detail'+str(i),'parent':'arm'} for i in range(81))
            commands.extend([{'op':'create','tag':'path','id':'line','parent':'arm','attrs':{'d':'M8 12 Q35 2 71 30 L88 55 Z','fill':'#316c91'}},
                {'op':'create','tag':'circle','id':'pin','attrs':{'cx':'92','cy':'48','r':'6'}}])
            subprocess.run(cli+['apply',str(src),'-'],input=json.dumps({'op':'batch','commands':commands}),text=True,check=True,stdout=subprocess.DEVNULL)
            with live(src) as url:
                a,b=[browser.new_page(viewport={'width':1000,'height':700}) for _ in range(2)]
                for page in (a,b):page.goto(url);page.wait_for_function("window.studio && document.querySelector('#msg').textContent");page.set_default_timeout(5500)
                def send(c):
                    res=a.request.post(url+'/api/command',data={'expectRevision':a.evaluate('studio.snapshot().revision'),**c});self.assertTrue(res.ok,res.text())
                def both(js,arg=None):
                    for p in (a,b):p.wait_for_function(js,arg=arg,timeout=5500)
                def state(label):
                    both("v=>document.getElementById('viewLabel').textContent.includes(v)",label)
                def press(key):
                    a.locator('#board').focus();a.keyboard.press(key)
                send({'op':'selection.set','ids':['pin','line'],'point':0});state('2 项 · line · 点 0')
                a.locator('#search').fill('detail0');press('f')
                row=a.locator('#layerList [data-source-id="line"]')
                self.assertEqual(row.get_attribute('aria-pressed'),'true')
                self.assertEqual(a.locator('#search').input_value(),'')
                self.assertEqual(a.get_by_label('所选路径段',exact=True).input_value(),'0')
                source=a.locator('[data-current-source-point]');self.assertEqual(source.get_attribute('cx'),'8')
                before=a.evaluate('studio.snapshot().revision')
                press('ArrowRight');state('2 项 · line · 点 1')
                a.wait_for_function("document.querySelector('[data-current-source-point]').getAttribute('cx')==='35'")
                self.assertIn('二次控制柄',a.get_by_label('源控制点坐标').inner_text())
                press(']');state('点 2');press('[');state('点 1')
                self.assertEqual(a.evaluate('studio.snapshot().revision'),before)
                send({'op':'style','id':'line','name':'fill','value':'#a53b50'})
                both("v=>studio.snapshot().revision===v",before+1)
                press('Control+z');both("v=>studio.snapshot().revision===v",before+2)
                self.assertEqual(a.evaluate("studio.inspect('line').attrs.fill"),'#316c91')
                press('Control+Shift+z');both("v=>studio.snapshot().revision===v",before+3)
                self.assertEqual(b.evaluate("studio.inspect('line').attrs.fill"),'#a53b50')
                # Native text undo takes precedence, including contenteditables in an open shadow root.
                a.locator('#search').fill('ab');a.locator('#search').press('End');a.keyboard.type('c');a.keyboard.press('Control+z')
                self.assertEqual(a.locator('#search').input_value(),'ab')
                a.evaluate("""()=>{const host=document.createElement('div');document.body.append(host);
                   const t=document.createElement('div');t.contentEditable='true';t.setAttribute('aria-label','备注测试');
                   host.attachShadow({mode:'open'}).append(t);t.focus();}""")
                a.keyboard.type('text');a.keyboard.press('Control+z');a.keyboard.press('Escape')
                self.assertEqual(a.get_by_label('备注测试').inner_text(),'');state('点 1')
                self.assertEqual(a.evaluate('studio.snapshot().revision'),before+3)
                press('Space');state('动画播放');press('Space');state('动画暂停')
                both("studio.snapshot().workspace.playing===false");times=[p.evaluate('studio.snapshot().workspace.time') for p in (a,b)]
                self.assertAlmostEqual(*times,places=5)
                a.evaluate("studio.previewCommand({op:'style',id:'line',name:'fill',value:'#eebb11'})")
                self.assertIn('草案预览',a.locator('#viewLabel').inner_text());self.assertNotIn('草案',b.locator('#viewLabel').inner_text())
                press('Escape');state('动画暂停');state('点 1')
                press('Escape');state('未选择');both('studio.getSelection().length===0')
                self.assertEqual(a.evaluate('studio.snapshot().revision'),before+3)
                fresh=browser.new_page(viewport={'width':820,'height':650});fresh.goto(url+'?time=.012345')
                fresh.wait_for_function("document.getElementById('viewLabel').textContent.includes('未选择')")
                fresh.wait_for_function('t=>studio.snapshot().workspace.time===t',arg=times[0])
                self.assertTrue(fresh.locator('#viewLabel').is_visible());self.assertEqual(fresh.evaluate('studio.getSelection()'),[])
                print(json.dumps({'clients':3,'nestedLayerPage':2,'observedSourcePoint':[35,2],'historyEdits':3,
                    'selectionAddedUndoEntries':0,'nativeTextUndo':True,'transportDifference':abs(times[0]-times[1])}))

if __name__=='__main__':unittest.main()
