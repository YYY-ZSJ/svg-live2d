"""在成品中逐帧检查身体对指定衣片的穿透。另查广袖对裙摆、手臂对衣装。拼接的衣片、滚边与底布不互相测。"""
import bpy
import json
from mathutils.bvhtree import BVHTree
from pathlib import Path
from collections import defaultdict

import sys
WORK=Path(sys.argv[sys.argv.index('--')+1])
CHECKS={
    'body':['top','collar','skirt','panel','mantle','frill','train','shawl'],
    'leg':['skirt','frill','panel','mantle','train'],
    'arm':['armband','sleeve','pin','shawl','top','panel','skirt','mantle','frill','train'],
    'boots':['train','mantle','frill'],
    'sleeve':['frill','train','mantle','skirt','panel','belt','leg','boots','body','top','badge','drop'],
    'armband':['body','top','mantle','skirt','belt']
}
def overlap(deps,pairs):
    boxes={}
    def tree(obj):
        if obj.name not in boxes:boxes[obj.name]=BVHTree.FromObject(obj,deps)
        return boxes[obj.name]
    for a,b in pairs:
        contact=tree(a).overlap(tree(b))
        if contact:yield [a.name,b.name,len(contact)]

def main():
    assert bpy.app.background
    path=WORK/'躯干.blend'
    bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    scene=bpy.context.scene
    groups=defaultdict(list)
    for obj in bpy.data.objects:
        if obj.type=='MESH':groups[obj['分组'].rstrip('LR')].append(obj)
    pairs=[(a,b) for key,items in CHECKS.items() for other in items for a in groups[key] for b in groups[other]]
    assert all(groups[g] for g in set(CHECKS)|{g for items in CHECKS.values() for g in items})
    pairs.extend((a,b) for a in groups['sleeve'] for b in groups['sleeve']
                 if a['分组']=='sleeveL' and b['分组']=='sleeveR')
    separated=sum(len(groups['sleeve'])*len(groups[name]) for name in ['frill','train','mantle','skirt','panel','belt'])
    log=[]
    for f in range(scene.frame_start,scene.frame_end+1):
        scene.frame_set(f)
        deps=bpy.context.evaluated_depsgraph_get()
        log.extend([[f,*hit] for hit in overlap(deps,pairs)])
    report={'帧数':scene.frame_end,'每帧配对数':len(pairs),'检查分组':CHECKS,'相交记录':log,
            '每帧袖裙配对':separated}
    (WORK/'衣料接触.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf8')
    print('配对检测',len(pairs)*scene.frame_end,'相交数',len(log),log[:4],flush=True)
    assert separated and not log

if __name__=='__main__':main()
