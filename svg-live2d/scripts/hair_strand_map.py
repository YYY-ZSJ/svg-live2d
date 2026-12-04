"""Hair strand map (5_发缕分层图): split each hair part into a root base + one strand per tip, colored and numbered.

Usage:
  python hair_strand_map.py <original.png> <parts_dir> <strands.json> <out.png> [--masks <dir>]

<parts_dir>    the whole-shape part masks used for occlusion_maps.py (NN_name.png, alpha = mask).
<strands.json> {"groups": [
                  {"part": 1, "id": "back_hair", "base": [[x,y], ...],          # root/scalp area, where strands merge
                   "tips": {"L1": [x,y], "L2": [x,y], ...},                   # one point at the END of every independent strand
                   "notes": {"L1": "画面左侧、绕到手背后的粉色发梢"}},         # optional, shown in the legend
                  {"part": 9, "id": "bangs", ...}]}
Each visible hair pixel goes to the nearest seed measured INSIDE the hair (geodesic), so strands split along the hair, not
straight lines. It is only a guide; the other AI follows the real strand edges in the original.
Points are snapped to the nearest pixel of that part. Look at the result: if one strand swallows its neighbour, add a tip
or move a base point. --masks also writes one mask per strand (for later steps).
"""
import os, sys, json, argparse, glob, re, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser(); ap.add_argument('original'); ap.add_argument('parts_dir'); ap.add_argument('spec'); ap.add_argument('out')
ap.add_argument('--masks'); a = ap.parse_args()
orig = np.array(Image.open(a.original).convert('RGB')).astype(np.float32); H, W = orig.shape[:2]
files = sorted(glob.glob(os.path.join(a.parts_dir, '*.png')), key=lambda f: int(re.match(r'(\d+)', os.path.basename(f)).group(1)))
A = {int(re.match(r'(\d+)', os.path.basename(f)).group(1)): (np.array(Image.open(f).convert('RGBA').resize((W, H)))[..., 3] > 127).astype(np.uint8) for f in files}
spec = json.load(open(a.spec, encoding='utf8'))
def font(sz, bold=False):
    if os.environ.get('SVG_LIVE2D_FONT'):
        return ImageFont.truetype(os.environ['SVG_LIVE2D_FONT'], sz)
    for f in (['C:/Windows/Fonts/msyhbd.ttc'] if bold else []) + ['C:/Windows/Fonts/msyh.ttc', '/System/Library/Fonts/PingFang.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']:
        if os.path.exists(f): return ImageFont.truetype(f, sz)
    return ImageFont.load_default()
F, f2, f3 = font(22, True), font(20), font(16)

def geodesic_labels(mask, seeds):
    """seeds: list of (label, [(x,y),...]); returns int map (-1 outside)."""
    ys, xs = np.nonzero(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    m = mask[y0:y1, x0:x1]; lab = np.full(m.shape, -1, np.int32)
    for k, pts in seeds:
        for (x, y) in pts:
            py, px = np.nonzero(m); i = np.argmin((px - (x - x0)) ** 2 + (py - (y - y0)) ** 2)
            cv2.circle(lab, (int(px[i]), int(py[i])), 3, int(k), -1)
    lab[m == 0] = -1; K = np.ones((3, 3), np.uint8); n = max(k for k, _ in seeds) + 1
    while True:
        miss = (lab < 0) & (m > 0)
        if not miss.any(): break
        grown = np.full(m.shape, -1, np.int32)
        for k in range(n):
            d = cv2.dilate((lab == k).astype(np.uint8), K) > 0; grown[d & (grown < 0)] = k
        upd = miss & (grown >= 0)
        if not upd.any():                            # pieces cut off by something in front (ribbon, hand):
            reach = lab.copy()                       # give them to the nearest strand in straight-line distance
            while ((reach < 0) & (m > 0)).any():
                for k in range(n):
                    d = cv2.dilate((reach == k).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0; reach[d & (reach < 0)] = k
            hole = (lab < 0) & (m > 0); lab[hole] = reach[hole]
            break
        lab[upd] = grown[upd]
    out = np.full((H, W), -1, np.int32); out[y0:y1, x0:x1] = lab; return out

img = orig * .35 + 255 * .65; legend = []; ci = 0; labels_draw = []
if a.masks: os.makedirs(a.masks, exist_ok=True)
for g in spec['groups']:
    p = g['part']; vis = A[p].copy()
    for q in A:
        if q > p: vis &= 1 - A[q]
    tips = list(g['tips'].items()); seeds = [(0, g.get('base', []))] + [(i + 1, [pt]) for i, (_, pt) in enumerate(tips)]
    if not g.get('base'): seeds = seeds[1:]
    lab = geodesic_labels(vis, seeds)
    names = [(f"{g['id']}_base", '底座（发根汇合处，不单独飘）')] + [(f"{g['id']}_{t}", g.get('notes', {}).get(t, '')) for t, _ in tips]
    for k, (nm, note) in enumerate(names):
        r = lab == k
        if not r.any(): continue
        if k == 0: col = np.array([150, 150, 150], np.float32)
        else:
            col = np.array(cv2.cvtColor(np.uint8([[[int(((ci * .61803) % 1) * 179), 200, 235]]]), cv2.COLOR_HSV2RGB)[0, 0], np.float32); ci += 1
        img[r] = img[r] * .35 + col * .65
        edge = cv2.morphologyEx(r.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0; img[edge] = col * .6
        legend.append((tuple(int(c) for c in col), nm, note))
        if a.masks:
            o = np.zeros((H, W, 4), np.uint8); o[..., 3] = r * 255; Image.fromarray(o, 'RGBA').save(os.path.join(a.masks, nm + '.png'))
        if k > 0: labels_draw.append((tips[k - 1][1], tips[k - 1][0]))
im = Image.fromarray(img.astype(np.uint8)); d = ImageDraw.Draw(im)
for (x, y), t in labels_draw:
    d.ellipse([x - 17, y - 17, x + 17, y + 17], fill=(255, 255, 255), outline=(0, 0, 0), width=2); d.text((x, y), t, fill=(0, 0, 0), font=f3, anchor='mm')
LW = 420; lines = 84 + len(legend) * 30 + 120
canvas = Image.new('RGB', (W + LW, max(H, lines)), (255, 255, 255)); canvas.paste(im, (0, 0)); d = ImageDraw.Draw(canvas)
d.text((W + 16, 14), '发缕分层图', fill=(0, 0, 0), font=F); d.text((W + 16, 46), '圆圈 = 发梢；每种颜色拆成一缕', fill=(90, 90, 90), font=f2)
for i, (col, nm, note) in enumerate(legend):
    y = 84 + i * 30; d.rectangle([W + 16, y, W + 40, y + 22], fill=col, outline=(0, 0, 0)); d.text((W + 48, y), nm, fill=(0, 0, 0), font=f3)
    if note: d.text((W + 48 + 8 * len(nm) + 40, y), note[:16], fill=(90, 90, 90), font=f3)
y = 84 + len(legend) * 30 + 14
for t in ['灰色：发根底座', '分界是按发梢估算的示意，', '实际以原画的发缕边缘为准']: d.text((W + 16, y), t, fill=(60, 60, 60), font=f2); y += 28
canvas.save(a.out); print(len(legend), 'regions ->', a.out)
