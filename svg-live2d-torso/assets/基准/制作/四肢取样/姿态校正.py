"""通过 Blender 的实际双四元数蒙皮反解姿态校正，保留可编辑的各段骨骼和蒙皮权重。"""
import bpy
import numpy as np
from mathutils import Matrix,Vector

def coordinates(values):
    return np.array(values,dtype=np.float32).reshape(-1,3)[:,[0,2,1]]*[.001,-.001,-.001]

def target(bone):
    _,_,a,b,normal=bone
    head,tail,guide=map(Vector,coordinates([a,b,normal]))
    y=(tail-head).normalized()
    x=y.cross(guide).normalized()
    z=x.cross(y)
    assert z.length>.99,bone[0]
    result=Matrix((x,y,z)).transposed().to_4x4()
    result.translation=head
    return result

def key_bones(rig,samples,names=None):
    previous={}
    if names is None:
        names=[row[0]+'.'+rig['人体侧'] for row in samples[0]['bones']]
    bones=[rig.pose.bones[name] for name in names]
    rest=[b.bone.matrix_local.copy() for b in bones]
    for sample in samples:
        desired=list(map(target,sample['bones']))
        for i,(name,parent,*_) in enumerate(sample['bones']):
            local=desired[i]
            if parent>=0:
                local=rest[parent]@desired[parent].inverted()@local
            basis=rest[i].inverted()@local
            q=basis.to_quaternion()
            if i in previous and previous[i].dot(q)<0:q.negate()
            previous[i]=q
            bone=bones[i]
            bone.location=basis.translation
            bone.rotation_quaternion=q
            for prop in ['location','rotation_quaternion']:
                bone.keyframe_insert(data_path=prop,frame=sample['frame'],group=bone.name)

def assign(objects,arrays):
    for ob,xyz in zip(objects,arrays):
        ob.data.vertices.foreach_set('co',np.ascontiguousarray(xyz,dtype=np.float32).ravel())
        ob.data.update()

def evaluated(ob,deps):
    mesh=ob.evaluated_get(deps).data
    out=np.empty(len(mesh.vertices)*3,dtype=np.float32)
    mesh.vertices.foreach_get('co',out)
    return out.reshape(-1,3).astype(float)

def offsets(scene,objects,samples,buffer):
    # 固定骨骼姿态后，蒙皮对每个顶点是仿射变换。四次取样得到实际的线性部分。
    base=[]
    for ob in objects:
        a=np.empty(len(ob.data.vertices)*3,np.float32)
        ob.data.vertices.foreach_get('co',a)
        base.append(a.reshape(-1,3).astype(float))
    def draw(shift):
        assign(objects,[p+shift for p in base])
        deps=bpy.context.evaluated_depsgraph_get()
        return np.vstack([evaluated(o,deps) for o in objects])
    keys=[]
    split=np.cumsum([len(x) for x in base])[:-1]
    for sample in samples[:-1]:
        scene.frame_set(sample['frame'])
        raw=[np.frombuffer(buffer,dtype='<f4',count=p.size,offset=k) for p,k in zip(base,sample['starts'])]
        goal=coordinates(np.concatenate(raw))
        src=draw(0)
        axes=np.stack([draw(d)-src for d in np.eye(3)],axis=2)
        changes=np.linalg.solve(axes,(goal-src)[:,:,None])[:,:,0]
        keys.append(np.split(np.vstack(base)+changes,split))
    assign(objects,base)
    return keys

def add_corrections(objects,keys,part):
    samples=part['samples']
    for k,ob in enumerate(objects):
        ob.shape_key_add(name='原形')
        if 'bare' in part['meshes'][k]:
            key=ob.shape_key_add(name='赤足 · 放低脚跟',from_mix=False)
            key.value=0
            bare=coordinates(part['meshes'][k]['bare'])
            key.data.foreach_set('co',bare.astype('f').ravel())
        for i,values in enumerate(keys):
            entry=samples[i]
            mark=entry['label'] or '过渡'
            key=ob.shape_key_add(name=f"{entry['frame']:03d} · {mark}",from_mix=False)
            key.data.foreach_set('co',values[k].astype('f').ravel())
            for index,weight in [(i-1,0),(i,1),(i+1,0)]:
                if index<0:continue
                key.value=weight
                key.keyframe_insert(data_path='value',frame=samples[index]['frame'])
            if i==0:
                for sample,value in zip(samples[-2:],[0,1]):
                    key.value=value
                    key.keyframe_insert(data_path='value',frame=sample['frame'])
