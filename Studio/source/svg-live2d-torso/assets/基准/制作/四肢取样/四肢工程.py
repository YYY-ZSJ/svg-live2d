"""衣装工程与四肢工程共用的网格、集合和权重绑定。"""
import bpy
from 姿态校正 import coordinates

def collection(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c

def geometry(source,group,materials):
    name=source['name']+'.'+group.name[-1]
    data=bpy.data.meshes.new(name)
    data.from_pydata(coordinates(source['vertices']).tolist(),[],[f[::-1] for f in source['faces']])
    data.update()
    paint=source.get('colors',[0]*len(data.polygons))
    slots=sorted(set(paint))
    for slot in slots:
        data.materials.append(materials[slot])
    for color,face in zip(paint,data.polygons,strict=True):
        face.material_index=slots.index(color)
        face.use_smooth=True
    ob=bpy.data.objects.new(name,data)
    group.objects.link(ob)
    return ob

def bind(ob,rig,names,weights):
    ob.parent=rig
    groups=[ob.vertex_groups.new(name=name) for name in names]
    for i,row in enumerate(weights):
        total=sum(row[1::2])
        assert abs(total-1)<.001 and min(row[1::2])>=0
        for k,w in zip(row[::2],row[1::2]):
            if w>0:
                groups[k].add([i],w/total,'REPLACE')
    modifier=ob.modifiers.new('体积保持','ARMATURE')
    modifier.object=rig
    modifier.use_deform_preserve_volume=True
