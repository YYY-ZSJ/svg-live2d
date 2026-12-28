"""Registered controls and known contacts shared by the private artwork and original public diagram."""
import hashlib
import json
import math
import re
from pathlib import Path
from xml.dom import minidom

from import_svg import import_project

FOLDER=Path(__file__).resolve().parent/'examples/contact-evidence'
P=json.loads((FOLDER/'protocol.json').read_text(encoding='utf8'))
DRIVERS={'torso':([565,735],[615,522]),'grip':([785,800],P['grip']),'front-leg':([173,926],[661,1007]),'right-leg':([363,950],[746,858])}
CONTROL={'hand_raised':'grip','leg_front':'front-leg','leg_back':'right-leg'}
EXTRA={'raised_wrist_wrap':'grip','front_leg_wrap':'front-leg'}
WRAPS=list(P['wraps']);PULLED=['bodice','strap_return','strap_front']
PARTS=[('torso','body',['body']),('stationary-strap','clothing',['fixed_shoulder_strap']),
       ('pulled-garment','clothing',PULLED),('knee-bindings','clothing',WRAPS)]

def original_motion_repairs(src,root):
    desc=P['privateRepair'];path=src.with_name(desc['file'])
    if hashlib.sha256(path.read_bytes()).hexdigest()!=desc['sha256']:raise ValueError('已登记的原工程动作补面不符')
    extra=minidom.parse(str(path));defs=root.getElementsByTagName('defs')[0]
    for child in list(extra.getElementsByTagName('defs')[0].childNodes):defs.appendChild(child)
    layers={n.getAttribute('id'):n for n in root.childNodes if n.nodeType==n.ELEMENT_NODE}
    for patch in extra.documentElement.childNodes:
        if patch.nodeType!=patch.ELEMENT_NODE or not patch.hasAttribute('data-owner'):continue
        owner=layers[patch.getAttribute('data-owner')]
        if patch.hasAttribute('clip-path'):owner.setAttribute('clip-path',patch.getAttribute('clip-path'))
        before=owner.firstChild if patch.getAttribute('data-place')=='under' else None
        for child in list(patch.childNodes):owner.insertBefore(child,before)
    extra.unlink()

def legacy_arm():
    # Port the registered forearm split from the artwork's limbs.js into native editable weights.
    mesh=canvas([675,705,742,760,771,781,791,802,822,850,870],[530,570,624,682,746,812,858])
    smooth=lambda u:(v:=min(1,max(0,u)))*v*(3-2*v)
    rows=[]
    for x,y in mesh['vertices']:
        center=781-.038*(y-624);half=9+14*smooth((y-682)/(812-682))
        arm=smooth((x-center+half)/(2*half))
        rows.append({k:w for k,w in {'torso':1-arm,'grip':arm}.items() if w>0})
    return {'id':'source/forearm','target':'arm_raised','mesh':mesh,'vertexWeights':rows}


def source_model(path,private,tmp):
    descriptor=P['privateSource' if private else 'publicSource']
    if hashlib.sha256(path.read_bytes()).hexdigest()!=descriptor['sha256']:raise ValueError('源稿与登记摘要不符')
    if private:
        doc=minidom.parse(str(path));root=doc.documentElement;original_motion_repairs(path,root)
        nodes=[n for n in root.childNodes if n.nodeType==n.ELEMENT_NODE]
        keep=set(CONTROL)|set(EXTRA)|{t for _,_,ts in PARTS for t in ts}|{'arm_raised','hand_curled','arm_down','down_arm_wrap','belt','skirt'}
        defs=next(n for n in nodes if n.localName=='defs');known={n.getAttribute('id'):n for n in defs.childNodes if n.nodeType==n.ELEMENT_NODE}
        refs=set()
        for n in nodes:
            if n.getAttribute('id') in keep:refs.update(re.findall(r'url\(#([^)]*)\)',n.toxml()))
            elif n is not defs:root.removeChild(n)
        pending=list(refs);visited=set()
        while pending:
            id=pending.pop()
            if id in visited or id not in known:continue
            visited.add(id);data=known[id].toxml()
            pending.extend(re.findall(r'url\(#([^)]*)\)',data)+re.findall(r'(?:xlink:)?href="#([^"]+)"',data))
        for id,n in known.items():
            if id not in visited:defs.removeChild(n)
        path=tmp/'reviewed-source.svg';path.write_bytes(doc.toxml(encoding='utf-8'));doc.unlink()
    m=import_project(path);bones=[]
    for id,(root,tip) in DRIVERS.items():
        dx,dy=tip[0]-root[0],tip[1]-root[1]
        bone={'id':id,'x':root[0],'y':root[1],'angle':math.degrees(math.atan2(dy,dx)),'length':math.hypot(dx,dy)}
        par={'grip':'pull','front-leg':'front','right-leg':'back'}.get(id)
        if par:bone['drivers']={'angle':[{'parameter':par,'gain':P['action']['angles'][par]}]}
        bones.append(bone)
    m['rig']['bones']=bones;m['rig']['parameters']={k:{'min':-1,'max':1,'default':0} for k in ['pull','front','back']}
    m['animation']={'duration':4,'tracks':{'pull':[[0,0],[.5,1],[1,0],[3,0],[3.5,1],[4,0]],
        'front':[[0,0],[1,0],[1.5,1],[2,0],[3,0],[3.5,-1],[4,0]],
        'back':[[0,0],[2,0],[2.5,-1],[3,0],[3.5,1],[4,0]]}}
    m['pose']={k:0 for k in m['rig']['parameters']};m['provenance']['contactStudy']=descriptor
    m['rig']['skins']=[{'id':'skin/'+t,'target':t,'weights':{b:1}} for t,b in CONTROL.items()]
    if private:
        m['rig']['skins']+=[{'id':'source/curled','target':'hand_curled','weights':{'grip':1}},legacy_arm()]
        m['provenance']['approvedContactRepairs']=P['privateRepair']
    return m


