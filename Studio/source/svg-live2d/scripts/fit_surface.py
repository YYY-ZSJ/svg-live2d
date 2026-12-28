"""按原画给一个可动部件校色，输出原画坐标下可合入母版的矢量材质。"""
import argparse
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from xml.etree import ElementTree as ET

import cv2
import numpy as np
from PIL import Image

from surface_detail import add_reflections


OPAQUE = 250  # 在实色内部取样，让原轮廓继续承担半透明的抗锯齿边缘。
SVG = '{http://www.w3.org/2000/svg}'
ET.register_namespace('', SVG[1:-1])
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
ET.register_namespace('inkscape', 'http://www.inkscape.org/namespaces/inkscape')


def nearest_colors(known, colors):
    distance, labels = cv2.distanceTransformWithLabels(
        (~known).astype('uint8'), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros((int(labels.max()) + 1, 3), dtype='float32')
    table[labels[known]] = colors[known]
    return distance, table[labels]


def color_field(base, reference, visible, bleed):
    solid = base[..., 3] >= OPAQUE
    known = solid & visible & (reference[..., 3] >= OPAQUE)
    if not known.any():
        raise ValueError('没有可见的实色采样点，请核对部件、透明度和可见蒙版。')
    _, underpaint = nearest_colors(solid, base[..., :3])
    distance, samples = nearest_colors(known, reference[..., :3])
    if bleed == 0:
        return np.where(known[..., None], samples, underpaint), known
    weight = np.clip(1 - distance / bleed, 0, 1)
    weight = (weight * weight * (3 - 2 * weight))[..., None]
    return underpaint + weight * (samples - underpaint), solid & (distance < bleed)


def read_visible(path, size, box):
    if path is None:
        return np.ones((box[3]-box[1], box[2]-box[0]), dtype=bool)
    with Image.open(path) as mask:
        if mask.size != size:
            raise ValueError('可见蒙版必须与原图同尺寸、同坐标。')
        alpha = mask.convert('RGBA').getchannel('A')
        channel = alpha if alpha.getextrema()[0] < 255 else mask.convert('L')
        return np.asarray(channel.crop(box)) >= OPAQUE


def fit(reference_file, part_file, visible_file, part_id, spacing, bleed):
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.-]*', part_id):
        raise ValueError('请使用与 SVG 分件一致的英文 id，例如 brooch 或 back_hair_L2。')
    if spacing not in (1, 2, 3) or bleed < 0:
        raise ValueError('采样间距可取 1、2、3 像素，接缝延伸宽度须为非负整数。')
    with Image.open(reference_file) as ref, Image.open(part_file) as part:
        if part.size != ref.size:
            raise ValueError('部件底稿必须与原图同尺寸、同坐标，请保留透明画布。')
        base = part.convert('RGBA')
        bounds = base.getchannel('A').getbbox()
        if bounds is None:
            raise ValueError('部件底稿为空。')
        width, height = ref.size
        box = (max(0, bounds[0]-1), max(0, bounds[1]-1),
               min(width, bounds[2]+1), min(height, bounds[3]+1))
        reference = np.asarray(ref.crop(box).convert('RGBA'))
        field, area = color_field(np.asarray(base.crop(box)), reference,
                                  read_visible(visible_file, ref.size, box), bleed)
    root = ET.Element('svg', width=str(width), height=str(height), viewBox=f'0 0 {width} {height}')
    defs = ET.SubElement(root, 'defs')
    key = 'fit_' + part_id
    surface = ET.SubElement(root, 'g', id=key, **{'data-paint-owner':part_id})
    add_reflections(surface, defs, field, area, key, np.array(box[:2]), spacing)
    for definition in defs:
        definition.set('data-paint-owner', part_id)
    for element in root.iter():
        element.tag = SVG + element.tag
    return ET.ElementTree(root)


def merge_material(master_file, paint, part_id):
    master = ET.parse(master_file)
    root, material = master.getroot(), paint.getroot()
    def viewbox(svg):
        return tuple(map(float, svg.get('viewBox', '').replace(',', ' ').split()))
    if root.tag != SVG+'svg' or viewbox(root) != viewbox(material):
        raise ValueError('母版需要使用与原图一致的 SVG viewBox。')
    owner = root.find(f".//{SVG}g[@id='{part_id}']")
    if owner is None:
        raise ValueError(f'母版中找不到可动组 {part_id}。')
    defs = root.find(SVG+'defs')
    if defs is None:
        defs = ET.Element(SVG+'defs')
        root.insert(0, defs)
    old_paint = owner.find(f"{SVG}g[@data-paint-owner='{part_id}']")
    paint_index = len(owner) if old_paint is None else list(owner).index(old_paint)
    if old_paint is not None:
        owner.remove(old_paint)
    for old_def in defs.findall(f"*[@data-paint-owner='{part_id}']"):
        defs.remove(old_def)
    ids = {e.get('id') for e in root.iter() if e.get('id')}
    if any(e.get('id') in ids for e in material.iter()):
        raise ValueError('校色定义与现有 SVG 的 id 重名，请为该部件分配独立的 id。')
    defs.extend(material.find(SVG+'defs'))
    owner.insert(paint_index, material.find(SVG+'g'))
    return master


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference', type=Path, help='已对齐的原画 PNG')
    parser.add_argument('base', type=Path, help='完整部件单独渲染的 RGBA PNG，保留全幅透明画布')
    parser.add_argument('--visible', type=Path, help='同尺寸可见蒙版，白色可采样，透明蒙版读取 alpha')
    parser.add_argument('--id', required=True, help='接收材质的部件 id')
    parser.add_argument('--into', type=Path, help='将材质写入该分层 SVG 的指定部件，重复运行会替换该部件上次的校色')
    parser.add_argument('--step', type=int, choices=(1, 2, 3), default=2, help='渐变采样间距，单位像素')
    parser.add_argument('--bleed', type=int, default=12, help='向遮挡内延伸的像素数，0 仅校正可见面')
    parser.add_argument('--out', type=Path, required=True, help='输出的分层 SVG，省略 --into 时输出独立的材质片段')
    args = parser.parse_args()
    if args.out.suffix.lower() != '.svg':
        parser.error('输出文件请使用 .svg 扩展名。')
    try:
        tree = fit(args.reference, args.base, args.visible, args.id, args.step, args.bleed)
        if args.into:
            tree = merge_material(args.into, tree, args.id)
    except ValueError as error:
        parser.error(str(error))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=args.out.parent, delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        tree.write(temp_path, encoding='utf-8', xml_declaration=True)
        temp_path.replace(args.out)
    finally:
        temp_path.unlink(missing_ok=True)
