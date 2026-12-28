"""Exercise layered outfits using real slot authoring controls, two keyed states, history and flash-free playback."""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack,screenshot
from test_skeleton_affine_editor import prepare
from verify_head import picture,diff,sheet


def create_slot(panel):
    panel.get_by_label('建模类别').select_option('slot');panel.get_by_role('button',name='新建',exact=True).click()
    panel.get_by_label('插槽 ID',exact=True).fill('badge')
    for name,target in [('scarlet','red'),('jade','teal')]:
        panel.get_by_label('附件选项名').fill(name);panel.get_by_label('附件 SVG 对象 ID').fill(target)
        panel.get_by_role('button',name='加入插槽选项').click()
    panel.get_by_role('button',name='保存附件插槽').click()
    assert panel.get_by_label('建模条目').input_value()=='badge'
    panel.get_by_label('基础附件',exact=True).select_option('jade');panel.get_by_role('button',name='切换基础附件').click()
    assert 'jade' in panel.get_by_label('实际附件').inner_text()
    panel.get_by_label('基础附件',exact=True).select_option('scarlet');panel.get_by_role('button',name='切换基础附件').click()


def outfit(panel,name,rules,requires='',group='',base=False):
    panel.get_by_label('建模类别').select_option('outfit');panel.get_by_role('button',name='新建',exact=True).click()
    panel.get_by_label('套装 ID',exact=True).fill(name)
    panel.get_by_label('依赖套装').fill(requires)
    panel.get_by_label('互斥组名').fill(group)
    if base:panel.get_by_label('始终匹配基础选项').check()
    for slot,old,new in rules:
        panel.get_by_label('替换插槽',exact=True).select_option(slot)
        panel.get_by_label('原插槽选项').select_option(old);panel.get_by_label('换为附件').select_option(new)
        panel.get_by_role('button',name='加入附件替换').click()
    panel.get_by_role('button',name='保存套装').click()
    assert panel.get_by_label('建模条目').input_value()==name


def dependencies(p,panel):
    panel.get_by_label('建模类别').select_option('outfit')
    panel.get_by_role('button',name='脱下全部套装').click()
    outfit(panel,'parade',[('wardrobe','navy','navy')],requires='festival',group='theme',base=True)
    assert panel.get_by_label('始终匹配基础选项').is_checked()
    info=panel.get_by_label('穿戴依赖与冲突')
    panel.get_by_role('button',name='检查组合').click()
    assert '自动穿戴 festival' in info.inner_text() and '多套装修改同一槽' in info.inner_text()
    assert p.evaluate('studio.snapshot().rig.outfitStack')==[]
    panel.get_by_role('button',name='穿上此套装').click()
    assert p.evaluate('studio.snapshot().rig.outfitStack')==['parade']
    check(p,[['navy','jade'],['navy','jade']])
    outfit(panel,'gala',[],requires='festival',group='theme')
    assert not panel.get_by_label('始终匹配基础选项').is_checked()
    panel.get_by_role('button',name='穿上此套装').click()
    assert '互斥套装 theme' in info.inner_text()
    assert p.evaluate('studio.snapshot().rig.outfitStack')==['parade']
    panel.get_by_role('button',name='脱下全部套装').click()
    check(p,[['navy','scarlet'],['ochre','scarlet']])


def check(p,expected):
    snapshots=[]
    for value,want in enumerate(expected):
        s=p.evaluate("x=>studio.preview({wardrobe:x,turn:25,bend:31,smile:0}).modeling",value)
        assert [s['slots']['wardrobe'],s['slots']['badge']]==want,(s['slots'],want)
        svg_style=p.evaluate("""()=>{const e=document.querySelector('#drawing svg');return Object.fromEntries(
          ['blue','gold','red','teal'].map(id=>[id,getComputedStyle(e.getElementById(id)).display!=='none']));}""")
        assert svg_style=={'blue':want[0]=='navy','gold':want[0]=='ochre','red':want[1]=='scarlet','teal':want[1]=='jade'}
        snapshots.append({'pose':value,'slots':s['slots'],'bone':s['bones']['lower'],'order':s['orders']})
    return snapshots


