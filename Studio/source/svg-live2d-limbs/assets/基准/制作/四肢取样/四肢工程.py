"""后台生成独立的四肢研究工程。只写入 V24 本地工程目录。"""
from pathlib import Path
from math import radians
import sys
import json
import bpy
from mathutils import Quaternion, Vector

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from 姿态校正 import add_corrections, coordinates, key_bones, offsets

ROOT=HERE.parents[1]
WORK=ROOT/'制作/临时'
DEST=ROOT/'03_动画/工程/白羽星使_独立四肢.blend'
PALETTE=['肤色','白革','包边','靴面金边','包头','靴底','预留','徽章','四芒星','宝石','反光','鞋跟','接地面','指甲']

def material(slot,value):
    def linear(v):
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    m=bpy.data.materials.new(PALETTE[slot])
    m.diffuse_color=(*[linear(int(value[i:i+2],16)/255) for i in (1,3,5)],1)
    m.roughness=.78
    return m

def collection(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c

def skeleton(part,group):
    side=part['side']
    arm=part['kind']=='arm'
    name=('手臂' if arm else '腿脚')+'控制.'+side
    rig=bpy.data.objects.new(name,bpy.data.armatures.new(name))
    group.objects.link(rig)
    rig['人体侧']=side
    rig['部位']=part['kind']
    rig.data.display_type='STICK'
    # 骨架在物体局部空间运动，左右各留一段旋转的余地。
    rig.location=((1 if side=='L' else -1)*(.70 if arm else .19),0,1 if arm else .94)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bones=[]
    for label,parent,a,b,guide in part['bones']:
        bone=rig.data.edit_bones.new(label+'.'+side)
        bone.head,bone.tail,up=map(Vector,coordinates([a,b,guide]))
        bone.align_roll(up)
        if parent>=0:
            bone.parent=bones[parent]
        bones.append(bone)
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)
    return rig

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

def build_part(scene,part,materials,buffer):
    arm=part['kind']=='arm'
    side=part['side']
    group=collection(('手臂与五指.' if arm else '腿与脚.')+side,scene.collection)
    boots=None if arm else collection('短靴.'+side,group)
    rig=skeleton(part,group)
    names=[row[0]+'.'+side for row in part['bones']]
    objects=[]
    for i,source in enumerate(part['meshes']):
        ob=geometry(source,boots if i>=2 else group,materials)
        ob['部件']=i
        bind(ob,rig,names,source['weights'])
        objects.append(ob)
    key_bones(rig,part['samples'])
    rig.animation_data.action.name='姿势演示 · '+rig.name
    keys=offsets(scene,objects,part['samples'],buffer)
    add_corrections(objects,keys,part)
    for ob in objects:
        ob.data.shape_keys.animation_data.action.name='蒙皮校正 · '+ob.name
    print(rig.name,len(names),len(objects),len(keys),flush=True)

def layout(scene,data):
    scene.render.fps=data['fps']
    scene.frame_start=1
    scene.frame_end=data['frames']
    scene.unit_settings.system='METRIC'
    scene.unit_settings.length_unit='MILLIMETERS'
    for a,b in zip(*(p['samples'] for p in data['parts'][:2])):
        if a['label'] and a['frame']<=scene.frame_end:
            scene.timeline_markers.new(a['label']+' · '+b['label'],frame=a['frame'])
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':
                continue
            space=area.spaces.active
            space.shading.color_type='MATERIAL'
            space.overlay.show_overlays=False
            view=space.region_3d
            view.view_location=(0,0,.61)
            view.view_rotation=Quaternion((1,0,0),radians(90))
            view.view_perspective='ORTHO'
            view.view_distance=2.23
    bpy.data.texts.new('四肢使用说明').write("""白羽星使　独立四肢
空格播放，时间轴每秒一个姿势。L、R 按角色自身的左右命名。
选中大纲中的控制对象，打开视图叠加层并进入姿态模式。需要透视骨骼时开启在前面显示。
每条手臂是一张连续网格。手指、掌骨、前臂和上臂分别有控制骨。
脚和短靴分别建模。隐藏对应的短靴集合，选中脚，在形态键中把「赤足 · 放低脚跟」调到 1。再次穿靴时恢复到 0。
动作带有专用的形态键校正。需要从基础网格另做动作时，请先停用骨骼动作和对应的形态键动作。
修改这个文件不会覆盖直播皮套。要导出可用于皮套的姿势，请使用 09 四肢模型台和 04 全身动作台。
人体基础网格取自 MakeHuman Community MPFB 核心资产，CC0。靴子按角色设计独立绘制。
""")

def main():
    if not bpy.app.background:
        raise RuntimeError('请使用新的后台 Blender 实例')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'
    scene=bpy.context.scene
    data=json.loads((WORK/'四肢骨架.json').read_text('utf8'))
    buffer=(WORK/'四肢坐标.f32').read_bytes()
    layout(scene,data)
    materials={int(k):material(int(k),v) for k,v in data['colors'].items()}
    for part in data['parts']:
        build_part(scene,part,materials,buffer)
    scene.frame_set(1)
    bpy.context.view_layer.objects.active=None
    bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
    print(DEST)

if __name__=='__main__':
    main()
