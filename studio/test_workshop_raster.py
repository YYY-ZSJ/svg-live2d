"""分别测制作台同页比较和新建页面的真实栅格差。每次运行保留所有首绘 PNG 与 SVG。"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageChops
from observe import sync_playwright
from verify_workshop import open_workshop, workshop_browser, workshop_page


CHECK = r"""canvas=>{
  const hosts=[...canvas.children];
  const shown=hosts.filter(h=>getComputedStyle(h).opacity==='1');
  if(shown.length!==1||hosts.length>4)throw Error('比较层数量异常');
  const r=canvas.getBoundingClientRect(),hits=document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2);
  let refs=0;
  for(const host of hosts){
    if(!host.inert||getComputedStyle(host).pointerEvents!=='none'||hits.includes(host))
      throw Error('预览图层截获操作');
    const root=host.shadowRoot;
    for(const el of root.querySelectorAll('*'))for(const attr of el.attributes){
      const local=attr.localName==='href'&&attr.value[0]==='#'
        ?attr.value.slice(1):attr.value.match(/^url\(["']?#([^"')]+)/)?.[1];
      if(!local)continue;
      refs++;
      if(!root.getElementById(local))throw Error('本层内引用缺失 '+local);
    }
  }
  const svg=shown[0].shadowRoot.querySelector('svg');
  return {label:canvas.getAttribute('aria-label'),role:canvas.getAttribute('role'),refs,
    size:hosts.length,svg:svg.outerHTML,position:[r.x,r.y,r.width,r.height,scrollY]};
}"""


def capture(p, out, key):
    canvas = p.locator('#canvas')
    state = canvas.evaluate(CHECK)
    assert state['role'] == 'img' and state['refs'] > 0
    assert ('试算' if key.startswith('draft') else '成稿') in state['label']
    assert ('局部' if key.endswith('zoom') else '全图') in state['label']
    svg = state.pop('svg').encode()
    png = canvas.screenshot(animations='disabled')
    p.locator('#time').dispatch_event('input')
    assert canvas.screenshot(animations='disabled') == png, (key, '重复定位')
    path = out / (key + '.png')
    if path.exists():
        assert png == path.read_bytes() and svg == path.with_suffix('.svg').read_bytes(), (key, '同页比较')
    else:
        path.write_bytes(png)
        path.with_suffix('.svg').write_bytes(svg)
    return dict(state, png=hashlib.sha256(png).hexdigest(), svg=hashlib.sha256(svg).hexdigest())


def check_release(p):
    one = p.locator('#canvas > div')
    assert one.count() == 1 and one.evaluate('h=>!h.inert&&!!h.shadowRoot.querySelector("svg")')
    assert not p.locator('#canvas').get_attribute('role')


def check_session(p, build, out):
    out.mkdir()
    open_workshop(p, build, out)
    p.goto((build / 'workshop/index.html').as_uri() + '#owl')
    p.locator('#apply').click()
    samples = {}
    for detail in [False, True, False]:
        if detail or samples:
            p.locator('#focus').click()
        for version in ['draft', 'complete'] * 5:
            p.locator('#versions [value=' + version + ']').click()
            key = version + ('-zoom' if detail else '')
            samples[key] = capture(p, out, key)
    assert samples['complete']['size'] == 4
    assert samples['draft']['svg'] != samples['complete']['svg']
    p.locator('#versions [value=start]').click()
    check_release(p)
    p.locator('#versions [value=draft]').click()
    old = p.locator('#canvas > div').element_handle()
    form = json.loads(p.locator('#change').input_value())
    form['keys']['params']['left'][0][1] -= 10
    p.locator('#change').fill(json.dumps(form))
    check_release(p)
    p.locator('#apply').click()
    assert not old.evaluate('h=>h.isConnected')
    assert capture(p, out, 'draft-edited')['svg'] != samples['draft']['svg']
    for control in ('#marks button', '#toggle', '#reset'):
        p.locator('#versions [value=complete]').click()
        p.locator('#versions [value=draft]').click()
        p.locator(control).first.click()
        check_release(p)
        if control == '#toggle':
            p.locator(control).click()
    assert p.evaluate('window.captureRequests') == 0
    return samples


def difference(a, b):
    delta = ImageChops.difference(Image.open(a).convert('RGB'), Image.open(b).convert('RGB'))
    r, g, b = delta.split()
    pixels = ImageChops.lighter(r, ImageChops.lighter(g, b))
    return dict(max=pixels.getextrema()[1], changed=pixels.width*pixels.height-pixels.histogram()[0])


def run(build, out, gpu):
    out.mkdir(parents=True)
    sessions, fresh = [], []
    with sync_playwright() as api, workshop_browser(api, gpu) as browser:
        for i in range(3):
            page, errors = workshop_page(browser)
            current = check_session(page, build, out / str(i))
            page.close()
            assert not errors, errors
            if sessions:
                for key, row in current.items():
                    original = sessions[0][key]
                    assert (row['svg'], row['position']) == (original['svg'], original['position'])
                    path = key + '.png'
                    fresh.append(dict(page=i, view=key, **difference(out / '0' / path, out / str(i) / path)))
            sessions.append(current)
        result = dict(chrome=browser.version, gpu=gpu, sessions=sessions, fresh=fresh,
                      allFreshEqual=all(d['max'] == 0 for d in fresh))
    (out / 'comparison.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), 'utf8')
    print('同页比较与重复定位分别 90 次通过。新页面首绘差值', fresh)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('folder', type=Path)
    cli.add_argument('output', type=Path)
    cli.add_argument('--gpu', action='store_true')
    args = cli.parse_args()
    run(args.folder.resolve(), args.output.resolve(), args.gpu)
