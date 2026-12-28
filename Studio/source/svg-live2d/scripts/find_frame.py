"""Find where a user's screenshot crop comes from in a rendered video: frame number and position.

Usage:
  python find_frame.py <screenshot.png> <video.mp4> [--fps 30]

The screenshot must be a crop of the video at its real size (crops from a full-screen player are usually 1:1 at 1920x1080).
Prints the three best matches: score, frame, time in seconds, and the crop's top-left in the video frame.
Use it before changing anything: confirm which part and which moment the user means.
"""
import sys, cv2, numpy as np
shot, video = sys.argv[1], sys.argv[2]; fps = float(sys.argv[sys.argv.index('--fps') + 1]) if '--fps' in sys.argv else 30
image = cv2.imdecode(np.fromfile(shot, dtype=np.uint8), cv2.IMREAD_COLOR)
if image is None:
    sys.exit(f'无法读取截图 {shot}')
tpl = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
cap = cv2.VideoCapture(video); res = []; n = 0
if not cap.isOpened():
    sys.exit(f'无法打开视频 {video}')
while True:
    ok, f = cap.read()
    if not ok: break
    r = cv2.matchTemplate(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), tpl, cv2.TM_CCOEFF_NORMED); _, mv, _, ml = cv2.minMaxLoc(r); res.append((mv, n, ml)); n += 1
res.sort(reverse=True)
for mv, n, ml in res[:3]: print(f'score {mv:.4f}  frame {n}  t={n / fps:.2f}s  at x={ml[0]} y={ml[1]}')
