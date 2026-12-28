"""Regression on the 19 registered paints. No grouping, no change to the original authoring protocol."""
import argparse
import math
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from observe import HERE,browser_for,pack,open_page
from import_svg import import_project
from review_study import read,write,sha
from rig_browser import snapshot
from test_structure_pin import panel_on,drag
from test_export_media import truth_page,screenshot_surface,pixels,difference

SOURCE=HERE/'examples/holdout/kimono-workflow/original.svg'


def author(browser,work,design):
    project=work/'input.json';model=import_project(SOURCE)
    write(project,model);page_file=work/'workspace.html';pack(project,page_file,'editor')
    page=open_page(browser,page_file,(1590,1030),False)
    page.context.set_offline(True)
    ids=design['members']
    page.evaluate('ids=>studio.setSelection(ids)',ids)
    box,svg=panel_on(page)
    expect(box.locator('[data-name]')).to_have_attribute('title',' + '.join(ids))
    box.locator('[data-kind]').select_option(design['kind'])
    box.locator('[data-param]').fill('sway')
    box.locator('[data-focus]').click()
    drag(page,svg,design['root'],design['tip'])
    expect(box.locator('[data-apply]')).to_be_enabled()
    snapshot(page,'pin-tassel')
    box.locator('[data-apply]').click()
    current=page.evaluate('studio.snapshot()')
    assert current['revision']==model['revision']+1
    assert current['source']==model['source']
    assert [s['target'] for s in current['rig']['skins']]==ids
    assert len(current['rig']['bones'])==1
    page.click('#undo')
    assert page.evaluate('studio.snapshot().rig')==model['rig']
    page.click('#redo')
    assert page.evaluate('studio.snapshot().rig')==current['rig']
    page.evaluate("""track=>studio.dispatch({op:'batch',commands:[
       {op:'motion-settings',duration:2,loop:true},{op:'track',name:'sway',keys:track}
    ]})""",design['swayTrack'])
    file=work/'tassel.svgrig.json'
    with page.expect_download() as task:page.locator('#save').evaluate('b=>b.click()')
    task.value.save_as(file);page.close()
    return file


def reference(browser,view,design,document):
    w,h=view
    page=browser.new_page(viewport={'width':w,'height':h})
    page.context.set_offline(True)
    page.goto(SOURCE.as_uri())
    def find(node):
        if not isinstance(node,list):return
        if node[0]=='path':yield node[1]
        for child in node[2:]:yield from find(child)
    paths={a['id']:a['d'] for a in find(document['source']['svg'])}
    chosen=[(int(key.rsplit('-',1)[1])-1,paths[key]) for key in design['members']]
    page.evaluate("""([w,h,picks,root])=>{
      const svg=document.documentElement;svg.setAttribute('width',w);svg.setAttribute('height',h);
      const paths=document.querySelectorAll('path');
      const nodes=picks.map(([i,d])=>{
        const path=paths[i];
        if(path.getAttribute('d')!==d||path.hasAttribute('transform'))throw Error('source paint mismatch');
        return path;
      });
      window.rotatePaints=a=>nodes.forEach(p=>p.setAttribute('transform','rotate('+a+' '+root.join(' ')+')'));
    }""",[w,h,chosen,design['root']])
    return page


def compare(browser,view,path,document,design):
    page=truth_page(browser,path,view)
    raw=reference(browser,view,design,document)
    frames=[];rest=None
    for i in range(49):
        t=i/24
        actual=screenshot_surface(page,t)
        angle=page.evaluate('t=>renderTruth(t).pose.sway',t)
        if i%12==0:assert angle==[0,6,0,-6,0][i//12]
        raw.evaluate('a=>rotatePaints(a)',angle)
        ref=pixels(raw.screenshot(omit_background=True))
        if rest is None:rest=actual
        frames.append({'frame':i,'angle':angle,'moved':difference(actual,rest)['over8'],**difference(actual,ref)})
    raw.close();page.close()
    print(view,'peak',max(f['max'] for f in frames),'over8',sum(f['over8'] for f in frames),flush=True)
    return {'size':view,'frames':frames}


def run(work):
    work.mkdir(parents=True)
    registration=read(SOURCE.parent/'registration.json');c=registration['design']
    assert sha(SOURCE)==registration['sourceSha256']
    with sync_playwright() as api,browser_for(api) as browser:
        file=author(browser,work,c);doc=read(file);bone=doc['rig']['bones'][0]
        page=work/'player.html';pack(file,page)
        drift=math.dist([bone['x'],bone['y']],c['root'])
        assert drift<=.005,drift
        results=[compare(browser,view,page,doc,c) for view in [(260,682),(390,1024)]]
        write(work/'result.json',{'source':sha(SOURCE),'paints':len(c['members']),'fps':24,'rootDrift':drift,
                                 'browser':browser.version,'captures':results})
        for row in results:
            frames=row['frames']
            assert all(frames[k]['max']<=2 for k in [0,24,48])
            assert all(frames[k]['moved']>=7 for k in [12,36])
            assert all(not f['over8'] for f in frames)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path)
    run(ap.parse_args().output.resolve())
