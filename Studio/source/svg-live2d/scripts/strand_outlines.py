"""Boundary lines between hair strands, so strands lying over each other can be told apart.

Usage:
  python strand_outlines.py <in.svg> <out.svg> [--root 0.18] [--width 2.2]

Strands use a numbered suffix (e.g. tail_left_3 or back_hair_R1) with a data-spine; their base is <prefix>_base.
For every strand, the part of its silhouette outline that lies over another strand or the base of the same tail
gets one dark stroke (the strand's darkest fill colour), drawn as the strand's first child so only its outer half shows.
Not drawn: edges against the background (the drawing has them), and the first <root> of the strand's length (strands
start out of the base together there; lines would clutter). Needs Node with playwright-core to rasterise; set PLAYWRIGHT
to the path of playwright-core's index.mjs if it is not importable as 'playwright-core'.
"""
import os, re, sys, json, subprocess, tempfile, numpy as np, cv2
from pathlib import Path
from PIL import Image
a = sys.argv[1:]; src, dst = a[0], a[1]
ROOT = float(a[a.index('--root') + 1]) if '--root' in a else .18; WID = a[a.index('--width') + 1] if '--width' in a else '2.2'
s = open(src, encoding='utf-8').read(); Z = 4
vb = list(map(float, re.search(r'viewBox="([^"]+)"', s).group(1).split())); W, H = int(vb[2]), int(vb[3])
ids = re.findall(r'<g id="([\w-]+_(?:base|[A-Za-z]?\d+[a-z]?))"', s)
def group(gid):
    i = s.index(f'<g id="{gid}"'); d = 0
    for m in re.finditer(r'<g\b|</g>', s[i:]):
        d += 1 if m.group() != '</g>' else -1
        if d == 0: return s[i:i + m.end()]
head = re.sub(r'width="[^"]+" height="[^"]+"', f'width="{W * Z}" height="{H * Z}"', s[:s.index('>', s.index('<svg')) + 1], count=1)
defs = re.search(r'<defs>.*?</defs>', s, re.S); head += defs.group(0) if defs else ''
temporary = tempfile.TemporaryDirectory()
tmp = temporary.name; files = []
for gid in ids:
    f = os.path.join(tmp, gid + '.svg'); open(f, 'w', encoding='utf-8').write(head + group(gid) + '</svg>'); files.append(f)
pw = os.environ.get('PLAYWRIGHT', 'playwright-core')
if pw != 'playwright-core':
    pw = Path(pw).resolve().as_uri()
js = os.path.join(tmp, 'shot.mjs')
open(js, 'w', encoding='utf-8').write(f"""import {{ chromium }} from {json.dumps(pw)}; import fs from 'fs';
const b = await chromium.launch({{ executablePath: process.env.CHROME || undefined }}); const p = await b.newPage({{ viewport: {{ width: {W * Z}, height: {H * Z} }} }});
for (const f of {json.dumps(files)}) {{ await p.setContent('<html><body style="margin:0">' + fs.readFileSync(f, 'utf8') + '</body></html>'); await p.screenshot({{ path: f.replace('.svg', '.png'), omitBackground: true }}); }}
await b.close();""")
subprocess.run([os.environ.get('SVG_LIVE2D_NODE', 'node'), js], check=True)
A = {g: (np.array(Image.open(os.path.join(tmp, g + '.png')))[..., 3] > 128).astype(np.uint8) for g in ids}
def lum(h): v = int(h[1:], 16); return ((v >> 16) + ((v >> 8) & 255) + (v & 255)) / 3
def spine(gid):
    tag = s[s.index(f'<g id="{gid}"'):]; tag = tag[:tag.index('>')]
    m = re.search(r'data-spine="([^"]+)"', tag)
    if not m: return None, None
    sp = np.array([list(map(float, p.split(','))) for p in m.group(1).split()]) * Z
    cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(sp, axis=0).T))]); return sp, cum / cum[-1]
def u_of(pts, sp, cu):
    best = np.full(len(pts), 1e18); ub = np.zeros(len(pts))
    for i in range(1, len(sp)):
        p0, d = sp[i - 1], sp[i] - sp[i - 1]; v = np.clip(((pts - p0) @ d) / ((d * d).sum() or 1), 0, 1); q = p0 + v[:, None] * d; dist = ((q - pts) ** 2).sum(1)
        m = dist < best; best[m] = dist[m]; ub[m] = cu[i - 1] + v[m] * (cu[i] - cu[i - 1])
    return ub
for gid in ids:
    if gid.endswith('_base'): continue
    tail = gid.rsplit('_', 1)[0]; others = np.zeros_like(A[gid])
    for o in ids:
        if o.rsplit('_', 1)[0] == tail and o != gid: others |= A[o]
    others = cv2.dilate(others, np.ones((9, 9), np.uint8)); sp, cu = spine(gid)
    cs, _ = cv2.findContours((cv2.GaussianBlur(A[gid] * 255, (0, 0), 2) > 128).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); d = ''
    for c in cs:
        if cv2.contourArea(c) < 400: continue
        c = c[:, 0, :]; keep = others[c[:, 1], c[:, 0]] > 0
        if sp is not None: keep &= u_of(c.astype(float), sp, cu) > ROOT
        n = len(c)
        if keep.all():
            q = cv2.approxPolyDP(c.reshape(-1, 1, 2), 2.0, True)[:, 0, :] / Z; d += 'M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in q) + 'Z'; continue
        if not keep.any(): continue
        st = int(np.argmin(keep)); c = np.roll(c, -st, 0); keep = np.roll(keep, -st); i = 0
        while i < n:
            if not keep[i]: i += 1; continue
            j = i
            while j < n and keep[j]: j += 1
            if j - i > 40: q = cv2.approxPolyDP(c[i:j].reshape(-1, 1, 2), 2.0, False)[:, 0, :] / Z; d += 'M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in q)
            i = j
    if not d: continue
    i = s.index(f'<g id="{gid}"'); j = s.index('>', i) + 1; body = group(gid)
    darks = [f for f in re.findall(r'fill="(#[0-9a-fA-F]{6})"', body) if lum(f) < 140]
    col = min(darks, key=lum) if darks else '#695d69'
    s = s[:j] + f'\n    <path class="strand-outline" fill="none" stroke="{col}" stroke-width="{WID}" stroke-linejoin="round" stroke-linecap="round" d="{d}"/>' + s[j:]
    print(gid, 'outline', len(d))
open(dst, 'w', encoding='utf-8').write(s)
temporary.cleanup()
