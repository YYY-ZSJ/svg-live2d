"""对照离线合集内的三份轮廓工程。每一帧用独立 SVG 与合批绘制同一姿态。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from observe import HERE, browser_for, sync_playwright
from test_batch_browser import verify


def run(projects, out, hardware):
    spec = json.loads((HERE/'roadmap-evidence/batch-films.json').read_bytes())
    out.mkdir(parents=True)
    results = []
    with sync_playwright() as api, browser_for(api, hardware=hardware) as browser:
        probe = browser.new_page(offline=True)
        adapter = probe.evaluate("""()=>{
          const gl=document.createElement("canvas").getContext("webgl2");
          const ext=gl?.getExtension("WEBGL_debug_renderer_info");
          return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        }""")
        probe.close()
        print(browser.version, adapter, flush=True)
        for name, movie in spec['films'].items():
            model = projects/name/f'{name}.svgrig.json'
            if sha256(model.read_bytes()).hexdigest() != movie['sha256']:
                raise ValueError(f'{name} 工程与基准不同')
            subprocess.run(['node','cli.mjs','sdk',model.resolve(),(out/name).resolve()],
                           cwd=HERE, check=True, stdout=subprocess.DEVNULL)
            for count, shot in movie['shots'].items():
                times = shot['frames']
                steps = [((f-p)/movie['fps'], '') for p,f in zip([0]+times, times)]
                row = verify(browser, out/name/'index.html', name, int(count), out, movie['size'], steps=steps)
                results.append(row)
        report = dict(chrome=browser.version, hardwareRequested=hardware, adapter=adapter, samples=results)
        (out/'results.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf8')
    for row in results:
        worst = row['worst']
        assert worst['mae'] < 2 and worst['strong'] < .02 and worst['alphaStrong'] < .01, row['name']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('projects', type=Path, help='作品合集中的 projects')
    parser.add_argument('output', type=Path, help='新的对照目录')
    parser.add_argument('--hardware', action='store_true', help='允许硬件加速。实际适配器以输出为准')
    args = parser.parse_args()
    run(args.projects.resolve(), args.output.resolve(), args.hardware)
