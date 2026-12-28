"""按画稿坐标直接算预乘像素，分别核对近边、内部、镂空、交叠和从框外滑入的素材。"""
import numpy as np


def checker(frame):
    measured = []

    def check(part, margin, alpha, rgb, split=None):
        # At the contour a filtered sample mixes neighbours. Limit the support
        # of that blend and compare integrated opacity across both sides.
        actual = part[:, :, 3]
        expected = np.where(margin > 0, alpha, 0)
        valid = np.abs(margin) > 1
        err = np.max(np.abs(actual[valid]-expected[valid]))
        area = abs(actual.sum()-expected.sum())/max(255, expected.sum())
        assert err <= 3 and area < .015, (frame, '覆盖', err, area)
        if split is not None:
            valid &= np.abs(split) > 1
        for i, channel in enumerate(rgb):
            diff = np.abs(part[:, :, i]-expected*channel)
            err = max(err, diff[valid].max())
        assert err <= 4, (frame, '预乘颜色', err)
        measured.append([float(err), float(area)])

    return check, measured


def window_pixels(frame, px):
    t = [0, .25, .5, .75, 1, .625, 0][frame]
    slide = t*t*(3-2*t)
    assert px.shape == (540, 960, 4)
    row, col = np.ogrid[:300, :480]
    x, ys = (col+.5)/3, (row+.5)/3
    y = ys[:270]
    check, measured = checker(frame)

    u, v = 84+11*slide-x, y-48-6*slide
    margin = np.minimum(np.minimum(50-abs(u), 24-abs(v)), np.maximum(abs(u)-8, abs(v)-7))
    alpha = 255*.8*(.5+.5*slide)*(.6+.008*u)
    red = np.minimum(u+28+20*slide, 42-20*slide-u)
    check(px[:270, :480], margin, alpha, (red>0, 0, red<0), red)

    a = np.deg2rad(24*slide)
    u = np.cos(a)*(x-74)+np.sin(a)*(ys-48)
    v = -np.sin(a)*(x-74)+np.cos(a)*(ys-48)
    margin = np.minimum(np.minimum(46-abs(u), 28-abs(v)), np.hypot(u-6, v)-13)
    yellow = 35-abs(u-28*slide)
    check(px[:300, 480:], margin, 255*.75, (yellow>0, 1, 0), yellow)

    u, v = x-90-35*slide, y-42-slide
    beam = np.minimum(u+70-73*slide, 73*slide-37-u)
    check(px[270:, :480], np.minimum(beam, 23-np.hypot(u, v)), 255, (1, .6, 0))
    assert not px[300:, 480:].any(), '空裁剪区显示了其他图层或实例的像素'
    return measured

def warped_pixels(frame, px):
    t = [0, .25, .5, .75, 1, .625, 0][frame]
    motion = t*t*(3-2*t)
    check, measured = checker(frame)
    row, col = np.ogrid[:540, :480]
    x, y = (col+.5)/3, (row+.5)/3
    u = x - 20*motion*(1-abs(y-90)/70)
    edge = np.minimum(33-abs(u-73), 45-abs(y-90))
    stripe = 11-abs(u-59-32*motion)
    check(px[:, :480], edge, 204, (stripe<0, 0, stripe>0), stripe)
    u, length = x-20, 80+40*motion
    edge = np.minimum(np.minimum(u-.25*length, .85*length-u), 42-abs(y-90))
    # The fixed paint itself has a discontinuity. Check its centre independently
    # from the moving contours and retain every pixel in the area integral.
    a = px[270, 480:, 3]
    if .85*length > 62:
        assert np.all(np.diff(a[235:245]) >= 0) and abs(a[237:243].sum()-3*(119+255)) <= 4
    check(px[:, 480:], np.minimum(edge, abs(u-60)), np.where(u<60,119,255), (0, 1, 0))
    return measured

def eye_pixels(frame, images):
    # The iris and its highlight have distinct colors. Count them separately,
    # so a transparent or mirrored eye cannot pass a whole-frame average.
    for side, section in enumerate((slice(0, 480), slice(480, 960))):
        closed = (4 <= frame <= 8) if side == 0 else (8 <= frame <= 12)
        centres = []
        for image in images:
            r, g, b, alpha = image[:, section].transpose(2, 0, 1)
            ink = (b-r > 47) & (b-g > 17) & (alpha > 100)
            glint = (r-g > 69) & (g-b > 22) & (alpha > 100)
            if closed:
                assert not ink.any() and not glint.any(), (frame, side, '闭眼漏色')
            elif frame in (0, 4, 12, 16):
                assert ink.sum() > 9000 and glint.sum() > 570, (frame, side, '睁眼缺层')
                centres.append(np.argwhere(ink).mean(axis=0))
        if centres:
            assert np.linalg.norm(centres[0]-centres[1]) < 1, (frame, side, centres)
