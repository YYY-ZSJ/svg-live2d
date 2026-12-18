"""在空的后台实例里打开成品，检查绑定、首尾、逐帧接缝和采样点。"""
import sys
import json
from pathlib import Path
import bpy
import numpy as np

WORK=Path(sys.argv[sys.argv.index('--')+1])
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'四肢取样'))
from 姿态校正 import evaluated, coordinates

def gap(delta):
    return float(np.linalg.norm(delta,axis=1).max()*1000)

def matching(first,second):
    index={tuple(p):i for i,p in enumerate(first['vertices'])}
    return np.array([(index[tuple(p)],j) for j,p in enumerate(second['vertices']) if tuple(p) in index])

def seams(meshes,orders):
    names={m['name']:i for i,m in enumerate(meshes)}
    for prefix in ['角色左','角色右']:
        assert prefix+'袖后尖摆' not in names and prefix+'袖口衬里' not in names
        i,j=names[prefix+'瀑布翻裙'],names[prefix+'星纹长摆']
        common=matching(meshes[i],meshes[j])
        assert len(common)==33,('侧摆接缝',len(common))
        yield '侧摆接缝',i,j,common[:,0],common[:,1]
    for side in ['L','R']:
        arm,hand=[i for i,m in enumerate(meshes) if m['group']=='arm'+side]
        wrist=matching(meshes[arm],meshes[hand])
        assert len(wrist)==40
        yield '腕口',arm,hand,wrist[:,0],wrist[:,1]
        leg,foot=[i for i,m in enumerate(meshes) if m['group']=='leg'+side]
        assert len(orders[side])==20
        yield '踝口',leg,foot,slice(-len(orders[side]),None),orders[side]

def verify_rig(rig,objects,data):
    assert len(rig.pose.bones)==len(data['samples'][0]['bones'])
    assert len(objects)==len(data['meshes'])
    names={b.name for b in rig.pose.bones}
    for obj,mesh in zip(objects,data['meshes'],strict=True):
        assert obj.name==mesh['name'] and obj['分组']==mesh['group']
        assert len(obj.data.vertices)==len(mesh['vertices']) and len(obj.data.polygons)==len(mesh['faces'])
        assert obj.modifiers[0].object==rig and obj.modifiers[0].use_deform_preserve_volume
        assert len(obj.data.shape_keys.key_blocks)==len(data['samples'])
        assert all(g.name in names for g in obj.vertex_groups)
        assert all(abs(sum(g.weight for g in v.groups)-1)<.00001 for v in obj.data.vertices)
    if data['bodyOnly']:
        assert names=={'骨盆','腰椎','胸廓','颈肩','锁骨.L','锁骨.R'}
        assert len(objects)==1 and objects[0]['分组']=='body'
        assert {g.name for g in objects[0].vertex_groups}==names
        return
    assert all(o['分组'].startswith('boots') for o in bpy.data.collections['12 短靴'].objects)
    assert len(bpy.data.collections['12 短靴'].objects)==18

def run():
    assert bpy.app.background
    path=WORK/'躯干.blend'
    bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    data=json.loads((WORK/'衣装骨架.json').read_text('utf8'))
    buffer=(WORK/'衣装坐标.f32').read_bytes()
    scene=bpy.context.scene
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    objects=sorted(rig.children,key=lambda o:o['分件编号'])
    verify_rig(rig,objects,data)
    assert scene.frame_end==data['frames'] and len(scene.timeline_markers)==13
    checks=[] if data['bodyOnly'] else list(seams(data['meshes'],data['orders']))
    samples={s['frame']:s for s in data['samples']}
    report={'总帧数':scene.frame_end,'控制骨':len(rig.pose.bones),'独立网格':len(objects),
        '姿势数':len(scene.timeline_markers),'校正采样数':len(samples),'顶点数':sum(len(o.data.vertices) for o in objects),
        '对照顶点次数':0,'最大点误差毫米':0,'腕口误差毫米':0,'踝口误差毫米':0,'首尾误差毫米':0}
    if data['bodyOnly']:
        del report['腕口误差毫米'],report['踝口误差毫米']
    for frame in range(1,scene.frame_end+2):
        scene.frame_set(frame)
        deps=bpy.context.evaluated_depsgraph_get()
        xyz=[evaluated(o,deps) for o in objects]
        if frame==1:initial=np.vstack(xyz)
        if frame==scene.frame_end+1:report['首尾误差毫米']=gap(np.vstack(xyz)-initial)
        assert all(np.isfinite(v).all() for v in xyz)
        for label,a,b,i,j in checks:
            key=label+'误差毫米'
            report[key]=max(report.get(key,0),gap(xyz[a][i]-xyz[b][j]))
        if frame in samples:
            for real,pos in zip(xyz,samples[frame]['starts'],strict=True):
                goal=coordinates(np.frombuffer(buffer,dtype='<f4',count=real.size,offset=pos))
                report['对照顶点次数']+=len(real)
                report['最大点误差毫米']=max(report['最大点误差毫米'],gap(real-goal))
    print(report,flush=True)
    (WORK/'独立复开.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf8')
    assert max(v for k,v in report.items() if k.endswith('毫米'))<.01

if __name__=='__main__':run()
