"""Switch three alternatives through the offline editor. Compare to analytic alpha on a separate SVG."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from observe import browser_for,open_page,pack
from import_svg import import_project
from review_study import write,read
from rig_browser import snapshot
from test_export_media import difference,pixels,screenshot_surface,truth_page
from test_pin_group import ART


def fill_group(panel):
    panel.locator('[name=id]').fill('signal')
    panel.locator('[name=fade]').fill('.4')
    panel.locator('[data-add]').click()
    panel.locator('[data-link]').first.click()
    for i,(param,target) in enumerate([('cloth','panel'),('pin','clasp'),('red','hand'),('indigo','sash')]):
        panel.locator('[data-param]').nth(i).fill(param)
        panel.locator('[data-target]').nth(i).fill(target)
    for i,(time,choice) in enumerate([('0','cloth'),('1','red'),('1.2','indigo'),('3.8','cloth')]):
        panel.locator('[data-mark]').click()
        panel.get_by_label('切换秒数').nth(i).fill(time)
        panel.get_by_label('显示选项').nth(i).select_option(label=choice)


def author(browser,out):
    svg=out/'source.svg';svg.write_text(ART,encoding='utf8')
    source=import_project(svg)
    path=out/'base.json';write(path,source)
    page_file=out/'editor.html';pack(path,page_file,'editor')
    page=open_page(browser,page_file,(1440,980),False)
    page.set_default_timeout(8000)
    page.context.set_offline(True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.get_by_text('参数形状、骨骼与附件',exact=True).click()
    page.get_by_label('建模类别').select_option('partSwitch')
    box=page.locator('[data-model-tool=partSwitch]').filter(has=page.locator('[data-members]'))
    fill_group(box)
    box.locator('[name=time]').fill('1.4')
    box.locator('[data-preview]').click()
    expect(box.locator('output')).to_contain_text('indigo 50%')
    assert page.evaluate('studio.snapshot().revision')==source['revision']
    preview=page.evaluate('studio.observe().pose')
    for channel,value in dict(cloth=.25,pin=.25,red=.25,indigo=.5).items():
        assert abs(preview[channel]-value)<1e-8,preview
    snapshot(page,'preview')
    box.locator('[data-back]').click()
    box.locator('[data-setup]').click()
    expect(box.locator('output')).to_contain_text('已保存')
    expect(box.get_by_label('切换秒数')).to_have_count(4)
    before=page.evaluate('studio.snapshot()')
    box.locator('[data-write]').click()
    expect(box.locator('output')).to_contain_text('已写入 4')
    after=page.evaluate('studio.snapshot()')
    assert after['revision']==before['revision']+1
    assert len(after['rig']['composites'])==4
    assert set(after['animation']['tracks'])=={'cloth','pin','red','indigo'}
    box.locator('[data-mark]').click()
    box.locator('[data-write]').click()
    expect(box.locator('output')).to_contain_text('已有关键帧')
    assert page.evaluate('studio.snapshot().revision')==after['revision']
    page.click('#undo')
    assert page.evaluate('studio.snapshot().animation')==before['animation']
    page.click('#redo')
    assert page.evaluate('studio.snapshot().animation')==after['animation']
    with page.expect_download() as task:page.locator('#save').click()
    saved=out/'switch.svgrig.json';task.value.save_as(saved)
    page.close();assert not errors,errors
    assert read(saved)['source']==source['source']
    return saved

def reference(t):
    if t<1:return [1,0,0]
    if t<1.2:
        u=(t-1)/.4
        return [1-u,u,0]
    if t<1.6:
        u=(t-1.2)/.4
        return [(1-u)/2,(1-u)/2,u]
    if t<3.8:return [0,0,1]
    u=(t-3.8)/.4
    return [u,0,1-u]


def compare(browser,out,saved):
    html=out/'play.html';pack(saved,html)
    page=truth_page(browser,html,(512,384))
    raw=browser.new_page(viewport={'width':512,'height':384},offline=True)
    raw.set_content('<style>body{margin:0}svg{display:block;width:512px;height:384px}</style>'+ART)
    frames=[]
    for i in range(121):
        t=i/30
        actual=screenshot_surface(page,t)
        raw.evaluate("""([a,b,c])=>{
          for(const [id,v] of Object.entries({panel:a,clasp:a,hand:b,sash:c}))
            document.getElementById(id).setAttribute('opacity',v);
        }""",reference(t))
        frames.append(dict(frame=i,**difference(actual,pixels(raw.screenshot(omit_background=True)))))
    page.close();raw.close()
    result=dict(chrome=browser.version,fps=30,viewport=[512,384],frames=frames)
    write(out/'compare.json',result)
    print('peak',max(f['max'] for f in frames),'over8',sum(f['over8'] for f in frames))
    assert all(not f['over8'] for f in frames)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    out=p.parse_args().output;out.mkdir(parents=True)
    with sync_playwright() as api,browser_for(api) as browser:
        compare(browser,out,author(browser,out))
