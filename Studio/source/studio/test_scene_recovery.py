"""Exercise real IndexedDB transactions, reload, isolation, quota failure and a downloaded film."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
from playwright.sync_api import expect,sync_playwright
from observe import HERE,browser_for
from rig_browser import snapshot
from scene_render import FRAME


def hash_frame(page,frame):
    return hashlib.sha256(base64.b64decode(page.evaluate(FRAME,[frame,True,False,1]))).hexdigest()


def shot(page,name):
    page.fill('#shotName',name)
    page.locator('#shotName').press('Tab')


def stored(page,count):
    page.click('#recovery')
    expect(page.locator('#recoveryInfo')).not_to_contain_text('正在读取')
    expect(page.locator('#savedEdits option')).to_have_count(count,timeout=2000)


def download(page,button):
    with page.expect_download() as task:page.click(button)
    return json.loads(task.value.path().read_bytes())


def load(ctx,file):
    page=ctx.new_page()
    page.set_default_timeout(10000)
    page.goto(file.as_uri())
    page.wait_for_function('!!window.sceneDesk')
    return page


def exercise(ctx,file):
    page=load(ctx,file)
    length=page.evaluate('sceneDesk.info().frames')
    assert length>10
    frame=length//2
    page.evaluate('f=>sceneDesk.seek(f)',frame-3);page.click('#setStart')
    page.evaluate('f=>sceneDesk.seek(f)',frame+4);page.click('#setEnd')
    page.evaluate('f=>sceneDesk.seek(f)',frame)
    region=page.inner_text('#range')
    shot(page,'第一份修改')
    expect(page.locator('#recovery')).to_have_attribute('data-state','saved')
    shot(page,'保留的剪辑')
    page.click('#undo')
    expect(page.locator('#shotName')).to_have_value('第一份修改')
    assert page.inner_text('#range')==region
    page.click('#redo')
    expect(page.locator('#shotName')).to_have_value('保留的剪辑')
    assert page.inner_text('#range')==region
    expected=page.evaluate('sceneDesk.snapshot()')
    image=hash_frame(page,frame)
    shot(page,'')
    expect(page.locator('#notice')).to_have_attribute('data-error','')
    assert page.evaluate('sceneDesk.snapshot()')==expected
    stored(page,1)
    expect(page.locator('#recoveryInfo')).to_contain_text('第 4 次编辑')
    assert download(page,'#downloadEdit')==expected
    page.close()
    page=load(ctx,file)
    assert page.evaluate('sceneDesk.snapshot()')!=expected
    stored(page,1)
    original=page.input_value('#savedEdits')
    snapshot(page,'saved-edits')
    page.click('#restoreEdit')
    expect(page.locator('#recoveryPanel')).not_to_be_visible()
    assert page.evaluate('sceneDesk.snapshot()')==expected
    assert page.evaluate('sceneDesk.observe().frame')==frame
    assert hash_frame(page,frame)==image
    assert page.inner_text('#range')==region
    shot(page,'恢复后另改')
    stored(page,2)
    page.select_option('#savedEdits',original)
    assert download(page,'#downloadEdit')==expected
    page.once('dialog',lambda dialog:dialog.dismiss());page.click('#deleteEdit')
    expect(page.locator('#savedEdits option')).to_have_count(2)
    page.once('dialog',lambda dialog:dialog.accept());page.click('#deleteEdit')
    expect(page.locator('#savedEdits option')).to_have_count(1)
    expect(page.locator('#recovery')).to_have_attribute('data-state','saved')
    page.uncheck('#autoSave');page.keyboard.press('Escape')
    shot(page,'未自动保存')
    stored(page,1)
    remaining=download(page,'#downloadEdit')
    assert remaining!=page.evaluate('sceneDesk.snapshot()')
    assert any(row['name']=='恢复后另改' for row in remaining['shots'])
    page.check('#autoSave');page.keyboard.press('Escape')
    shot(page,'恢复自动保存')
    stored(page,1)
    page.once('dialog',lambda dialog:dialog.accept());page.click('#deleteEdit')
    expect(page.locator('#savedEdits option')).to_have_count(0)
    expect(page.locator('#recovery')).to_have_attribute('data-state','ready')
    page.keyboard.press('Escape')
    shot(page,'清理后继续')
    stored(page,1)
    assert download(page,'#downloadEdit')==page.evaluate('sceneDesk.snapshot()')
    page.close()
    return {'frame':frame,'pngSha256':image,'range':region,'models':len(expected['models']),
            'shots':len(expected['shots']),'sounds':len(expected['sounds']),'separateEntries':2}


def fail_write(page,abort=False):
    page.evaluate("""abort=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='documents'){
          IDBObjectStore.prototype.put=put;
          if(abort)queueMicrotask(()=>this.transaction.abort());
          else throw new DOMException('模拟空间不足','QuotaExceededError');
        }
        return put.call(this,...args);
      };
    }""",abort)


def quota(ctx,file):
    page=load(ctx,file)
    stored(page,0)
    expect(page.locator('#recoveryInfo')).to_contain_text('尚无')
    page.keyboard.press('Escape')
    fail_write(page)
    shot(page,'存储不足仍能剪辑')
    expect(page.locator('#recovery')).to_have_attribute('data-state','error')
    assert download(page,'#save')==page.evaluate('sceneDesk.snapshot()')
    stored(page,0)
    expect(page.locator('#recoveryInfo')).to_contain_text('尚无')
    page.keyboard.press('Escape')
    shot(page,'重试成功')
    expect(page.locator('#recovery')).to_have_attribute('data-state','saved')
    stored(page,1)
    before=page.evaluate('sceneDesk.snapshot()')
    assert download(page,'#downloadEdit')==before
    page.keyboard.press('Escape')
    fail_write(page,abort=True)
    shot(page,'事务中断')
    expect(page.locator('#recovery')).to_have_attribute('data-state','error')
    stored(page,1)
    assert download(page,'#downloadEdit')==before
    assert page.evaluate('sceneDesk.snapshot()')!=before
    page.keyboard.press('Escape')
    shot(page,'再次恢复正常')
    stored(page,1)
    assert download(page,'#downloadEdit')==page.evaluate('sceneDesk.snapshot()')
    page.close()


def verify(film,out):
    out.mkdir(parents=True,exist_ok=True)
    file=out/'cut.html'
    subprocess.run(['node',HERE/'cli.mjs','scene',film,file],cwd=HERE,check=True,stdout=subprocess.DEVNULL)
    other=out/'independent.html';other.write_bytes(file.read_bytes())
    with sync_playwright() as api,browser_for(api) as browser:
        ctx=browser.new_context(offline=True,viewport={'width':1090,'height':808})
        errors=[]
        ctx.on('weberror',lambda e:errors.append(str(e.error)[:160]))
        result=exercise(ctx,file);quota(ctx,other)
        ctx.close();assert not errors,errors
    result.update(rollbackOnSimulatedWriteFailure=True,priorKeptOnAbort=True,retry=True,independentFiles=True,deleteAndResume=True)
    print(result)
    (out/'proof.json').write_text(json.dumps(result,ensure_ascii=False)+'\n','utf8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('film',type=Path);parser.add_argument('output',type=Path)
    args=parser.parse_args()
    verify(args.film.resolve(),args.output.resolve())
