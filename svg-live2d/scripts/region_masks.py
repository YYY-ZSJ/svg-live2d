"""Whole-shape part masks for occlusion_maps.py, from a colored region map or from rough polygons.

Usage:
  python region_masks.py <original.png> <parts_dir> --map <region_map.png> [--names a,b,c] [--colors #hex,#hex,...]
  python region_masks.py <original.png> <parts_dir> --polygons <parts.json>
  common options:
    --fix  N:x0,y0,x1,y1    part N (1-based) came out empty/wrong (e.g. the mouth hidden under a number circle):
                            re-cut it from the ORIGINAL inside that box (pixels that differ from the skin/base color). Repeatable.
    --nohull N,N            parts whose hidden area should NOT be guessed with a convex hull (V-sign hands, two-piece ribbons...).
    --up N:px               also extend part N upward by px before the hull (thigh under the skirt, forehead under bangs). Repeatable.
    --preview out.png       save a flat color preview of the visible regions.

Region map: one flat color per part, back-to-front numbering. If it is wider than the original it is assumed to carry
the legend that occlusion_maps.py draws (swatches at x=W+16..44, y=84+34*i); colors are read from it. Otherwise pass --colors.
Pixels darkened by line art keep their hue, so lines inside a region are fine; white number circles are filled from neighbours.

Polygons JSON: {"01_后发与马尾": [[x,y], ...], "02_后腿与鞋": [[[x,y],...], [[x,y],...]], ...}
(a part may have several polygons; key order = back-to-front). Draw the WHOLE part, hidden area included; no hull is added.

Hidden areas (region-map mode): every part is first closed/hole-filled; parts larger than 0.5% of the image (not --nohull) also get
convex-hull(visible) ∩ (parts in front of it). Always open 3_遮挡关系图 / 4_被遮挡区域 afterwards and fix what looks wrong.
Writes <parts_dir>/NN_name.png as transparent PNGs (alpha = mask).
"""
import os, sys, json, argparse, numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('original'); ap.add_argument('parts_dir')
ap.add_argument('--map'); ap.add_argument('--polygons'); ap.add_argument('--names'); ap.add_argument('--colors')
ap.add_argument('--fix', action='append', default=[]); ap.add_argument('--nohull', default='')
ap.add_argument('--up', action='append', default=[]); ap.add_argument('--preview')
a = ap.parse_args()
orig = np.array(Image.open(a.original).convert('RGB')).astype(np.float32); H, W = orig.shape[:2]
os.makedirs(a.parts_dir, exist_ok=True)

def fill_holes(m):
    p = np.pad((m > 0).astype(np.uint8), 1); f = (1 - p).copy(); cv2.floodFill(f, None, (0, 0), 2)
    return (f[1:-1, 1:-1] != 2).astype(np.uint8)
def save(masks, names):
    for i, (m, nm) in enumerate(zip(masks, names)):
        o = np.zeros((H, W, 4), np.uint8); o[..., 3] = (m > 0) * 255
        Image.fromarray(o, 'RGBA').save(os.path.join(a.parts_dir, f'{i + 1:02d}_{nm}.png'))
    print(len(masks), 'parts ->', a.parts_dir); print('  pixels:', {nm: int((m > 0).sum()) for m, nm in zip(masks, names)})
    empty = [nm for m, nm in zip(masks, names) if (m > 0).sum() < 50]
    if empty: print('  WARNING empty parts (use --fix):', empty)

if a.polygons:
    spec = json.load(open(a.polygons, encoding='utf8')); names, masks = [], []
    for k, polys in spec.items():
        if polys and isinstance(polys[0][0], (int, float)): polys = [polys]
        m = np.zeros((H, W), np.uint8)
        for p in polys: cv2.fillPoly(m, [np.array(p, np.int32)], 1)
        names.append(k.split('_', 1)[1] if '_' in k and k.split('_', 1)[0].isdigit() else k); masks.append(m)
    save(masks, names); sys.exit()

if not a.map: sys.exit('need --map or --polygons')
rm = np.array(Image.open(a.map).convert('RGB')).astype(np.float32)
if rm.shape[0] != H: sys.exit(f'region map height {rm.shape[0]} != original {H}')
if a.colors:
    L = np.array([[int(c.strip().lstrip('#')[k:k + 2], 16) for k in (0, 2, 4)] for c in a.colors.split(',')], np.float32)
