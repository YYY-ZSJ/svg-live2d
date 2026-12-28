"""通过四肢工程的双四元数反解，把样衣台姿势制作成独立 Blender 文件。"""
import json
import sys
from pathlib import Path
from math import radians
import bpy
from mathutils import Quaternion,Vector

HERE=Path(__file__).resolve().parent
WORK=Path(sys.argv[sys.argv.index('--')+1])
DEST=WORK/'躯干.blend'
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE.parent/'四肢取样'))
from 四肢工程 import bind, collection, geometry
from 姿态校正 import coordinates, offsets, add_corrections, key_bones

GROUPS={'body':'01 躯干','stand':'01 躯干','top':'02 上衣','collar':'02 上衣',
        'badge':'03 胸章与垂饰','drop':'03 胸章与垂饰','belt':'04 腰封',
        'skirt':'05 裙身','panel':'05 裙身','frill':'06 翻褶',
        'mantle':'07 披帛与长尾','train':'07 披帛与长尾',
        'shawl':'08 披肩与羽扣','armband':'08 披肩与羽扣','pin':'08 披肩与羽扣','sleeve':'09 广袖',
        'arm':'10 手臂与五指','leg':'11 腿与脚','boots':'12 短靴'}
PAINT={2:'肤色',3:'白缎',4:'象牙白',5:'浅金缘',6:'淡金',7:'金饰',8:'青玉',
       9:'透光面',10:'披帛',11:'里衬',12:'缝线',13:'指甲',14:'左腿肤色',15:'浅金织带'}

def material(index,hex_value):
    def linear(x):
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    name=PAINT.get(index,'靴饰 %d'%index)
    mat=bpy.data.materials.new(name)
    rgb=[linear(int(hex_value[i:i+2],16)/255) for i in (1,3,5)]
    mat.diffuse_color=(*rgb,1)
    mat.roughness=.68
    return mat

def armature(scene,bones):
    name='躯干控制' if len(bones)==6 else '白羽星使 · 衣装与全身控制'
    rig=bpy.data.objects.new(name,bpy.data.armatures.new(name))
    collection('00 控制骨',scene.collection).objects.link(rig)
    rig.data.display_type='STICK'
    rig.show_in_front=True
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    items=[]
    for label,parent,a,b,normal in bones:
        bone=rig.data.edit_bones.new(label)
        bone.head,bone.tail,guide=map(Vector,coordinates([a,b,normal]))
        bone.align_roll(guide)
        if parent>=0:
            bone.parent=items[parent]
        items.append(bone)
    bpy.ops.object.mode_set(mode='OBJECT')
    groups={}
    for bone in rig.data.bones:
        section='中轴与锁骨'
        if bone.name.startswith(('吊坠','广袖','袖口','前裙','翻褶','后披帛','长尾')):
            section='裙片与衣饰'
        elif bone.name.endswith(('.L','.R')) and not bone.name.startswith('锁骨'):
            section='左侧肢体' if bone.name.endswith('.L') else '右侧肢体'
        if section not in groups:groups[section]=rig.data.collections.new(section)
        groups[section].assign(bone)
    rig.select_set(False)
    return rig

def objects(scene,rig,data,names):
    materials={int(k):material(int(k),v) for k,v in data['colors'].items()}
    groups={s:collection(s,scene.collection) for s in sorted({GROUPS[m['group'].rstrip('LR')] for m in data['meshes']})}
    meshes=[]
    for i,source in enumerate(data['meshes']):
        group=source['group']
        target=groups[GROUPS[group.rstrip('LR')]]
        if 'colors' not in source:source['colors']=[source['color']]*len(source['faces'])
        obj=geometry(source,target,materials)
        if 'normals' in source:
            custom=coordinates(source['normals'])*1000
            obj.data.normals_split_custom_set_from_vertices(custom.tolist())
        obj.name=obj.data.name=source['name']
        obj['分件编号']=i
        obj['分组']=group
        used=sorted({b for row in source['weights'] for b,w in zip(row[::2],row[1::2]) if w>0})
        lookup={old:new for new,old in enumerate(used)}
        small=[[x for b,w in zip(row[::2],row[1::2]) if w>0 for x in (lookup[b],w)]
               for row in source['weights']]
        bind(obj,rig,[names[n] for n in used],small)
        meshes.append(obj)
    return meshes

