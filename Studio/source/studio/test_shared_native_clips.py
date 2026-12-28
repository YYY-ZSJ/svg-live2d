"""同一网格的原生笔触共用裁剪。对照每条笔触独立父级，逐帧查图、点选和还原。"""
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import browser_for, pack
from test_export_media import difference, pixels, setup, truth_page


ART = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 72">
  <defs>
    <linearGradient id="g"><stop stop-color="#f55855"/><stop offset="1" stop-color="#45a5f8"/></linearGradient>
    <mask id="m"><rect width="96" height="72" fill="#ccc"/><circle cx="48" cy="36" r="21" fill="#fff"/></mask>
  </defs>
  <g mask="url(#m)" transform="rotate(-3 48 36)">
    <g id="cloth">
      <path id="ground" fill="none" d="M3 12L88 3L94 53L18 68Z"/>
      <path id="wash" fill="url(#g)" opacity=".55" fill-rule="evenodd" d="M6 16L87 8L90 51L20 62ZM39 25H54V44H39Z"/>
      <path id="trim" stroke="#ffe583" stroke-width="3" fill="none" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="7" d="M6 47L37 13L32 28Q56 19 85 27"/>
      <g transform="rotate(28 48 36)">
        <path id="glaze" fill="url(#g)" d="M23 29L69 29L69 36L23 36Z"/>
        <path id="line" stroke="#fafaf4" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" d="M24 40L66 40V54"/>
      </g>
      <path id="arc" stroke="#228855" stroke-width="3" stroke-linecap="round" fill="none" d="M17 38A38 18 15 0 0 85 49"/>
      <path id="knot" fill="url(#g)" d="M51.6 34H58V38H51.6Z"/>
      <path id="hidden" display="none" stroke="white" stroke-width="40" d="M1 1L94 69"/>
    </g>
  </g>
