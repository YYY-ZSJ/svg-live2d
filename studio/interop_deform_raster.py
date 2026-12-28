"""Software pixel reference for one small, convex clipped 4.2 test scene."""
import numpy as np
from PIL import Image

WIDTH, HEIGHT, ZOOM = 180, 140, 2
TIMES = [0, .125, .222, .25, .375, .4, .5, .625, .685, .87499994, .875, .99999994, 1]
GROUPS = [(motion, skin) for motion in ['swing','ripple'] for skin in ['default','special','jade']]


def make_atlas(root):
    page = np.zeros((112, 288, 4), np.uint8)
    atlas = ['page.png', 'size: 288,112', 'filter: Linear,Linear', 'pma: false']
    colors = [(38, 101, 165), (215, 124, 35), (27, 145, 111)]
    originals = {}
    for turn, (name, x0, n) in enumerate([('blue', 12, 1), ('gold', 62, 2), ('jade', 236, 1)], 1):
        w, h = 80*n-8, 40*n-7
        y, x = (np.indices((h, w))+.5)/n
        tile = np.empty((h, w, 4), np.uint8)
        tile[:] = (*colors[turn-1], 255)
        tile[x < 12, :3] = [35, 49, 82]
        tile[(x > 16) & (x < 41) & (y < 13), :3] = [243, 209, 134]
        tile[(x-50)**2+(y-17)**2 < 50, :3] = [255, 237, 185]
        tile[(x-50)**2+(y-17)**2 < 12] = 0
        tile[(x > 54) & (y > 18), 3] = 132
        tile[(x < 8) & (x+y < 8)] = 0
        turned = np.rot90(tile, turn)
        y0 = 15
        sh, sw = turned.shape[:2]
        page[y0:y0+sh, x0:x0+sw] = turned
        atlas.extend([name, f'bounds: {x0},{y0},{w},{h}', f'rotate: {90*turn}',
                      f'offsets: 3,3,{80*n},{40*n}'])
        originals[name] = np.pad(tile, ((4, 3), (3, 5), (0, 0)))
    Image.fromarray(page).save(root/'page.png')
    path = root/'cuff.atlas'
    path.write_text('\n'.join(atlas)+'\n', encoding='utf8')
    return path, page, originals


def premultiplied(pixels):
    values = pixels.astype(np.float32)
    values[:, :, :3] *= values[:, :, 3:]/255
    return values


def raster(draw, page):
    # Independent bilinear reference in premultiplied RGBA. Sample pixel
    # centers and hard coverage here, keeping boundary errors separate.
    vertices, triangles = draw
    values = np.zeros((HEIGHT*ZOOM, WIDTH*ZOOM, 4), np.float32)
    src = np.asarray(vertices)
    h, w = page.shape[:2]
    for face in np.asarray(triangles).reshape(-1, 3):
        v = src[face]
        p = v[:, :2]*ZOOM
        a, b = p[1:]-p[0]
        det = a[0]*b[1]-a[1]*b[0]
        if abs(det) < 1e-10:
            continue
        lo = np.maximum(0, np.floor(p.min(axis=0)).astype(int))
        hi = np.minimum(values.shape[1::-1], np.ceil(p.max(axis=0)).astype(int))
        iy, ix = np.mgrid[lo[1]:hi[1],lo[0]:hi[0]]
        dx, dy = ix+.5-p[0, 0], iy+.5-p[0, 1]
        s, t = (dx*b[1]-dy*b[0])/det, (a[0]*dy-a[1]*dx)/det
        active = (s>=-1e-8) & (t>=-1e-8) & (s+t<=1+1e-8)
        col, row = ix[active], iy[active]
        edge1, edge2 = v[1:, 2:]-v[0, 2:]
        uv = v[0, 2:]+s[active, None]*edge1+t[active, None]*edge2
        u, v = (uv*[w,h]-.5).T
        x, y = np.floor(u).astype(int), np.floor(v).astype(int)
        du, dv = (u-x)[:, None], (v-y)[:, None]
        x0, x1 = x.clip(0,w-1), (x+1).clip(0,w-1)
        y0, y1 = y.clip(0,h-1), (y+1).clip(0,h-1)
        top = page[y0,x0]*(1-du)+page[y0,x1]*du
        bottom = page[y1,x0]*(1-du)+page[y1,x1]*du
        values[row,col] = top*(1-dv)+bottom*dv
    return values


