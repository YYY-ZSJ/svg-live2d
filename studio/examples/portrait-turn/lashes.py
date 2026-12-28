"""原画睫毛在眼窗收窄时压扁。中程改由手绘的两条闭睫曲线接力。"""
from pathlib import Path
import json

# 左右眼各有一条主睫和一条尖梢，局部坐标由 SVG 镜像，右眼不需要再翻转位移。
idle = [(234,232.4),(232,218.2),(228.8,210),(214.2,210.6),
        (198.5,209.7),(188.8,225.3),(188.8,225.3),
        (190.4,227),(194.6,227.7),(196.5,227.1),
        (196.5,227.1),(198.9,214.6),(215.3,214.6),
        (230.2,214.7),(233.1,228.5),(234,232.4)]
shut = [(234.4,235.2),(228,234),(221,232.4),(214.2,231),
        (204.4,229.1),(195,226.9),(188,224.8),
        (190,226.6),(192.7,228.5),(196.5,229.9),
        (201.4,232.1),(207.4,233.8),(215.3,235.1),
        (224.2,236.7),(229.3,236.7),(234.4,235.2)]
tips = [(191,225),(190.5,227),(194,226.5),(197,225.5),(196.5,227.4),(199.3,224),(198,223)]
closed_tips = [(191.8,226),(191,232.1),(196.4,229.8),(199.8,230.4),(197.8,233.7),(203,231.5),(202,230)]
POINTS = {'M':1, 'C':3, 'L':1, 'Z':0}


def path(commands, points):
    parts = iter(points)
    d = ''
    for cmd in commands:
        d += cmd
        for _ in range(POINTS[cmd]):
            x,y = next(parts)
            d += f'{x} {y} '
    assert next(parts, None) is None
    return d


def outline(ids, commands, rest, closed):
    morph = dict(parameter='blink', to=path(commands, closed), at=[.25,.44,.62,.78,.9,1],
                 ease='upperLid', digits=4)
    return [dict(ids=ids,attrs={'d':path(commands,rest)}), dict(ids=ids,morph=morph)]


def groups(element):
    if element[1].get('id') in ('shutL','shutR'):
        yield element[2:]
    for child in element[2:]:
        if isinstance(child,list):
            yield from groups(child)


model = json.loads(Path('performance.svgrig.json').read_bytes())
mains, ends = [], []
for main,tip in groups(model['source']['svg']):
    assert main[0] == tip[0] == 'path'
    mains.append(main[1]['id'])
    ends.append(tip[1]['id'])
assert len(mains) == 2, '需有左右两组主睫与尖梢'
paint = outline(mains,'MCCCCCZ',idle,shut) + outline(ends,'MLLLLLLZ',tips,closed_tips)
forms = [dict(ids=['blink-upperL','blink-upperR'],parameter='blink',reset=True,
              keys=[[0,dict(opacity=1)],[.3,dict(opacity=1)],[.47,dict(opacity=0)],[1,dict(opacity=0)]]),
         dict(ids=['blink-shutL','blink-shutR'],parameter='blink',reset=True,
              keys=[[0,dict(opacity=0)],[.16,dict(opacity=0)],[.33,dict(opacity=1)],[1,dict(opacity=1)]])]
weights = [(0,1),(.835,1),(.89,0),(1,0)]
forms.append(dict(targets=['path715','path717','path675','path677','irisL','irisR'],
                  parameter='blink',keys=[[t,dict(opacity=v)] for t,v in weights]))
plan = dict(revision=model['revision'],forms=forms,paint=paint)
Path('lashes.json').write_text(json.dumps(plan,separators=(',',':')),encoding='utf8')