</svg>"""


def sample(folder, base, variant):
    text = ART
    if variant == 'unbounded':
        text = text.replace('id="trim"', 'id="trim" vector-effect="non-scaling-stroke"')
    if variant == 'css':
        text = text.replace('<defs>', '<style>#cloth > path {stroke:#fc9eff}</style><defs>')
    svg = folder / (variant + '.svg')
    svg.write_text(text, 'utf8')
    project = import_project(svg)
    for key in ('pose', 'rig', 'animation'):
        project[key] = base[key]
    project['rig']['skins'][0]['render'] = 'path'
    model = svg.with_suffix('.json')
    model.write_text(json.dumps(project), 'utf8')
    html = svg.with_suffix('.html')
    pack(model, html)
    return html


FULL = """async times=>{
  const {makeLinkedPathSurface}=await import('studio/mesh-path-surface.mjs');
  const {makeSkinSurface,cageMotion,paintSurfaces}=await import('studio/skin-surface.mjs');
  const {element}=await import('studio/svg-dom.mjs');
  const frames=new Map(times.map(t=>[t,renderTruth(t)]));
  renderTruth(0);
  const model=studio.snapshot(),mesh=model.rig.skins[0].mesh;
  const svg=document.querySelector('svg'),defs=element('defs');
  svg.prepend(defs);
  for(const path of svg.querySelectorAll('#cloth path')){
    const parent=element('g');
    path.replaceWith(parent);parent.append(path);
  }
  let next=0;
  const allocate=()=> 'all-faces-'+ ++next;
  // 整条笔触逐面采样。省略绘制边界，不做剔除。每个父组只装一条笔触，不共用裁剪。
  const full=({node,local,appearance,instances})=>
    makeSkinSurface(node,mesh,local,defs,allocate,appearance,instances);
  const layer=makeLinkedPathSurface(svg,svg.getElementById('cloth'),model,mesh,full);
  window.renderTruth=t=>{
    const frame=frames.get(t),m=frame.modeling.meshes.cloth;
    if(m.affine)layer.clear();
    else{
      const motion=cageMotion(mesh,m.vertices);
      paintSurfaces(svg,layer.apply(motion.matrices,m.vertices,motion.folds));
    }
    return frame;
  };
}"""


INSPECT = """async t=>{
  const {pickedSource}=await import('studio/skin-surface.mjs');
  const m=renderTruth(t).modeling.meshes.cloth;
  if(m.rendering?.method==='svg-sampling')return m.rendering;
  const svg=document.querySelector('svg'),clips=new Map(),picks={},index=new Set();
  const faces=[...svg.querySelectorAll('[data-model-triangle]')];
  for(const tile of faces){
    const url=tile.getAttribute('clip-path'),id=tile.dataset.modelTriangle;
    const clip=svg.getElementById(url.slice(5,-1));
    if(clip?.localName!=='clipPath'||clip.getAttribute('clipPathUnits')!=='userSpaceOnUse')throw Error('缺少裁剪 '+url);
    if(!clips.has(url))clips.set(url,[]);
    clips.get(url).push(id);index.add(id);
  }
  const step=svg.clientWidth<200?3:7;
  for(let y=1;y<svg.clientHeight;y+=step)for(let x=1;x<svg.clientWidth;x+=step){
    const target=document.elementFromPoint(x,y);
    if(!target?.hasAttribute('data-model-object'))continue;
    const got=pickedSource(svg,{target,clientX:x,clientY:y},index,true);
    if(got!==target.dataset.modelObject)throw Error('点选错误 '+[x,y,got,target.dataset.modelObject]);
    picks[got]=(picks[got]??0)+1;
  }
  return {method:m.rendering?.method,faces:faces.length,
    clips:[...clips.values()],picks,rest:svg.getElementById('cloth').querySelectorAll('path').length};
}"""


TIMES = [0, .5, .08, 1, .5]


def series(browser, html, full):
    page = truth_page(browser, html, (283, 211), geometry=True)
    if full:
        page.evaluate(FULL, TIMES)
    rows = []
    for i, t in enumerate(TIMES):
        # 视口缩小时设备像素外扩覆盖更多相邻三角面，knot 的首个绘片换面。
        page.evaluate("""small=>{
          const host=document.body.firstElementChild;
          host.style.width=small?'123px':'283px';host.style.height=small?'91px':'211px';
        }""", i == 2)
        row = page.evaluate(INSPECT, t)
        rows.append((row, pixels(page.screenshot(omit_background=True))))
    page.close()
    return rows


def verify(browser, folder):
    base = json.loads(setup(folder).read_bytes())
    html = sample(folder, base, 'shared')
    reference = series(browser, html, True)
    actual = series(browser, html, False)
    assert [r['faces'] for r, _ in actual] == [0, 21, 23, 0, 21]
    for t, (old, expected), (row, image) in zip(TIMES, reference, actual):
        assert (image == expected).all(), (row, difference(image, expected))
        assert old['picks'] == row['picks'], row
        if t in (0, 1):
            assert row['rest'] == 8, row
            continue
        assert old['faces'] == len(old['clips']) == 24, old
        assert row['method'] == 'bezier-paths' and len(row['clips']) == 8, row
        rotated, outer = {'glaze', 'line'}, {'trim', 'wash', 'arc', 'knot'}
        assert row['picks'].keys() == rotated | outer, row
        assert all(set(c) <= rotated or set(c) <= outer for c in row['clips']), row
    for variant, reason in [('css', 'CSS'), ('unbounded', '范围')]:
        page = truth_page(browser, sample(folder, base, variant), (283, 211), geometry=True)
        row = page.evaluate(INSPECT, .5)
        assert row['method'] == 'svg-sampling' and reason in row['reason'], row
        page.close()
    return sum(sum(row['picks'].values()) for row, _ in actual)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        hits = verify(browser, Path(tmp))
    print(f'共享裁剪与逐笔全采样 RGBA 一致，{hits} 次点选正确，父级隔离和回退通过')
