"""原稿只重排已有矢量件，另加一条笑弧。单独组装场景，供 Studio 公开入口读入。"""
import hashlib
from pathlib import Path
import sys
import xml.etree.ElementTree as XML

here = Path(__file__).resolve().parent
original = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(original).hexdigest() != '96bc2de01037ec265044b4299bb990104ab0fec05d2b9faafe87e9206085f6d2':
    raise ValueError('仅适用于 Openclipart 170101 的已核对原稿')
ns = '{http://www.w3.org/2000/svg}'
XML.register_namespace('', ns[1:-1])
source = XML.fromstring(original)
by_id = {e.get('id'): e for e in source.iter()}
scene = XML.parse(here / 'stadium.svg')
back, front = (scene.find(".//*[@id='%s']" % k) for k in ('under', 'over'))
for g in (back, front):
    g.set('transform', 'translate(108.79 31.842)')

used = set()
def part(parent, name, owner, *indices):
    group = XML.SubElement(parent, ns+'g', id=name)
    container = by_id[owner]
    if owner != 'layer1':
        if name.startswith(('spring', 'strut')):
            # 在原套筒下补内芯，拉长与斜摆时仍接入肩、髋。
            a = name.endswith('A')
            leg = name.startswith('spring')
            if leg:
                x = 449 if a else 516
                line = 'M%d 340V385' % x
            else:
                line = 'M414 250L365.7 323.9' if a else 'M545.4 250L593.8 323.9'
            for offset, color in [(0,'#484848'),(-5,'#96989b')]:
                XML.SubElement(group,ns+'path',d=line,stroke=color,fill='none',
                               transform='translate(-108.79 -31.842)',
                               style='stroke-width:%d;stroke-linecap:round' % ((34 if leg else 17)+offset))
            group = XML.SubElement(group,ns+'g',transform=container.get('transform'))
        else:
            group.set('transform', container.get('transform'))
    for i in indices:
        e = container[i]
        if e in used:
            raise ValueError(e.get('id'))
        group.append(e)
        used.add(e)
    return group

for side, leg in [('B','g4344'), ('A','g4328')]:
    part(back,'spring'+side,leg,*range(10))
    part(back,'shoe'+side,leg,*range(10,14))

part(back,'shell','layer1',6,7,8,26,27,28,29,30)
part(back,'trace','layer1',31)
part(back,'shine','layer1',32,33,34,35)
face = part(back,'visor','layer1',3,4,5,9,10,11,12,13,14,19,20,21)
# 眼球收起后露出静止弧，睁眼时由原来的眼白盖住。
XML.SubElement(face,ns+'path',d='M326 119Q342 105 358 119M385 118Q401 104 417 118',
               style='fill:none;stroke:#333345;stroke-width:3;stroke-linecap:round')
for i, suffix in enumerate(('', 'B')):
    part(back,'whites'+suffix,'layer1',15+i)
    pupil = part(back,'pupils'+suffix,'layer1',17+i)
    XML.SubElement(pupil,ns+'circle',cx=str(332+59*i),cy=str(119.4-.7*i),r='3.3',fill='#fffdfc')
part(back,'aerial','layer1',22,23,24,25)
XML.SubElement(back,ns+'path',id='smile',d='M344 162.8H400Q372 195 344 162.8Z',
               fill='#fffdfa',stroke='#484848',style='stroke-width:2.8;stroke-linejoin:round')
for side, arm in [('A','g4374'), ('B','g4392')]:
    part(back,'strut'+side,arm,*range(8))
    part(back,'socket'+side,arm,8,15)
    part(front,'claw'+side,arm,*range(9,15))

assert used == {e for e in source.iter() if e.tag in (ns+'rect', ns+'path')}
with Path(sys.argv[2]).open('xb') as f:
    scene.write(f, encoding='utf-8', xml_declaration=True)
