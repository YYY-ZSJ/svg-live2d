"""实测 AI 笔刷、混合图元轮廓、逐帧回退、点查、撤销及工程重开。"""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, run_export, screenshot_surface, truth_page
from test_stage_mesh_picking import pick

ART = HERE / 'examples/mesh-shapes'
RIBBON = json.loads((ART / 'ribbon.json').read_bytes())

# 浏览器沿静止原图元等弧长取点，用实际三角仿射映射与显示曲线的细分折线对照。
CONTOUR = """async ([id,t,steps])=>{
  const {posedSurfacePoint}=await import('studio/exposure-mesh.mjs');
  const {relativeSpace}=await import('studio/exposure-render.mjs');
  const {contourEdges,distanceToChord}=await import('studio/eye-fit.mjs');
  const {at}=await import('studio/geometry.mjs');
  renderTruth(0);
  const svg=document.querySelector('svg'),root=svg.getElementById(id);
  const original=[...root.querySelectorAll('circle,ellipse,rect,polygon,polyline')];
  const points=original.map(el=>{
    const m=relativeSpace(root,el),length=el.getTotalLength();
    return Array.from({length:steps},(_,i)=>{
      const p=el.getPointAtLength(i*length/steps);
      return at(m,[p.x,p.y]);
    });
  });
  const mesh=renderTruth(t).modeling.meshes[id],errors={};
  for(const [i,el] of original.entries()){
    const current=el.id?svg.getElementById(el.id):root.lastElementChild;
    if(current.localName!=='path')throw Error(el.localName+' 未变形');
    const m=relativeSpace(svg,current);
    const edges=contourEdges(current.getAttribute('d'),1e-4).map(edge=>edge.map(q=>at(m,q)));
    let max=0;
    for(const q of points[i]){
      const p=posedSurfacePoint(mesh.surfaceMap,q);
      let nearest=Infinity;
      for(const [a,b] of edges)nearest=Math.min(nearest,distanceToChord(p,a,b));
      max=Math.max(max,nearest);
    }
    errors[el.id||el.localName]=max;
  }
  renderTruth(0);
  const restored=svg.getElementById(id)===root && original.every(el=>root.contains(el));
  return {errors,restored};
}"""


def project(source, plan, dest):
    text = json.dumps(plan, separators=(',', ':'))
    result = subprocess.check_output(['node', str(HERE / 'cli.mjs'), 'ai', str(source), 'do',
                                      text, '--out', str(dest), '--brief'])
    receipt = json.loads(result)
    assert receipt['ok'] and receipt['sculpt']['check']['folds'] == 0
    return dict(commands=receipt['commands'], inputBytes=len(text.encode()), outputBytes=len(result))


def measure(browser, folder, source, target, size, t, fps=24):
    model = json.loads(source.read_bytes())
    duration = model['animation']['duration']
    html = folder / (target + '.html')
    pack(source, html)
    page = truth_page(browser, html, size, geometry=True)
    reference = screenshot_surface(page, 0)
    contour = page.evaluate(CONTOUR, [target, t, 512])
    assert contour['restored'] and max(contour['errors'].values()) < 2e-4, contour
    rows = page.evaluate("""async ([id,count,fps])=>{
      const {posedSurfacePoint}=await import('studio/exposure-mesh.mjs');
      const {relativeSpace}=await import('studio/exposure-render.mjs');
      const svg=document.querySelector('svg');
      return Array.from({length:count+1},(_,i)=>{
        const t=i/fps,m=renderTruth(t).modeling;
        if(m.folded[id]?.length)throw Error('网格翻折');
        const row={t,...m.meshes[id].rendering};
        if(id==='silk'){
          const [x,y]=posedSurfacePoint(m.meshes[id].surfaceMap,[0,0]);
          const clamp=relativeSpace(svg,svg.getElementById('clamp'));
          row.gap=Math.hypot(x-clamp[4],y-clamp[5]);
        }
        return row;
      });
    }""", [target, round(duration * fps), fps])
    (folder / (target + '-frames.json')).write_text(json.dumps(rows, ensure_ascii=False), 'utf8')
    methods = dict(Counter(r['method'] for r in rows))
    assert methods.get('bezier-paths') and 'svg-sampling' not in methods
    gap = max(r.get('gap', 0) for r in rows)
    assert gap < 1e-5, gap
    assert all(r.get('shapes') == len(contour['errors']) for r in rows if r['method'] == 'bezier-paths')
    assert difference(reference, screenshot_surface(page, duration))['max'] == 0
    changed = screenshot_surface(page, t)
    (folder / (target + '-peak.png')).write_bytes(page.screenshot(omit_background=True))
    page.close()
    assert difference(reference, changed)['over8'] > 0
    next(s for s in model['rig']['skins'] if s['target'] == target)['render'] = 'sample'
    sample = folder / (target + '-sample.json')
    sample.write_text(json.dumps(model), 'utf8')
    pack(sample, html)
    page = truth_page(browser, html, size)
    assert difference(reference, screenshot_surface(page, 0))['max'] == 0
    vs_sample = difference(changed, screenshot_surface(page, t))
    page.close()
    return dict(fps=fps, samples=len(rows), methods=methods, contour=contour, size=size,
                peakSeconds=t, loopMax=0, restVsOriginalMax=0, peakVsSampling=vs_sample,
                **({'maxClampGap': gap} if target == 'silk' else {}))


