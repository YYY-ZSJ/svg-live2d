"""在新开的后台实例复开研究工程，逐帧复核对照点、踝口、动作和网格。"""
import sys
import json
from collections import Counter
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'制作/临时'
sys.path[:0]=[str(ROOT/'制作/检查'),str(ROOT/'制作/四肢取样')]
from 姿态校正 import coordinates, evaluated
from 面片重叠 import overlap

def topology(part,objects):
    polygons=[[list(f.vertices) for f in o.data.polygons] for o in objects]
    faces=polygons[0]
    if part['order']:
        # 仅在自交检查中对接相同的踝口顶点，脚和靴始终是独立对象。
        n=len(objects[0].data.vertices)
        contact={n+j:n-len(part['order'])+i for i,j in enumerate(part['order'])}
        faces=faces+[[contact.get(n+j,n+j) for j in f] for f in polygons[1]]
    links=Counter((a,b) for f in faces for a,b in zip(f,f[1:]+f[:1]))
    assert all(n==1 and links[b,a]==1 for (a,b),n in links.items())
    return faces,polygons[2:]

def prepare(part):
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and
        o['人体侧']==part['side'] and o['部位']==part['kind'])
    assert len(rig.pose.bones)==len(part['bones'])
    objects=sorted(rig.children,key=lambda ob:ob['部件'])
    assert len(objects)==len(part['meshes'])
    for o,m in zip(objects,part['meshes'],strict=True):
        assert len(o.data.vertices)==len(m['vertices'])
        assert len(o.vertex_groups)==len(part['bones'])
        assert o.modifiers[0].object==rig and o.modifiers[0].use_deform_preserve_volume
        assert len(o.data.shape_keys.key_blocks)==len(part['samples'])+int('bare'in m)
    if part['order']:
        c=bpy.data.collections['短靴.'+part['side']]
        assert set(c.objects)==set(objects[2:]) and len(c.objects)==9
        assert objects[1].data.shape_keys.key_blocks['赤足 · 放低脚跟'].value==0
    faces,shoe=topology(part,objects)
    samples={s['frame']:s for s in part['samples']}
    return rig,objects,faces,overlap(faces),shoe,samples

def maximum(v):
    return float(np.linalg.norm(v,axis=1).max()*1000)

def check_frame(frame,part,setup,deps,buffer,report):
    rig,objects,faces,intersect,shoe,samples=setup
    xyz=[evaluated(ob,deps) for ob in objects]
    if frame in samples:
        for m,offset in zip(xyz,samples[frame]['starts']):
            target=coordinates(np.frombuffer(buffer,dtype='<f4',count=m.size,offset=offset))
            report['最大点误差毫米']=max(report['最大点误差毫米'],maximum(m-target))
            report['对照顶点次数']+=len(m)
    if shoe:
        seam=part['order']
        gap=maximum(xyz[0][-len(seam):]-xyz[1][seam])
        report['踝口误差毫米']=max(report['踝口误差毫米'],gap)
    v=np.vstack(xyz[:2]).tolist()
    bad=list(intersect(v))
    if bad:
        report['异常'].append([frame,rig.name,'自交',len(bad),bad[:3]])
    if shoe:
        surface=BVHTree.FromPolygons(v,faces)
        for ob,pts,polys in zip(objects[2:],xyz[2:],shoe):
            contact=surface.overlap(BVHTree.FromPolygons(pts.tolist(),polys))
            if contact:
                report['异常'].append([frame,ob.name,'穿插',len(contact),contact[:2]])

def run():
    assert bpy.app.background
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'03_动画/工程/白羽星使_独立四肢.blend'),load_ui=False,use_scripts=False)
    data=json.loads((WORK/'四肢骨架.json').read_text('utf8'))
    buffer=(WORK/'四肢坐标.f32').read_bytes()
    scene=bpy.context.scene
    assert scene.frame_end==data['frames']==192 and len(scene.timeline_markers)==8
    groups=[prepare(part) for part in data['parts']]
    report={'总帧数':scene.frame_end,'独立网格':sum(len(g[1]) for g in groups),'控制骨':sum(len(g[0].pose.bones) for g in groups),
        '对照顶点次数':0,'最大点误差毫米':0,'踝口误差毫米':0,'异常':[]}
    for frame in range(1,scene.frame_end+2):
        scene.frame_set(frame)
        deps=bpy.context.evaluated_depsgraph_get()
        for part,setup in zip(data['parts'],groups):
            check_frame(frame,part,setup,deps,buffer,report)
    print({**report,'异常':len(report['异常'])})
    print(report['异常'][:4])
    out=ROOT/'04_验证/动态检查/独立四肢.json'
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf8')
    assert report['控制骨']==50 and report['独立网格']==24
    assert max(report['最大点误差毫米'],report['踝口误差毫米'])<.01
    assert not report['异常']

if __name__=='__main__':
    run()