def layout(scene,data):
    scene.render.fps=data['fps']
    scene.frame_start=1
    scene.frame_end=data['frames']
    scene.unit_settings.system='METRIC'
    scene.unit_settings.length_unit='MILLIMETERS'
    for sample in data['samples']:
        if sample['label'] and sample['frame']<=scene.frame_end:
            scene.timeline_markers.new(sample['label'],frame=sample['frame'])
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.shading.color_type='MATERIAL'
            space.shading.show_cavity=True
            space.shading.cavity_type='SCREEN'
            space.overlay.show_overlays=False
            view=space.region_3d
            view.view_location=(0,0,1.10 if data['bodyOnly'] else .69)
            view.view_rotation=Quaternion((1,0,0),radians(90))
            view.view_perspective='ORTHO'
            view.view_distance=.74 if data['bodyOnly'] else 1.58
    if data['bodyOnly']:
        bpy.data.texts.new('使用说明').write("""独立量体 · 躯干
13 个动作标记用于核对中轴和两侧锁骨。四肢和衣物另按新尺寸合体。
姿势模式下打开叠加层可见 6 根控制骨。编辑前同时停用原骨骼与形态键动画。
时间轴是固定的验证循环。指定的单帧姿势见同目录上一级的观察页和姿势文件。""")
        return
    bpy.data.texts.new('使用说明').write("""白羽星使　躯干与衣装　V26
空格播放 13 个试穿姿态。标记对应模型台的同名预设。首帧是站姿，下一轮从头接续。
颈台用于试衣。头脸、发型与叠光素材保留在正面 SVG 皮套。
大纲按部件分组。可单独隐藏短靴、衣身、披帛或两侧袖子。L 和 R 按角色自身左右。
选中 00 控制骨，切到姿态模式并开启视图叠加层。可分组查看脊柱、肩带、裙摆和四肢。
动画使用骨骼与配套的形态键校正。另做动作可从第 1 帧另存，停用原骨骼及形态键动画。
分件保留真实顶点和权重。布料根据姿势、重力方向和腿部空间塑形，未运行自由布料模拟。
广袖止于斜口滚边，袖筒背面为浅紫衬里。星纹侧摆上沿接翻褶，在后裙外侧形成通孔。
原始量体参考采用 MPFB 核心 CC0 网格。挂颈衣、胸章、披帛、广袖等按角色三视图制作。
.Blend 修改不自动导入正面皮套。用躯干观察页导出姿势，再到同版动作台载入。
""")

def main():
    if not bpy.app.background:raise RuntimeError('请使用后台 Blender 实例')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'
    data=json.loads((WORK/'衣装骨架.json').read_text('utf8'))
    buffer=(WORK/'衣装坐标.f32').read_bytes()
    scene=bpy.context.scene
    layout(scene,data)
    samples=data['samples']
    names=[row[0] for row in samples[0]['bones']]
    rig=armature(scene,samples[0]['bones'])
    meshes=objects(scene,rig,data,names)
    print('装配',len(meshes),len(names),flush=True)
    key_bones(rig,samples,names)
    rig.animation_data.action.name='试穿动作 · 躯干与衣装'
    keys=offsets(scene,meshes,samples,buffer)
    print('受力姿势反解',len(keys),flush=True)
    add_corrections(meshes,keys,data)
    for obj in meshes:
        obj.data.shape_keys.animation_data.action.name='姿态修正 · '+obj.name
    scene.frame_set(1)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(DEST),compress=True)
    print(DEST,flush=True)

if __name__=='__main__':main()
