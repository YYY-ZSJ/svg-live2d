"""在真实播放器里检查印花袖片折返时的接缝透明度及局部底衬范围。"""
import argparse
import json
from pathlib import Path
import subprocess
import numpy as np
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, pack
from test_export_media import difference, pixels, truth_page

ART = HERE / 'examples/sewn-elbow'
CROP = json.loads((ART / 'review.json').read_bytes())['region']
PROBE = """async t=>{
  const {posedSurfacePoint:q}=await import('studio/exposure-mesh.mjs');
  const {meshes,folded}=renderTruth(t).modeling;
  if(Object.keys(folded).length)throw Error('实际网格翻折 '+t);
  const pair=y=>{
    const a=q(meshes.upper.surfaceMap,[120,y]),b=q(meshes.fore.surfaceMap,[0,y]);
    return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])];
  };
  // 透明采样避开外边界，几何量测必须包含两侧材料的全部共边站点。
  const seam=Array.from({length:13},(_,i)=>pair(-18+i*3));
  const edge=[...meshes.upper.surfaceMap.source.filter(p=>p[0]===120),
    ...meshes.fore.surfaceMap.source.filter(p=>p[0]===0)];
  const gap=Math.max(...edge.map(p=>pair(p[1])[2]));
  return {seam,gap,upper:meshes.upper.rendering,fore:meshes.fore.rendering};
}"""


def apply(src, name, folder, alias=None):
    dest = folder / ((alias or name) + '.svgrig.json')
    body = (ART / (name + '.json')).read_text('utf8').strip()
    stdout = subprocess.check_output(['node', str(HERE / 'cli.mjs'), 'ai', str(src), 'do',
                                      body, '--out', str(dest), '--brief'])
    receipt = json.loads(stdout)
    assert receipt['ok']
    return dest, dict(request=len(body.encode()), receipt=len(stdout), commands=receipt['commands'])


def strip(size, line):
    # 两片袖面缝线中点两侧各 1.5 个设备像素。线端离实际轮廓 4 个原画单位。
    yy, xx = np.mgrid[:size[1], :size[0]]
    mask = np.zeros_like(xx, dtype=bool)
    for a, b in zip(line, line[1:]):
        dx, dy = b - a
        r, s = xx + .5 - a[0], yy + .5 - a[1]
        f = np.clip((dx * r + dy * s) / (dx * dx + dy * dy), 0, 1)
        mask |= (r - f * dx)**2 + (s - f * dy)**2 < 1.5**2
    return mask


def capture(browser, folder, stage, source, cache):
    html = folder / 'view.html'
    pack(source, html)
    rows = []
    for scale, times in [(1, [i / 30 for i in range(121)]), (4, [0, 1 / 3, .5, 1, 2.34, 3, 4])]:
        size = [v * scale for v in CROP[2:]]
        page = truth_page(browser, html, size, CROP, geometry=True)
        for t in times:
            result = page.evaluate(PROBE, t)
            assert all(result[k]['method'] in ('bezier-paths', 'source-affine') for k in ('upper', 'fore'))
            png = page.screenshot(omit_background=True)
            if t == 0:
                rest = png
            if t == 4:
                assert np.array_equal(pixels(rest), pixels(png))
            if scale == 4 and t == 1:
                (folder / (stage + '-elbow.png')).write_bytes(png)
            coords = np.array(result.pop('seam'))
            line = (coords[:, :2] - CROP[:2]) * scale
            mask = strip(size, line)
            rgba = pixels(png)
            alpha = rgba[..., 3]
            values = alpha[mask]
            assert values.size
            item = dict(t=t, scale=scale, count=len(values), clear=int((values == 0).sum()),
                        partial=int(((values > 0) & (values < 255)).sum()),
                        minAlpha=int(values.min()), bandGap=float(coords[:, 2].max()), **result)
            if stage in ('answer', 'repair'):
                cache[stage, scale, t] = png
            if stage == 'repair':
                prior = pixels(cache['answer', scale, t])
                added = (prior[..., 3] == 0) & (alpha > 0)
                item['freshOutside'] = int((added & ~mask).sum())
                item['removed'] = int((prior[..., 3] > alpha).sum())
                opaque = prior[..., 3] == 255
                item['opaqueRGB'] = int(np.abs(prior[opaque, :3] - rgba[opaque, :3]).max())
            if stage in ('migrate', 'control'):
                origin = 'repair' if stage == 'migrate' else 'answer'
                item['vsOriginal'] = difference(pixels(cache.pop((origin, scale, t))), rgba)
            rows.append(item)
        page.close()
    (folder / (stage + '-frames.json')).write_text(json.dumps(rows, ensure_ascii=False), 'utf8')
    return rows


def summary(rows):
    migration = [r['vsOriginal'] for r in rows if 'vsOriginal' in r]
    return dict(samples=len(rows), gap=max(r['gap'] for r in rows), pixels=sum(r['count'] for r in rows),
                clear=sum(r['clear'] for r in rows), partial=sum(r['partial'] for r in rows),
                minAlpha=min(r['minAlpha'] for r in rows),
                bandGap=max(r['bandGap'] for r in rows),
                opaqueRGB=max(r.get('opaqueRGB', 0) for r in rows),
                freshOutside=sum(r.get('freshOutside', 0) for r in rows),
                removed=sum(r.get('removed', 0) for r in rows),
                **({'migratedPeak': max(d['max'] for d in migration),
                    'migratedOver8': sum(d['over8'] for d in migration)} if migration else {}))


def run(out):
    stages = {'start': ART / 'start.svgrig.json'}
    costs = {}
    for name in ['answer', 'repair', 'migrate']:
        stages[name], costs[name] = apply(list(stages.values())[-1], name, out)
    # 同一接合工程直接迁移，隔离底衬原生描边的采样差异。
    stages['control'], costs['control'] = apply(stages['answer'], 'migrate', out, 'control')
    table, cache = {}, {}
    with sync_playwright() as api, browser_for(api) as browser:
        for stage, path in stages.items():
            rows = capture(browser, out, stage, path, cache)
            data = {k: summary([r for r in rows if r['scale'] == k]) for k in [1, 4]}
            print(stage, data, flush=True)
            table[stage] = data
    (out / 'seam.json').write_text(json.dumps(dict(costs=costs, results=table), indent=2) + '\n', 'utf8', newline='\n')
    for k in [1, 4]:
        assert table['start'][k]['clear'] > 0 and table['start'][k]['gap'] > 10
        assert table['answer'][k]['partial'] > 0 and table['answer'][k]['clear'] == 0
        assert table['repair'][k]['freshOutside'] == table['repair'][k]['removed'] == 0
        assert table['repair'][k]['opaqueRGB'] <= 1
        assert all(table[s][k]['gap'] < 1e-6 for s in ('answer', 'repair', 'migrate'))
        assert all(table[s][k]['minAlpha'] == 255 for s in ('repair', 'migrate'))
        assert table['migrate'][k]['migratedOver8'] == 0
        assert table['control'][k]['migratedPeak'] == 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    out = parser.parse_args().output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    run(out)
