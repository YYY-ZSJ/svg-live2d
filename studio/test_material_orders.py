"""Class knockout on two-layer artwork, intervening unknown paint and a real editor correction."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from review_study import write
from test_capability_surfaces import call
from verify_structure import command
from vision_native_orders import measure
from vision_material_orders import BASIS,measure_materials

ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 90">
<rect id="skin" x="6" y="8" width="104" height="72" rx="10" fill="#bd896c"/>
<g id="cuff"><rect id="backing" x="36" y="17" width="54" height="52" rx="6" fill="#476975"/>
<rect id="print" x="36" y="17" width="54" height="52" rx="6" fill="#4c6f89"/></g>
<rect id="right-skin" x="123" y="8" width="106" height="72" rx="10" fill="#bd896c"/>
<rect id="other-surface" x="141" y="19" width="64" height="50" rx="4" fill="#725e45"/>
<rect id="other-cuff" x="141" y="19" width="64" height="50" rx="4" fill="#4c6f89"/>
</svg>'''


def exercise(folder,out):
    raw=folder/'study.svg';raw.write_text(ART,encoding='utf8')
    file=folder/'study.json';write(file,import_project(raw))
    for kind,targets in [('clothing',['cuff','other-cuff']),('skin',['skin','right-skin'])]:
        command(file,[{'op':'structure.part','id':kind,'kind':kind,'targets':targets,'note':'测试用已确认源面'}])
    old=measure(file,480);assert not any(c['front'] in ('backing','print') and c['behind']=='skin' for c in old['candidates'])
    cache=measure_materials(file,480);regions=cache['candidates']
    assert regions and all(c['front']=='clothing' and c['behind']=='skin' and c['bounds'][2]<120 for c in regions),regions
    assert set(regions[0]['frontSources'])=={'print'} and set(regions[0]['visibleNeighbors'])=={'skin'}
    snap=file.read_bytes();server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(file),'0'],stdout=subprocess.PIPE,text=True)
    try:
        addr=server.stdout.readline().strip();rev=json.loads(snap)['revision']
        status,received=call(addr,'/api/command',{'op':'structure.nativeMeasure','materials':True,'expectRevision':rev})
        assert status==200 and received['basis']==BASIS and file.read_bytes()==snap
        assert call(addr,'/api/command',{'op':'structure.nativeMeasure','materials':[],'expectRevision':rev})[0]!=200
    finally:server.terminate();server.wait(timeout=8)
    report=folder/'result.json';write(report,cache)
    html=folder/'editor.html';pack(file,html,'editor')
    with sync_playwright() as api,browser_for(api) as b:
        pg=open_page(b,html,(1150,840),False);panel=pg.locator('details').filter(has=pg.locator('[data-n=measure]'))
        panel.locator(':scope > summary').click();area=panel.locator('fieldset').filter(has=pg.locator('[data-n=measure]'))
        area.locator('[type=file]').set_input_files(report)
        pg.wait_for_function('studio.snapshot().structure.materialOrders?.candidates.length>0')
        assert area.locator('[data-n=basis]').input_value()=='materialOrders'
        area.locator('[data-n=note]').fill('两层袖面同时移开后才显出下层。')
        area.locator('[data-n=confirmed]').click()
        state='studio.snapshot().structure.materialOrders.candidates[0].status'
        pg.wait_for_function(state+'==="confirmed"');area.locator('[data-n=behind]').click()
        assert 'skin' in pg.evaluate('studio.getSelection()')
        pg.evaluate("studio.dispatch({op:'undo'})");assert pg.evaluate(state)=='candidate'
        pg.evaluate("studio.dispatch({op:'redo'})");assert pg.evaluate(state)=='confirmed'
        with pg.expect_download() as saved:pg.locator('#save').click()
        dest=folder/'confirmed.json';saved.value.save_as(dest);pg.locator('#file').set_input_files(dest)
        pg.wait_for_function(state+'==="confirmed"')
        cmd={'op':'structure.confirm','id':'review/skin','value':{'kind':'accessory'},'note':'替换归属验证过期证据'}
        pg.evaluate('c=>studio.dispatch(c)',cmd)
        assert area.locator('[data-n=confirmed]').is_disabled()
        error=pg.evaluate("""async id=>{try{await studio.dispatch({op:'structure.nativeReview',basis:'svg-rest-material-removal',id,status:'confirmed'});return '';}catch(e){return e.message;}}""",regions[0]['id'])
        assert '材质归属' in error,error
        pg.evaluate("studio.dispatch({op:'undo'})");assert pg.evaluate(state)=='confirmed' and area.locator('[data-n=confirmed]').is_enabled()
        pg.close()
    if out:
        out.mkdir(exist_ok=True,parents=True)
        for name,data in [('source.svg',raw.read_bytes()),('editable.svgrig.json',dest.read_bytes()),('measurement.json',report.read_bytes())]:(out/name).write_bytes(data)
        write(out/'checks.json',{'groupedRegions':len(regions),'primitiveMissedSleeve':True,'throughInterveningUnknown':False,
                                 'cliHttpBrowserReached':True,'savedAndReopened':True,'staleClassificationRejected':True,'undoAndRedo':True})
    print('双层袖面找回，未知中间层保留；浏览器确认、撤销、重做、重开和归属失效通过。')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--evidence',type=Path);a=p.parse_args()
    with tempfile.TemporaryDirectory() as td:exercise(Path(td),a.evidence)