def authored_faults():
    wrong={**EXTRA,**{t:'front-leg' for t in WRAPS},'body':'grip','fixed_shoulder_strap':'grip',
           'strap_front':'torso','strap_return':'torso','bodice':'torso'}
    commands=[{'op':'skin.set','value':{'id':'skin/'+t,'target':t,'weights':{b:1}}} for t,b in wrong.items()]
    commands.append({'op':'curve.set','value':{'id':'misassigned-pull','target':'fixed_shoulder_strap',
        'spine':[[678,527],[693,584],[703,650]],'widths':[[0,24],[1,24]],'caps':[8,8],
        'controls':[{'u':0,'drivers':[]},{'u':1,'drivers':[{'parameter':'pull','gain':9}]}]}})
    return commands


def canvas(xs,ys):
    vertices=[[x,y] for y in ys for x in xs];triangles=[];n=len(xs)
    for row in range(len(ys)-1):
        for col in range(n-1):
            i=row*n+col;triangles.extend([[i,i+1,i+n+1],[i,i+n+1,i+n]])
    return {'vertices':vertices,'triangles':triangles}


def cloth_pins(role):
    seam={'torso':1-P['seamFollow'],'grip':P['seamFollow']};fixed={'torso':1};hand={'grip':1}
    if role=='bodice':
        mesh=canvas([385,535,640,721,727,733,810],[450,545,612,668,800,990])
        def weight(x,y):return seam if 721<=x<=733 and y==668 else fixed if x<=535 or y in [450,990] else None
    elif role=='strap_front':
        mesh=canvas([704,721,727,733,765,785],[508,524,568,620,668,696])
        def weight(x,y):return hand if y<=524 else seam if y>=668 else None
    else:
        mesh=canvas([692,711,728,746,765,785],[507,524,543,559,581])
        def weight(x,y):return fixed if x<=711 else hand if x>=765 else None
    pins=[{'vertex':i,'weights':value} for i,p in enumerate(mesh['vertices']) if (value:=weight(*p))]
    return mesh,pins


def repairs(model,automatic=False,selected=None):
    commands=[];counts={'partReviews':0,'motionChanges':0,'meshReplacements':0,'materialPins':0}
    skins={s['target']:s for s in model['rig'].get('skins',[])};curves={c['target']:c for c in model['rig'].get('curves',[])}
    for part,kind,targets in PARTS:
        if selected is not None:targets=[t for t in targets if t in selected]
        if not targets:continue
        note={'torso':'皮肤与衣带分别运动','stationary-strap':'贴肩带保留在躯干上','pulled-garment':'捏点和三处缝点共享接触','knee-bindings':'交叉处三段绷带都属于右腿'}[part]
        owner='leg_back' if part=='knee-bindings' else 'review/torso' if part in ['pulled-garment','stationary-strap'] else None
        commands.append({'op':'structure.part','id':part,'kind':kind,'targets':targets,'note':note,'owner':owner});counts['partReviews']+=1
        for t in targets:
            old=skins.get(t,{}).get('id');bind={'mode':'fixed'}
            if t in WRAPS:bind={'mode':'rigid','bone':'right-leg'}
            if t in PULLED:
                mesh,pins=cloth_pins(t);bind={'mode':'anchors','mesh':mesh,'anchors':pins};counts['materialPins']+=len(pins)
                if automatic and old:
                    commands.append({'op':'skin.remove','id':old});old=None;counts['meshReplacements']+=1
            cmd={'op':'structure.bindContact','id':'review/'+part,'target':t,'replace':{'skin':old,'curve':curves.get(t,{}).get('id')},'binding':bind,'note':note}
            commands.append(cmd);counts['motionChanges']+=1
    return commands,counts
