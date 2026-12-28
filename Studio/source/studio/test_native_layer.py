"""用整组原生采样逐像素核对局部采样的一个图层。只读输入工程。"""
import argparse
import json
from pathlib import Path
import tempfile
import numpy as np
from playwright.sync_api import sync_playwright
from observe import browser_for, pack
from test_curve_sheet_coverage import hide_layers
from test_export_media import difference, pixels, truth_page
from test_visible_ink_motion import group_with_id


def native_layer(browser, tmp, model, target, line, sizes, times, hidden=()):
    """仅显示待查原件。实测在挂载后隔离，确保混合绘制仍在工作。"""
    group = group_with_id(model['source']['svg'], target)
    assert group[0] == 'g' and group_with_id(group, line) is not None
    hide_layers(model['source']['svg'], set(hidden))
    rig = model['rig']
    skin = next(r for r in [*rig.get('meshLinks', []), *rig.get('skins', [])] if r['target'] == target)
    pages = {}
    for method in ('path', 'sample'):
        skin['render'] = method
        if method == 'sample':
            # 这里的参照件仅有这个图层，所有三角都用 SVG 原生采样。
            keep = [n for n in group[2:] if group_with_id(n, line) is not None]
            # 部件目录仍引用的 ID 留在参照副本中，放在网格外避免每片实例化整组。
            model['source']['svg'].append(['g', {'display': 'none'}, *(n for n in group[2:] if n not in keep)])
            group[2:] = keep
        source = tmp / (method + '-layer.json')
        source.write_text(json.dumps(model), 'utf8')
        pages[method] = source.with_suffix('.html')
        pack(source, pages[method])
    rows = []
    for size in sizes:
        poses = {}
        for method, html in pages.items():
            page = truth_page(browser, html, size)
            page.evaluate("""([target,line])=>{
              const group=document.querySelector('svg').getElementById(target);
              for(const p of group.querySelectorAll('path,rect,circle,ellipse,polygon,polyline'))
                if(p.id!==line)p.setAttribute('display','none');
            }""", [target, line])
            for t in times:
                info = page.evaluate("""([target,t])=>renderTruth(t).modeling.meshes[target].rendering""", [target, t])
                image = pixels(page.screenshot(omit_background=True))
                if method == 'path':
                    assert info['method'] == 'bezier-paths' and info['nativePaths'] == 1, info
                    poses[t] = (image, info)
                    continue
                actual, rendering = poses.pop(t)
                measured = difference(actual, image)
                alpha = int(np.abs(actual[..., 3] - image[..., 3]).max())
                visible = int((image[..., 3] > 0).sum())
                row = dict(size=size, time=t, visible=visible, maxAlpha=alpha,
                           vsNative=measured, rendering=rendering)
                assert visible and measured['max'] == 0 and alpha == 0, row
                rows.append(row)
            page.close()
    return rows


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('source', type=Path)
    ap.add_argument('target')
    ap.add_argument('line')
    ap.add_argument('output', type=Path)
    ap.add_argument('--times', nargs='+', type=float, required=True)
    ap.add_argument('--hide', nargs='*', default=[])
    args = ap.parse_args()
    model = json.loads(args.source.read_bytes())
    sizes = [[round(v * k) for v in model['view'][2:]] for k in (.5, 1, 2)]
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
        data = native_layer(browser, Path(folder), model, args.target, args.line, sizes, args.times, args.hide)
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', 'utf8', newline='\n')
    print(json.dumps({'frames': len(data), 'maxPremultipliedRGBA': max(r['vsNative']['max'] for r in data)}))
