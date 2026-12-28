"""绘制透明名条。优先使用指定库中的整套精灵，缺省使用原创几何样式。"""

import subprocess
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT, FPS = 1600, 220, 60
RESAMPLE = Image.Resampling.LANCZOS
LIMITS = {"level": 13, "rank": 13, "link": 6}


def find_font(spec):
    if spec.get("font"):
        path = Path(spec["font"])
        if not path.is_file():
            raise ValueError(f"找不到字体 {path}")
        return path
    parents = Path(__file__).resolve().parents
    if len(parents) > 4 and parents[2].name == "source":
        font = parents[4] / "runtime/fonts/NotoSansCJKsc-Regular.otf"
        if font.is_file():
            return font
    for path in (
        "C:/Windows/Fonts/msyhbd.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",
    ):
        if Path(path).is_file():
            return path
    if not all(str(spec.get(k, "")).isascii() for k in ("name", "atk", "def")):
        raise ValueError("请在卡片 JSON 的 font 字段填写支持所用文字的 TTF、OTF 或 TTC 字体路径。")
    latin = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
    return latin if latin.is_file() else None


def text_image(text, path, size, max_width, italic=False):
    font = ImageFont.truetype(str(path), size) if path else ImageFont.load_default(size=size)
    left, top, right, bottom = font.getbbox(text)
    width, height = max(1, right - left + 4), max(1, bottom - top + 4)
    image = Image.new("RGBA", (width, height))
    ImageDraw.Draw(image).text((2 - left, 2 - top), text, fill="white", font=font)
    if italic:
        image = image.transform(
            (width + round(height * 0.2), height),
            Image.Transform.AFFINE,
            (1, 0.2, -height * 0.2, 0, 1, 0),
            Image.Resampling.BICUBIC,
        )
    if image.width > max_width:
        image = image.resize((max_width, max(1, round(image.height * max_width / image.width))), RESAMPLE)
    return image


def panel(size, accent, fill):
    w, h = size
    image = Image.new("RGBA", (w, h))
    draw = ImageDraw.Draw(image)
    for x in range(w):
        opacity = min(1, min(x, w - 1 - x) / (w * 0.26))
        draw.line((x, 0, x, h - 1), (*fill, round(222 * opacity)))
        draw.line((x, h - 3, x, h - 1), (*accent, round(255 * opacity)))
        draw.point((x, 0), (*accent, round(165 * opacity)))
    return image


def badge(form, value, font):
    if form == "link":
        return text_image(f"LINK-{value}", font, 28, 140)
    icon = Image.new("RGBA", (120, 120))
    draw = ImageDraw.Draw(icon)
    draw.ellipse((3, 3, 117, 117), "#16172c" if form == "rank" else "#c34619", "#ffe79e", 5)
    points = [(60 + r * sin(i * pi / 5), 62 - r * cos(i * pi / 5)) for i, r in enumerate([51, 23] * 5)]
    draw.polygon(points, "#ffdc72")
    for i in range(0, 10, 2):
        draw.polygon([(60, 62), points[i], points[i + 1]], "#fff7d8")
    return icon.resize((30, 30), RESAMPLE)


def artwork(folder, side, form, value, font):
    icon = f"Link{value}" if form == "link" else ("Lv" if form == "level" else "Rank")
    names = [f"NameBg_{side}", f"StatusBg_{side}", f"Icon{icon}"]
    sizes = [(1230, 118), (540, 54), (136, 28) if form == "link" else (30, 30)]
    files = [folder / f"tex_{key}.png" for key in names]
    if all(path.is_file() for path in files):
        images = []
        for path, size in zip(files, sizes):
            with Image.open(path) as src:
                images.append(src.convert("RGBA").resize(size, RESAMPLE))
        return images
    accent = (101, 223, 255) if side == "near" else (255, 137, 114)
    return (
        panel(sizes[0], accent, (7, 13, 39)),
        panel(sizes[1], (248, 208, 125), (16, 26, 53)),
        badge(form, value, font),
    )


def layout(spec, folder):
    form, value, side = spec["form"], spec["value"], spec.get("side", "near")
    if form not in LIMITS or type(value) is not int or not int(form == "link") <= value <= LIMITS[form]:
        raise ValueError("名条支持 0～13 星/阶或 LINK-1～6。")
    if side not in ("near", "far"):
        raise ValueError("side 应为 near 或 far。")
    font = find_font(spec)
    plate, stats, icon = artwork(folder, side, form, value, font)
    title = text_image(str(spec["name"]), font, 42, 1040, True)
    stat = "ATK " + str(spec["atk"])
    if form != "link":
        stat += "  DEF " + str(spec["def"])
    stats_text = text_image(stat, font, 34, 505)
    base = Image.new("RGBA", (WIDTH, HEIGHT))
    for image, y in (
        (plate, 16),
        (stats, 141),
        (title, 91 - title.height // 2),
        (stats_text, 168 - stats_text.height // 2),
    ):
        base.alpha_composite(image, ((WIDTH - image.width) // 2, y))
    return base, icon, (1 if form == "link" else value), (1 if side == "far" else -1)


def draw_title(spec, target, total, folder):
    base, icon, count, direction = layout(spec, folder)
    flash = spec.get("badgeFlash", False)
    if not isinstance(flash, bool):
        raise ValueError("badgeFlash 须用 true 或 false")
    light = Image.new("RGBA", icon.size, "white") if flash and spec["form"] != "link" else None
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        f"{WIDTH}x{HEIGHT}",
        "-r",
        str(FPS),
        "-i",
        "-",
        "-c:v",
        "ffv1",
        "-pix_fmt",
        "bgra",
        str(target),
    ]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as proc:
        for frame in range(total):
            layer = base.copy()
            tick = frame * max(1, 60 / total)
            for j in range(count):
                progress = min(1, max(0, (tick - 26 - j * 1.4) / 7))
                if not progress:
                    continue
                picture = icon
                if progress < 1:
                    picture = Image.blend(light, icon, progress) if light is not None else icon.copy()
                    picture.putalpha(icon.getchannel("A").point(lambda a, opacity=progress: round(a * opacity)))
                x = round(WIDTH / 2 + (j - (count - 1) / 2) * 39.5 - picture.width / 2)
                layer.alpha_composite(picture, (x, 47 - picture.height // 2))
            slide = round(1440 * (1 - min(1, tick / 16)) ** 3) * direction
            if slide:
                shifted = Image.new("RGBA", base.size)
                shifted.alpha_composite(layer, (slide, 0))
                layer = shifted
            proc.stdin.write(layer.tobytes())
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("名条视频编码失败。")
