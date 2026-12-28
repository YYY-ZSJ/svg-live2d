"""新画布、文件选择与拖放，不修改原工作稿。"""
import json
import tempfile
import unittest
from pathlib import Path

from observe import HERE,browser_for,sync_playwright,pack
from rig_browser import snapshot
import subprocess


def drop(page,items,selector='#board'):
    page.evaluate("""([items,selector])=>{
        const dataTransfer=new DataTransfer();
        for(const [name,data] of items)dataTransfer.items.add(new File([data],name));
        const e=new DragEvent('drop',{dataTransfer,cancelable:true,bubbles:true});
        if(document.querySelector(selector).dispatchEvent(e))throw Error('拖放未接收');
    }""",[items,selector])


def check_entry(p,entry,out=None):
    p.goto(entry.as_uri()+'#new')
    dialog=p.get_by_role('dialog')
    dialog.get_by_label('工程名称').fill('雨巷测试')
    dialog.get_by_text('竖屏',exact=True).click()
    if out:
        p.screenshot(path=out/'new.png')
    dialog.get_by_text('创建画布',exact=True).click()
    dialog.wait_for(state='hidden')
    assert p.evaluate('studio.snapshot().view')==[0,0,1080,1920]
    assert p.evaluate('studio.snapshot().title')=='雨巷测试'
    art='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><path id="sash" d="M0 0H120V80Z" fill="#28384f"/></svg>'
    drop(p,[('衣料.svg',art)])
    dialog.get_by_text('打开文件',exact=True).click()
    p.wait_for_function("studio.snapshot().title==='衣料'")
    p.evaluate("studio.dispatch({op:'style',id:'sash',name:'fill',value:'#11abaf'})")
    original=p.evaluate('JSON.stringify(studio.snapshot())')
    drop(p,[('新稿.svg',art),('旧稿.svg',art)])
    assert not dialog.get_by_text('打开文件',exact=True).is_enabled()
    assert '一个文件' in dialog.get_by_role('alert').inner_text()
    drop(p,[('损坏.json','{')],'dialog.project-entry')
    dialog.get_by_text('打开文件',exact=True).click()
    dialog.get_by_text('无法解析工程文件',exact=False).wait_for()
    if out:
        p.screenshot(path=out/'bad-file.png')
    invalid=json.loads(original)
    invalid['workspace'].update(time='invalid',mode='animation')
    invalid['title']='错误播放位置'
    drop(p,[('错误游标.json',json.dumps(invalid))],'dialog.project-entry')
    dialog.get_by_text('打开文件',exact=True).click()
    dialog.get_by_text('工程保存的播放位置无效',exact=True).wait_for()
    assert p.evaluate('JSON.stringify(studio.snapshot())')==original
    with p.expect_download() as task:
        dialog.get_by_text('另存当前工程',exact=True).click()
    assert json.loads(task.value.path().read_bytes())==json.loads(original)
    p.keyboard.press('Escape')
    dialog.wait_for(state='hidden')
    assert p.evaluate('JSON.stringify(studio.snapshot())')==original
    drop(p,[('替换.svg',art)])
    dialog.get_by_text('取消',exact=True).click()
    assert p.evaluate('JSON.stringify(studio.snapshot())')==original
    p.evaluate('studio.dispatch({op:"undo"})')
    assert p.evaluate("studio.inspect('sash').attrs.fill")=='#28384f'
    p.goto('about:blank')
    p.goto(entry.as_uri()+'#open')
    dialog.locator('input[type=file]').set_input_files(dict(name='备份.svgrig.json',mimeType='application/json',buffer=original.encode()))
    dialog.get_by_text('打开文件',exact=True).click()
    dialog.wait_for(state='hidden')
    assert p.evaluate("studio.inspect('sash').attrs.fill")=='#11abaf'
    assert p.evaluate('JSON.stringify(studio.snapshot())')==original


class LocalProject(unittest.TestCase):
    def test_local(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            d=Path(tmp)
            source="import {blankProject} from './project-settings.mjs';console.log(JSON.stringify(blankProject('新工程',1280,720)));"
            f=d/'blank.json'
            f.write_bytes(subprocess.check_output(['node','--input-type=module','-e',source],cwd=HERE))
            pack(f,d/'start.html','editor')
            p=browser.new_page(offline=True)
            p.set_default_timeout(4000)
            errors=[]
            p.on('pageerror',lambda error:errors.append(str(error)))
            check_entry(p,d/'start.html')
            self.assertFalse(errors)
            snapshot(p,'reopened-local')


if __name__=='__main__':
    unittest.main()
