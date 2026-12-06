"""Document commands and artwork confirmations for the two full authoring regressions."""
import json
from pathlib import Path

from observe import HERE


COHORT = HERE / 'examples/holdout/cohort-5'
CASES = {
    'stilg4r': {
        'title': 'Chibi Neko · 围巾垂端', 'target': 'g3956', 'kind': 'clothing',
        'part': 'woven-scarf', 'paint': 'path3949', 'point': 5, 'delta': [2.0, -1.0],
        'color': '#b691bf', 'contact': [177, 310, 226, 344],
        'foreground': 'g4449', 'parent': 'g3981', 'spring': 'bend',
        'note': '沿原画围巾垂端确认整个 g3956。17 个直接子对象共同包含色面、阴影、外轮廓和条纹。颈部缠绕段 g4449 在接触处压住垂端。',
    },
    'allorge': {
        'title': 'Chibi boy01 · 左侧鞋面', 'target': 'left-shoe', 'kind': 'accessory',
        'part': 'buckled-shoe', 'paint': 'path4418', 'point': 6, 'delta': [-2.5, 1.0],
        'color': '#eb972c', 'contact': [44, 558, 85, 586], 'foreground': 'path4392',
        'members': ['path4416', 'path4418', 'path4420', 'path4420-0', 'path4420-1'],
        'spring': 'rotate',
        'note': '原画左侧鞋由五个相邻绘图组成。整鞋绕预登记踝轴移动，皮肤只在踝口接触区域位于鞋面前。鞋底、上鞋面及三条鞋带留在同一材料坐标系。',
    },
}


def read(path):
    return json.loads(Path(path).read_text(encoding='utf8'))


def reference(case, view):
    ref = read(COHORT / case / 'reference.json')
    w, h = ref['rasterSize']
    vx, vy, vw, vh = view

    def point(p):
        return [vx + p[0]*vw/w, vy + p[1]*vh/h]

    def region(coords):
        x, y = point(coords[:2])
        r, b = point(coords[2:])
        return [x, y, r-x, b-y]

    return {'root': point(ref['motion']['root']), 'tip': point(ref['motion']['tip']),
            'region': region(CASES[case]['contact']), 'view': region(ref['motion']['roi']),
            'size': [w,h], 'frozenPiece': ref['motion']['referencePaintId']}


def configure(case, data, local_root, local_tip, local_contact, credit):
    return configure_part(CASES[case], data, local_root, local_tip, local_contact, credit)


def configure_part(c, data, local_root, local_tip, local_contact, credit):
    param = lambda id, lo, hi: {'op':'param.set','id':id,'value':{'min':lo,'max':hi,'default':0}}
    bind = lambda k, v: {'op':'binding.set','kind':k,'value':v}
    group = 'contact-dynamics'
    part = 'review/' + c['part']
    commands = [
        {'op':'project.set','title':c['title']},
        {'op':'structure.part','id':c['part'],'kind':c['kind'],'targets':[c['target']],
         'axis':{'root':data['root'],'tip':data['tip']},'note':c['note']+' '+credit},
        param('sway', -6, 6), param('flex', -1, 1), param('response', 0, 1),
        {'op':'structure.bind','id':part,'parameter':'sway','control':'rigid'},
        {'op':'form.set','value':{
            'id':'shape-correction','target':c['target'],'pivot':local_root,
            'axes':[{'parameter':'flex','keys':[-1,0,1]}],
            'keys':[{'at':[-1],'value':{'scale':[1.03,.98]}},{'at':[1],'value':{'scale':[.955,1.025]}}]}},
        {'op':'physics-group','id':group,'inputs':[{'parameter':'sway','gain':1}],'strengthParameter':'response'},
        {'op':'physics-set','id':'local-response','target':c['target'],'kind':c['spring'],'root':local_root,'tip':local_tip,
         'group':group,'gain':1.2,'frequency':1.75,'damping':.52,'limit':8,'initial':'cycle'},
    ]
    if 'parent' in c:
        commands.append(bind('crossing',{'id':'contact','parameter':'sway','range':[2,6],
            'lower':c['foreground'],'upper':c['target'],'parent':c['parent'],'region':local_contact}))
    else:
        commands.extend([param('cameraYaw',-8,8),param('cameraPitch',-5,5),
            bind('projection',{'origin':data['root'],'focal':1800,'yaw':'cameraYaw','pitch':'cameraPitch'})])
        for id, target in [('material',c['target']), ('adjacent',c['foreground'])]:
            commands.append(bind('surface',{'id':id,'targets':[target],'center':data['root'],'slope':[0,0],'depth':0}))
        commands.append(bind('occlusion',{'id':'contact','subject':c['target'],'regionSurface':'material',
            'foreground':c['foreground'],'foregroundSurface':'adjacent','region':data['region'],
            'driver':'sway','direction':1,'start':2,'full':4}))
    commands.append({'op':'motion-settings','duration':2,'loop':True})
    for name, keys in [
        ('sway', [[0,0],[.5,6],[1,0],[1.5,-6],[2,0]]),
        ('flex', [[0,0],[.375,1],[.875,.3],[1.375,-1],[2,0]]),
        ('response', [[0,0],[.125,1],[1.875,1],[2,0]]),
    ]:
        commands.append({'op':'track','name':name,'keys':keys})
    return {'op':'batch','commands':commands}
