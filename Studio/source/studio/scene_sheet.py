"""Render only the requested final frames using the movie compositor."""
import base64
import io
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont

from observe import browser_for, sync_playwright
from scene_render import FRAME, open_scene_page


def make_sheet(page, frames, *, transparent=False, supersample=1):
    info = page.evaluate('sceneDesk.info()')
    if not 1 <= len(frames) <= 3 or any(not 0 <= i < info['frames'] for i in frames):
        raise ValueError('请指定影片内的 1 至 3 个帧号')
    width, height = info['width'], info['height']
    scale = min(1, 1920/len(frames)/width, 1080/height)
    w, h = max(1, round(width*scale)), max(1, round(height*scale))
    tile, gap, label = max(180, w), 10, 32
    sheet = Image.new('RGB', (gap+(tile+gap)*len(frames), h+label+gap*2), '#142234')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=15)
    for i, frame in enumerate(frames):
        encoded = page.evaluate(FRAME, [frame, transparent, not transparent, supersample])
        with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
            if image.size != (width, height):
                raise ValueError('分场校样的画幅与工程不符')
            x = gap+i*(tile+gap)
            tile_image = image.resize((w, h), Image.Resampling.LANCZOS)
            alpha = tile_image if transparent and 'A' in tile_image.getbands() else None
            sheet.paste(tile_image, (x+(tile-w)//2, gap), alpha)
            text = f"F {frame}    {frame/info['fps']:.3f} s"
            draw.text((x, h+gap+8), text, fill='#a9efd6', font=font)
    return sheet


if __name__ == '__main__':
    folder = Path(sys.argv[1]).resolve(strict=True)
    with sync_playwright() as api, browser_for(api) as browser:
        page = open_scene_page(browser, folder/'scene.html')
        args = sys.argv[2:]
        probe = json.load(sys.stdin) if args and args[-1] == '--impact' else None
        if probe:
            args.pop()
            print(json.dumps(page.evaluate('p=>sceneDesk.impact(p)', probe)))
        if args or not probe:
            opts = {k: probe[k] for k in ('transparent','supersample')} if probe else {}
            sheet = make_sheet(page, list(map(int, args)), **opts)
            with (folder/'sheet.png').open('xb') as out:
                sheet.save(out, 'PNG')