def edit(browser, folder, source):
    html = folder / 'editor.html'
    pack(source, html, 'editor')
    page = open_page(browser, html, (1280, 900), False, offline=True)
    page.locator('#editMode').click()
    original = page.evaluate('studio.source()')
    moved = page.evaluate("""()=>{
      studio.seek(2);
      const svg=document.querySelector('#drawing svg'),el=svg.getElementById('light');
      const b=el.getBBox(),q=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(el.getScreenCTM());
      return [el.localName,el.getAttribute('class'),el.querySelector('title').textContent,
        document.elementFromPoint(q.x,q.y).id,[q.x,q.y],el.getAttribute('d')];
    }""")
    assert moved[:4] == ['path', 'gold', '灯芯', 'light'], moved[:4]
    assert pick(page, moved[4]) == ['light']
    assert page.evaluate('studio.source()') == original
    page.evaluate("""studio.dispatch({op:'style',id:'light',name:'fill',value:'#fff0e0'})""")
    assert page.evaluate('studio.source()') != original
    page.evaluate("studio.dispatch({op:'undo'})")
    assert page.evaluate('studio.source()') == original
    query = """()=>{studio.seek(2);return document.querySelector('#drawing svg').getElementById('light').getAttribute('d')}"""
    assert page.evaluate(query) == moved[5]
    with page.expect_download() as pending:
        page.locator('#save').evaluate('button=>button.click()')
    saved = folder / 'saved.svgrig.json'
    pending.value.save_as(saved)
    page.close()
    assert json.loads(saved.read_bytes())['source'] == json.loads(source.read_bytes())['source']
    pack(saved, html)
    page = open_page(browser, html, (1280, 900), False, offline=True)
    assert page.evaluate(query) == moved[5]
    assert page.evaluate('studio.source()') == original
    page.close()
    return dict(picked='light', undo=True, xmlUnchanged=True, reopen=True)


def guard_cases(browser, folder, source):
    html = folder / 'guards.html'
    pack(source, html)
    page = truth_page(browser, html, (320, 288))
    table = {}
    for case, expected in [('css', 'CSS'), ('opacity', '半透明'), ('stroke', '原生描边'),
                           ('inline', '行内 CSS'), ('reference', '引用'), ('animation', '引用'),
                           ('percent', '单位'), ('fold', '翻折')]:
        images = []
        for method in ('path', 'sample'):
            info = page.evaluate("""async ([kind,mode])=>{
              const {mountDrawing}=await import('studio/runtime.mjs');
              const {indexTree}=await import('studio/document-read.mjs');
              const m=studio.snapshot(),root=m.source.svg,light=indexTree(root).get('light')[1];
              const skin=m.rig.skins[0];skin.render=mode;
              switch(kind){
                case 'css':root.push(['style',{},'circle.gold{fill:#ed2988} path.gold{fill:#005577}']);break;
                case 'opacity':light['fill-opacity']='0.4';break;
                case 'stroke':light.stroke='#4322b8';break;
                case 'inline':light.style='r: 5px';break;
                case 'reference':root.push(['use',{href:'#light',x:15,y:20}]);break;
                case 'animation':root.push(['set',{href:'#light',attributeName:'opacity',begin:'indefinite',to:'.5'}]);break;
                case 'percent':light.r='7%';break;
                case 'fold':m.rig.forms[0].keys[0].value.offsets[49]=[-62,0];break;
              }
              const host=document.body.firstElementChild;
              host.replaceChildren();
              const stage=mountDrawing(host,m);
              const base=stage.svg.getElementById('light');
              if(kind==='fold'&&mode==='path'){
                const mild=stage.draw({bend:.1}).modeling.meshes.lantern.rendering;
                if(mild.method!=='bezier-paths')throw Error('无法进入曲线状态');
              }
              const mesh=stage.draw({bend:1}).modeling.meshes.lantern;
              if(stage.svg.getElementById('light')!==base||base.localName!=='circle')throw Error('未还原原件');
              return mesh.rendering;
            }""", [case, method])
            if method == 'path':
                assert info['method'] == 'svg-sampling' and expected in info['reason'], (case, info)
                table[case] = info
            else:
                assert info is None
            images.append(pixels(page.screenshot(omit_background=True)))
        diff = difference(*images)
        assert diff['max'] == 0, (case, diff)
        if case == 'css':
            assert (images[0][..., :3] == [237, 41, 136]).all(axis=-1).any()
        table[case]['vsSamplingMax'] = diff['max']
    page.close()
    return table


def verify(browser, out):
    lamp = out / 'lamp.svgrig.json'
    ribbon = out / 'ribbon.svgrig.json'
    result = {}
    for source, plan, project_file, size, peak in (
        (ART / 'lantern.svg', json.loads((ART / 'bend.json').read_bytes()), lamp, (640, 576), 2),
        (HERE / 'examples/ai-ribbon.svgrig.json', RIBBON, ribbon, (744, 624), .75)
    ):
        target = plan['sculpt']['target']
        cost = project(source, plan, project_file)
        result[target] = dict(cost=cost, **measure(browser, out, project_file, target, size, peak))
    result['editor'] = edit(browser, out, lamp)
    result['fallback'] = guard_cases(browser, out, lamp)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    out = parser.parse_args().output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as api, browser_for(api) as browser:
        result = verify(browser, out)
    svg = out / 'lantern.svg'
    run_export(out / 'saved.svgrig.json', svg, '--width', '640', '--height', '576', '--time', '2')
    with sync_playwright() as api, browser_for(api) as browser:
        page = browser.new_page(viewport={'width': 640, 'height': 576}, offline=True)
        page.goto(svg.as_uri())
        assert page.locator('path#light.gold').count() == 1
        diff = difference(pixels((out / 'lantern-peak.png').read_bytes()), pixels(page.screenshot(omit_background=True)))
        assert diff['max'] == 0, diff
        result['exportedSvgVsPlayer'] = diff
    (out / 'shapes.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', 'utf8', newline='\n')
    print(result)
