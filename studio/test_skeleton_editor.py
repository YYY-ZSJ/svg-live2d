"""Check solver diagnostics, constraint reordering and same-pixel reopen in the offline editor and player."""
import argparse
import json
import math
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack, screenshot
from verify_head import diff, picture, sheet


def prepare(folder):
    source=HERE/'modeling-fork.svgrig.json';project=folder/'study.json';project.write_bytes(source.read_bytes())
    commands=[]
    for name,x,y in [('arm',95,48),('target',105,48),('driver',95,58)]:
        commands.append({'op':'skeleton.set','value':{'id':name,'x':x,'y':y,'length':10,'angle':0}})
    commands.append({'op':'skeleton.set','value':{'id':'mount','x':54,'y':42,'length':8,'angle':27}})
    commands.extend([{'op':'skin.set','value':{'id':'rigid-trunk','target':'hair-base','weights':{'arm':1}}},
      {'op':'constraint.set','value':{'id':'reach','type':'ik','bones':['arm'],'targetBone':'target'}},
      {'op':'constraint.set','value':{'id':'move-target','type':'copy','bone':'target','from':'driver','space':'world','channels':['x','y']}}])
    subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(project),'-'],input=json.dumps({'op':'batch','commands':commands}),
                   text=True,check=True,stdout=subprocess.DEVNULL)
    entry=folder/'editor.html';pack(project,entry,'editor');return entry


def check_editor(browser,entry,folder):
    page=open_page(browser,entry,(1240,900),capture=False)
    panel=page.locator('details').filter(has=page.get_by_label('建模类别')).first
    panel.locator('summary').first.click();panel.get_by_label('建模类别').select_option('constraint')
    panel.get_by_label('建模条目').select_option('reach')
    output=panel.get_by_label('当前 IK 诊断')
    assert '14.1421' in output.inner_text() and 'move-target' in output.inner_text(),output.inner_text()
    before=page.evaluate('studio.observe().modeling.ik.reach');assert math.isclose(before['final']['error'],math.sqrt(200))
    panel.get_by_role('button',name='推后执行约束').click()
    assert '14.1421' not in output.inner_text() and '求解时' in output.inner_text(),output.inner_text()
    after=page.evaluate('studio.observe().modeling.ik.reach');assert after['order']==1 and after['final']['error']<1e-9 and not after['changedBy']
    with page.expect_download() as download:page.locator('#save').click()
    saved=folder/'saved.json';download.value.save_as(saved)
    page.locator('#undo').click();assert page.evaluate('studio.observe().modeling.ik.reach')==before
    page.locator('#redo').click();assert page.evaluate('studio.observe().modeling.ik.reach')==after
    page.locator('#file').set_input_files(saved);assert page.evaluate('studio.observe().modeling.ik.reach')==after
    driver_before=page.evaluate('studio.observe().modeling.bones.driver')
    panel.get_by_label('建模类别').select_option('skeleton');panel.get_by_label('建模条目').select_option('driver')
    panel.get_by_label('新运动父骨').select_option('mount');panel.get_by_role('button',name='更换运动父骨').click()
    assert page.evaluate("studio.snapshot().rig.bones.find(b=>b.id==='driver').parent")== 'mount'
    driver_after=page.evaluate('studio.observe().modeling.bones.driver');assert max(abs(a-b) for a,b in zip(driver_before,driver_after))<1e-9
    page.locator('#undo').click();assert page.evaluate('studio.observe().modeling.bones.driver')==driver_before
    page.close();return saved,before,after


def compare_players(browser,original,saved,after,folder,output):
    before_player=folder/'before.html';after_player=folder/'after.html';pack(original,before_player);pack(saved,after_player)
    a=open_page(browser,before_player,(400,360));b=open_page(browser,after_player,(400,360))
    a.evaluate('studio.seek(0)');b.evaluate('studio.seek(0)')
    first=picture(screenshot(a));second=picture(screenshot(b));change=diff(first,second)
    assert change['pixels_gt2']>500 and b.evaluate('studio.observe().modeling.ik.reach')==after
    edited=folder/'reopened-editor.html';pack(saved,edited,'editor');check=open_page(browser,edited,(400,360));check.evaluate('studio.seek(0)')
    assert diff(second,picture(screenshot(check)))['max_rgb']==0;check.close()
    b.evaluate("studio.dispatch({op:'undo'})");assert diff(first,picture(screenshot(b)))['max_rgb']==0
    b.evaluate("studio.dispatch({op:'redo'})");assert diff(second,picture(screenshot(b)))['max_rgb']==0
    sheet(output/'ik-order.png',[('先求 IK，再移目标',first),('先移目标，再求 IK',second)],300)
    a.close();b.close();return change


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);out=ap.parse_args().output;out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        folder=Path(tmp);editor=prepare(folder);saved,before,after=check_editor(browser,editor,folder)
        delta=compare_players(browser,folder/'study.json',saved,after,folder,out)
        report={'targetLast':before,'ikLast':after,'reorderedPixels':delta,'undoRedoMaxRgb':0,'savedPlayerMatchesEditor':True,
                'reparentPreservesRestWorld':True,'browser':browser.version}
    text=json.dumps(report,ensure_ascii=False,indent=2);(out/'ik-editor.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
