"""按拓扑排除共享顶点的邻面，在 Blender 内对细分后的每个表面检查自交。"""
from array import array
from pathlib import Path
from mathutils.bvhtree import BVHTree
import json
import sys

meta, binary = sys.argv[sys.argv.index('--') + 1:]
data = json.loads(Path(meta).read_text('utf8'))
faces = data['faces']
used = [set(face) for face in faces]
issues = []
with open(binary, 'rb') as stream:
    for name in data['names']:
        values = array('f')
        values.fromfile(stream, 3 * data['vertices'])
        points = list(zip(values[0::3], values[1::3], values[2::3]))
        tree = BVHTree.FromPolygons(points, faces)
        hits = [(a, b) for a, b in tree.overlap(tree) if a < b and used[a].isdisjoint(used[b])]
        if hits:
            issues.append((name, len(hits), hits[0]))
    if stream.read(1):
        raise ValueError('测试表面长度与样本清单不符')
if issues:
    raise ValueError(f'{len(issues)} 个姿势存在面片相交，名称、相交数和首对面号 {issues[:5]}')
print('BVH OK', len(data['names']), 'samples,', len(faces), 'quads each')