def coverage(window):
    # The five-sided test aperture is convex. Compute inside/outside
    # distances independently from the clipping tessellation.
    polygon = np.array(window).reshape(-1, 2)*ZOOM
    diff = np.roll(polygon, -1, axis=0)-polygon
    norm = np.hypot(diff[:,0], diff[:,1])
    x0, y0 = polygon.T
    a, b = -diff[:,1]/norm, diff[:,0]/norm
    c = -a*x0-b*y0
    assert np.min(a[:,None]*x0+b[:,None]*y0+c[:,None]) > -1e-5
    y, x = np.ogrid[:HEIGHT*ZOOM, :WIDTH*ZOOM]
    dist = np.minimum.reduce([u*(x+.5)+v*(y+.5)+w for u,v,w in zip(a,b,c)])
    edge = np.abs(dist)<1
    py, px = np.where(edge)
    n = 8
    sy, sx = (np.indices((n,n)).reshape(2,-1)+.5)/n
    hits = np.ones((len(px),n*n), bool)
    for u,v,w in zip(a,b,c):
        hits &= u*(px[:,None]+sx)+v*(py[:,None]+sy)+w >= 0
    alpha = (dist>=0).astype(np.float32)
    alpha[edge] = hits.mean(axis=1)
    return alpha,dist


def metrics(a, b):
    diff = np.abs(a-b)
    both = (a[:,:,3]>0)|(b[:,:,3]>0)
    return dict(peak=float(np.max(diff)), over16=int(np.count_nonzero(diff.max(axis=-1)>16)),
                mean=float(diff[both].mean()), alphaRel=float(abs(a[:,:,3].sum()-b[:,:,3].sum())/b[:,:,3].sum()))


def proof_row(frame, page, initial, ink, visible, reopened):
    # Each column uses actual premultiplied values. The final column
    # amplifies the largest of all four channel differences eightfold.
    bare = raster(frame['bare'], page)
    clipped = raster(frame['clipped'], page)
    alpha = coverage(frame['window'])[0]
    expected = bare*alpha[:,:,None]
    error = np.max(np.abs(expected-visible), axis=2)[:,:,None]
    def paper(raw):
        return raw[:,:,:3]+(1-raw[:,:,3:]/255)*[26,33,45]
    strip = [paper(initial), paper(ink), paper(visible), paper(clipped), paper(expected), paper(reopened), error*[8,4,8]]
    cropped = [a[55:206,82:286].clip(0,255).astype(np.uint8) for a in strip]
    for panel in cropped:
        panel[:, :2] = 0
        panel[:2] = 0
    return np.hstack(cropped)


def measure(ink, visible, bare, hard, alpha, distance):
    assert 1000*255 < visible[:,:,3].sum() < ink[:,:,3].sum()
    outer = distance <= -1
    inner = distance >= 1
    fraction = alpha[:,:,None]
    values = {
        'leak': visible[outer,3].max(),
        'inside': np.abs(visible-ink)[inner].max(),
        'interior': np.abs(visible-hard)[inner].max(),
        'maskError': np.abs(visible-ink*fraction).max(),
    }
    comparisons = [('bare', ink, bare), ('hard', visible, hard), ('area8', visible, bare*fraction)]
    for mode, actual, expected in comparisons:
        for field, value in metrics(actual, expected).items():
            values[mode+'.'+field] = value
    return values
