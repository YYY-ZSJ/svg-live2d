"""Record a real automated Studio run and verify the download does not claim human labor."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from test_source_browser import catalog_project

def run():
    with TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        folder=Path(tmp);src,project=catalog_project(folder)
        ui=folder/'editor.html';pack(project,ui,'editor');page=open_page(browser,ui,(1024,760),capture=False)
        panel=page.locator('details').filter(has=page.get_by_text('修正工时与验收日志',exact=True))
        panel.locator('summary').click()
        panel.locator('[data-case]').fill('clock-browser');panel.locator('[data-operator]').fill('Playwright')
        panel.locator('[data-type]').select_option('automation');panel.locator('[data-mode]').select_option('assisted')
        panel.locator('[data-begin]').click()
        page.locator('#file').set_input_files(src)
        page.wait_for_function("studio.assessment.read().events.some(e=>e.via==='open')")
        page.evaluate("""studio.dispatch({op:'structure.part',id:'mark',kind:'accessory',targets:['item-002']})""")
        panel.locator('[data-pause]').click();panel.locator('[data-resume]').click()
        page.evaluate('studio.dispatch({op:"undo"})')
        page.evaluate("(()=>{try{studio.dispatch({op:'absent'})}catch{}})()")
        panel.locator('[data-note]').fill('案例图形恢复，日志测试完成');panel.locator('[data-accepted]').click()
        with page.expect_download() as saving:panel.locator('[data-save]').click()
        file=folder/'report.json';saving.value.save_as(file);report=json.loads(file.read_text('utf8'))
        assert report['status']=='accepted' and report['selfReportedHumanMs'] is None
        assert report['elapsedMs']>0 and report['localDecisions']==1
        assert [e['event'] for e in report['events']]==['start','document','document','edit','pause','resume','edit','failed','accepted']
        print('Chrome 已从真实导入记录修改、失败、撤销、暂停与结束；机器操作的人类工时为空。')
if __name__=='__main__':run()
