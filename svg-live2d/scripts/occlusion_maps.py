"""Occlusion maps for redrawing a flat character illustration as a layered SVG.

Usage:
  python occlusion_maps.py <image.png> <out_dir> [<parts_dir>]

<image.png>  the illustration (PNG, transparent background preferred).
<parts_dir>  optional: one PNG mask per part, same size as the image, named like 01_右后马尾.png, 02_左后长发.png ...
             (number = back-to-front order, text after the underscore = the part's name in the legend).
             Masks may come from anywhere (a rough hand-painted mask, image-model layers, a segmentation tool);
             only their alpha (or, if opaque, their non-white pixels) is used, and they should cover the part's WHOLE shape,
             hidden parts included, as well as one can guess.

Writes to <out_dir>:
  0_原图.png  1_线稿.png  and, with parts:  2_分区色块图.png  3_遮挡关系图.png  4_被遮挡区域.png
Without parts it writes only the line art and exits with an error: all five maps are required, so make masks with region_masks.py first.
"""
import os, sys, glob, re, shutil, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1], sys.argv[2]; parts_dir = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(out, exist_ok=True); shutil.copy(src, os.path.join(out, '0_原图.png'))
o = np.array(Image.open(src).convert('RGBA')).astype(np.float32); H, W = o.shape[:2]
rgb = o[..., :3] * (o[..., 3:] / 255.) + 255 * (1 - o[..., 3:] / 255.)
g = rgb.mean(2).astype(np.uint8)
bh = cv2.morphologyEx(g, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))).astype(np.float32)
ink = np.clip((bh - 10) / 45., 0, 1) * (o[..., 3] / 255.)
Image.fromarray((255 - ink * 255).astype(np.uint8)).save(os.path.join(out, '1_线稿.png'))
if not parts_dir:
    print('WARNING: only 0/1 written. 2_分区色块图 / 3_遮挡关系图 / 4_被遮挡区域 are REQUIRED before handing off: '
          'make part masks with region_masks.py (from a region map or polygons) and rerun with <parts_dir>.'); sys.exit(1)

files = sorted(glob.glob(os.path.join(parts_dir, '*.png')), key=lambda f: int(re.match(r'(\d+)', os.path.basename(f)).group(1)))
names = [re.sub(r'^\d+_?', '', os.path.splitext(os.path.basename(f))[0]) for f in files]
def mask(f):
    a = np.array(Image.open(f).convert('RGBA').resize((W, H))).astype(np.float32)
    if a[..., 3].min() < 250: return a[..., 3] / 255.
    g = a[..., :3].mean(2); border = np.concatenate([g[0], g[-1], g[:, 0], g[:, -1]])
    if border.mean() < 128: return (g > 127).astype(np.float32)   # white shape on black background
    return (g < 245).astype(np.float32)                          # dark/colored shape on white background
A = [mask(f) for f in files]; n = len(A)
vis = []
for i in range(n):
    v = A[i].copy()
    for j in range(i + 1, n): v *= 1 - A[j]
    vis.append(v)
cols = [np.array(cv2.cvtColor(np.uint8([[[int(((i * .61803) % 1) * 179), int((.55 + .3 * (i % 2)) * 255), 242]]]), cv2.COLOR_HSV2RGB)[0, 0], np.float32) for i in range(n)]
def font(sz, bold=False):
    if os.environ.get('SVG_LIVE2D_FONT'):
        return ImageFont.truetype(os.environ['SVG_LIVE2D_FONT'], sz)
    for f in (['C:/Windows/Fonts/msyhbd.ttc'] if bold else []) + ['C:/Windows/Fonts/msyh.ttc', '/System/Library/Fonts/PingFang.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']:
        if os.path.exists(f): return ImageFont.truetype(f, sz)
    return ImageFont.load_default()
F, f2 = font(22, True), font(20)
NOTE = {'分区色块图': ['每块颜色：该部件', '看得见的部分'], '遮挡关系图': ['实线：露在外面的边', '虚线：被前面挡住的边'], '被遮挡区域': ['彩色为推测的静态遮挡', '补画范围须经试摆确认']}
def legend(img, title):
    LW = 360; im = Image.new('RGB', (W + LW, max(H, 84 + n * 34 + 80)), (255, 255, 255)); im.paste(img, (0, 0)); d = ImageDraw.Draw(im)
    d.text((W + 16, 14), title, fill=(0, 0, 0), font=F); d.text((W + 16, 46), '编号越大越靠前（越上层）', fill=(90, 90, 90), font=f2)
    for i, nm in enumerate(names):
        y = 84 + i * 34; d.rectangle([W + 16, y, W + 44, y + 26], fill=tuple(int(c) for c in cols[i]), outline=(0, 0, 0)); d.text((W + 54, y), f'{i + 1:02d} {nm}', fill=(0, 0, 0), font=f2)
    for k, t in enumerate(NOTE[title]): d.text((W + 16, 84 + n * 34 + 14 + k * 28), t, fill=(60, 60, 60), font=f2)
    return im
def labels(img, masks):
    d = ImageDraw.Draw(img)
    for i, m in enumerate(masks):
        if m.sum() < 200: continue
        dt = cv2.distanceTransform((m > .5).astype(np.uint8), cv2.DIST_L2, 5); y, x = np.unravel_index(np.argmax(dt), dt.shape)
        d.ellipse([x - 15, y - 15, x + 15, y + 15], fill=(255, 255, 255), outline=(0, 0, 0), width=2); d.text((x, y), f'{i + 1}', fill=(0, 0, 0), font=f2, anchor='mm')
    return img
reg = np.full((H, W, 3), 255, np.float32)
for i in range(n): reg = reg * (1 - vis[i][..., None]) + cols[i] * vis[i][..., None]
reg *= 1 - ink[..., None] * .85
legend(labels(Image.fromarray(reg.astype(np.uint8)), vis), '分区色块图').save(os.path.join(out, '2_分区色块图.png'))
base = rgb * .35 + 255 * .65; img = Image.fromarray(base.astype(np.uint8)); d = ImageDraw.Draw(img)
for i in range(n):
    cs, _ = cv2.findContours((A[i] > .5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = tuple(int(v) for v in cols[i])
    for cnt in cs:
        p = cnt[:, 0, :]
        for k in range(len(p)):
            x, y = p[k]; x2, y2 = p[(k + 1) % len(p)]
            if vis[i][y, x] < .5 and (k // 6) % 2: continue      # dashed where this edge lies under something in front
            d.line([(x, y), (x2, y2)], fill=c, width=3)
legend(labels(img, [A[i] * (vis[i] > .5) for i in range(n)]), '遮挡关系图').save(os.path.join(out, '3_遮挡关系图.png'))
t = base.copy()
for i in range(n):
    hidden = A[i] - vis[i]  # A soft edge alone is not an occluder.
    t = t * (1 - .5 * hidden[..., None]) + cols[i] * .5 * hidden[..., None]
legend(Image.fromarray(t.astype(np.uint8)), '被遮挡区域').save(os.path.join(out, '4_被遮挡区域.png'))
print(n, 'parts')
