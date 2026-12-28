"""心跳接力。比较离线发行页逐帧输出与四个独立起点的 SDK 画面。"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from observe import HERE, browser_for, pack, sync_playwright
from test_batch_browser import INIT, compare, pixel_metrics, premultiplied_png


def validate(metrics):
    assert metrics['mae'] < 2 and metrics['strong'] < .025 and metrics['alphaStrong'] < .01, metrics


def capture(page, frame):
    values = page.evaluate("""n=>{
      const {actor,seek}=svgLive2D;
      seek(n/30);
      const {modeling,pose}=actor.observe();
      return [actor.time,modeling.bones,modeling.constraintError,pose];
    }""", frame)
    assert abs(values[0] - frame/30) < 1e-10 and len(values[1]) == 21
    return values, page.screenshot(omit_background=True)


def film(page, html, tmp, output):
    states, rows, worst = [], [], {}
    for mode, engine in [('svg', 'SVG'), ('webgl', 'WebGL 2')]:
        page.goto(html.as_uri() + '?clean=1&autoplay=0&render=' + mode)
        page.wait_for_function('!!window.svgLive2D')
        assert page.locator('#engine').text_content() == engine, page.locator('#note').text_content()
        for n in range(300):
            data, png = capture(page, n)
            ref = tmp/f'{n}.png'
            if mode == 'svg':
                ref.write_bytes(png)
                states.append(data)
                continue
            assert data == states[n], n
            old = ref.read_bytes()
            a, b = map(premultiplied_png, (old, png))
            assert a.shape == b.shape == (540, 960, 4) and a[:, :, 3].mean() > 240
            delta = np.abs(a - b)
            metrics = dict(pixel_metrics(delta), peak=int(delta.max()))
            rows.append(dict(frame=n, **metrics))
            for name, value in metrics.items():
                if name in worst and value <= worst[name][0]:
                    continue
                worst[name] = [value, n]
                if name in ('mae', 'strong', 'peak'):
                    (output/f'{name}-svg.png').write_bytes(old)
                    (output/f'{name}-webgl.png').write_bytes(png)
    (output/'frames.json').write_text(json.dumps(rows), encoding='utf8')
    return worst


def mixed(page, sdk, output):
    starts = [1.7, 2.4, 4.9, 238.25/30]
    page.set_viewport_size({'width':1280, 'height':720})
    page.goto((sdk/'index.html').as_uri())
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate(INIT, starts)
    rows, elapsed = [], 0
    for i, dt in enumerate([0, 1/60, 1/60, 2/30, 4/30, .2, .46]):
        response = page.evaluate('dt=>frame(dt,"")', dt)
        elapsed += dt
        assert not response['errors'] and response['events'][0] == response['events'][1]
        assert response['stats']['count'] == len(starts) and response['stats']['drawCalls'] > 0
        for at, (a, b) in zip(starts, response['times'], strict=True):
            assert a == b and abs(a-at-elapsed) < 1e-9
        image = compare(page, 'mixed', output if not i else None)
        rows.append(dict(times=response['times'], draws=response['stats']['drawCalls'], **image))
    assert not page.evaluate('done()')
    return rows


def run(project, output):
    output.mkdir(parents=True)
    html = output/'release.html'
    pack(project, html, mode='release')
    with tempfile.TemporaryDirectory() as name, sync_playwright() as api, browser_for(api) as browser:
        tmp = Path(name).resolve()
        page = browser.new_page(offline=True, viewport={'width':960, 'height':540})
        device = page.evaluate("""()=>{
          const gl=document.createElement('canvas').getContext('webgl2');
          return gl&&gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
        }""")
        assert device and 'SwiftShader' in device, device
        worst = film(page, html, tmp, output)
        subprocess.run(['node', HERE/'cli.mjs', 'sdk', project, tmp/'sdk'], check=True)
        phases = mixed(page, tmp/'sdk', output)
        data = dict(project=hashlib.sha256(project.read_bytes()).hexdigest(), chrome=browser.version,
                    adapter=device, frames=300, worst=worst, mixed=phases)
        (output/'summary.json').write_text(json.dumps(data, indent=2), encoding='utf8')
        print('300 帧峰值及帧号', worst, '四相位最大平均误差', max(x['mae'] for x in phases))
        validate({k:v[0] for k, v in worst.items()})
        for row in phases:
            validate(row)


if __name__ == '__main__':
    run(*(Path(arg).resolve() for arg in sys.argv[1:]))