elif rm.shape[1] > W:
    L = []
    for i in range(64):
        y = 97 + 34 * i
        if y + 5 >= H: break
        c = rm[y - 4:y + 5, W + 22:W + 38].reshape(-1, 3).mean(0)
        if c.max() - c.min() < 60: break
        L.append(c)
    L = np.array(L)
    print('legend colors:', len(L))
else: sys.exit('no legend found: pass --colors')
n = len(L); names = a.names.split(',') if a.names else [f'part{i + 1}' for i in range(n)]
if len(names) != n: sys.exit(f'{len(names)} names for {n} colors')
im = rm[:, :W]
mx = im.max(2); sat = (mx - im.min(2)) / np.maximum(mx, 1)
nrm = im / np.maximum(mx, 1)[..., None]; Ln = L / L.max(1, keepdims=True)
d = ((nrm[:, :, None, :] - Ln[None, None]) ** 2).sum(-1)
ok = (sat > .35) & (mx > 70) & (d.min(2) < .06)
oh = np.stack([((d.argmin(2) == k) & ok).astype(np.float32) for k in range(n)], -1)
lab = np.where(ok, np.stack([cv2.GaussianBlur(oh[..., k], (0, 0), 3) for k in range(n)], -1).argmax(-1), -1)
for k in range(n):                                   # drop specks
    cnt, cc, st, _ = cv2.connectedComponentsWithStats((lab == k).astype(np.uint8), 8)
    for c in range(1, cnt):
        if st[c, 4] < 150: lab[cc == c] = -1
sil = fill_holes(cv2.morphologyEx((lab >= 0).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))))
K = np.ones((5, 5), np.uint8)                        # grow labels into line pixels / number circles inside the silhouette
for _ in range(80):
    miss = (lab < 0) & (sil > 0)
    if not miss.any(): break
    st = np.stack([cv2.dilate((lab == k).astype(np.uint8), K) for k in range(n)], -1)
    upd = miss & (st.max(-1) > 0); lab[upd] = st.argmax(-1)[upd]
vis = [((lab == k) & (sil > 0)).astype(np.uint8) for k in range(n)]
for f in a.fix:                                      # re-cut small parts from the original
    k, box = f.split(':'); k = int(k) - 1; x0, y0, x1, y1 = map(int, box.split(','))
    sub = orig[y0:y1, x0:x1]; base = np.median(sub.reshape(-1, 3), 0)
    m = np.zeros((H, W), np.uint8); m[y0:y1, x0:x1] = (np.abs(sub - base).sum(2) > 60)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    cnt, cc, st, _ = cv2.connectedComponentsWithStats(m)
    if cnt > 1: m = (cc == 1 + st[1:, 4].argmax()).astype(np.uint8)
    vis[k] = fill_holes(cv2.dilate(m, np.ones((3, 3), np.uint8)))
    for j in range(n):
        if j != k: vis[j] &= 1 - vis[k]
nohull = {int(x) - 1 for x in a.nohull.split(',') if x}; up = {int(u.split(':')[0]) - 1: int(u.split(':')[1]) for u in a.up}
A = []
for k in range(n):
    front = np.zeros((H, W), np.uint8)
    for j in range(k + 1, n): front |= vis[j]
    v = vis[k].copy(); area = v.sum()
    ks = 61 if area > .015 * H * W else 31
    c = fill_holes(cv2.morphologyEx(v, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks))))
    full = v | (c & front)
    if area > .005 * H * W and k not in nohull:
        s = up.get(k, 0); vv = v.copy()
        if s: sh = np.zeros_like(v); sh[:-s] = v[s:]; vv |= sh
        h = np.zeros_like(v); cv2.fillPoly(h, [cv2.convexHull(cv2.findNonZero(vv))], 1); full |= h & front
    elif k in up:
        s = up[k]; sh = np.zeros_like(v); sh[:-s] = v[s:]; full |= sh & front
    A.append(full)
save(A, names)
if a.preview:
    pv = np.full((H, W, 3), 255, np.uint8)
    for k in range(n): pv[vis[k] > 0] = L[k].astype(np.uint8)
    Image.fromarray(pv).save(a.preview)