def create(browser,folder):
    _,entry=prepare(folder);p=open_page(browser,entry,(1230,860),capture=False)
    panel=p.locator('details').filter(has=p.get_by_label('建模类别')).first;panel.locator('summary').first.click()
    create_slot(panel);base=check(p,[['navy','scarlet'],['ochre','scarlet']])
    outfit(panel,'festival',[('wardrobe','navy','ochre'),('wardrobe','ochre','navy'),('badge','','jade')])
    panel.get_by_role('button',name='穿上此套装').click();dress=check(p,[['ochre','jade'],['navy','jade']])
    outfit(panel,'blue-layer',[('wardrobe','','navy')]);panel.get_by_role('button',name='穿上此套装').click()
    layered=check(p,[['navy','jade'],['navy','jade']])
    panel.get_by_role('listitem').filter(has_text='blue-layer').get_by_role('button',name='提前穿戴').click()
    reordered=check(p,[['ochre','jade'],['ochre','jade']])
    p.locator('#undo').click();assert check(p,[['navy','jade'],['navy','jade']])==layered
    p.locator('#redo').click();assert check(p,[['ochre','jade'],['ochre','jade']])==reordered
    assert all(base[i]['bone']==dress[i]['bone']==layered[i]['bone']==reordered[i]['bone'] for i in [0,1])
    assert all(base[i]['order']==dress[i]['order']==layered[i]['order']==reordered[i]['order'] for i in [0,1])
    with p.expect_download() as dl:p.locator('#save').click()
    saved=folder/'outfits.svgrig.json';dl.value.save_as(saved);p.locator('#file').set_input_files(saved)
    assert p.evaluate('studio.snapshot().rig.outfitStack')==['blue-layer','festival']
    p.evaluate("studio.dispatch({op:'outfit.remove',id:'festival'})")
    assert p.evaluate('studio.snapshot().rig.outfitStack')==['blue-layer'];p.evaluate("studio.dispatch({op:'undo'})")
    assert p.evaluate('studio.snapshot().rig.outfitStack')==['blue-layer','festival']
    dependencies(p,panel);p.close()
    return saved,{'base':base,'festival':dress,'overlaid':layered,'reordered':reordered,'dependenciesAndConflicts':True}


def compare(browser,tmp,saved,out):
    player=tmp/'play.html';editor=tmp/'reopened.html';pack(saved,player);pack(saved,editor,'editor')
    a=open_page(browser,player,(600,360));b=open_page(browser,editor,(600,360))
    for time in [0,.4,1,1.5,2,2.6,3]:
        a.evaluate('t=>studio.seek(t)',time);b.evaluate('t=>studio.seek(t)',time)
        assert diff(picture(screenshot(a)),picture(screenshot(b)))['max_rgb']==0
    frames=[]
    for combo in [[],['festival'],['festival','blue-layer']]:
        a.evaluate("ids=>studio.dispatch({op:'outfit.use',ids})",combo);a.evaluate('studio.preview({wardrobe:0,turn:25,bend:31,smile:0})')
        frames.append(picture(screenshot(a)))
    assert diff(frames[0],frames[1])['pixels_gt2']>700 and diff(frames[1],frames[2])['pixels_gt2']>120
    sheet(out/'outfit-poses.png',list(zip(['基础装束','双插槽替换','叠加蓝色袖口'],frames)),245)
    a.close();b.close()


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path);a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(temp);saved,report=create(browser,tmp);compare(browser,tmp,saved,a.output)
        if a.project:a.project.write_bytes(saved.read_bytes())
        report.update(browser=browser.version,editorPlayerSamples=7,maxRgb=0,slotBoneAndOrderPreserved=True,historyAndReopen=True)
    text=json.dumps(report,ensure_ascii=False,indent=2);(a.output/'outfit-browser.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
