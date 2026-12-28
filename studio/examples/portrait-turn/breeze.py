"""添加衣料的暮色色阶和吹气时掠过发梢的两道细光，原件与图层 ID 保留。"""
from pathlib import Path
import json
import re
p=Path('dusk.svg').read_text(encoding='utf8')
p=p.replace('</defs>','''  <linearGradient id="silkBlue" x1=".18" x2=".62" y1=".05" y2=".9">
      <stop offset="0" stop-color="#c7f3ee"/><stop offset=".31" stop-color="#abdfeb"/>
      <stop offset=".68" stop-color="#86bdd5"/><stop offset="1" stop-color="#628cae"/>
    </linearGradient>
    <linearGradient id="windLight">
      <stop offset="0" stop-color="#ffe2be" stop-opacity="0"/>
      <stop offset=".25" stop-color="#fff5dc" stop-opacity=".93"/>
      <stop offset=".67" stop-color="#fdedaf" stop-opacity=".8"/>
      <stop offset="1" stop-color="#fff8d6" stop-opacity="0"/>
    </linearGradient>
  </defs>''')
p,n=re.subn(r'(<path [^>]*id="path797"[^>]*?fill=")#bfe5f6"',r'\1url(#silkBlue)"',p)
if not n:p,n=re.subn(r'(<path [^>]*?fill=")#bfe5f6("[^>]*id="path797")',r'\1url(#silkBlue)\2',p)
assert n==1
p=p.replace('<g id="paper">','''<g id="wind" fill="url(#windLight)">
    <path id="wisp" d="M302 292C332 285 353 303 386 279C356 305 331 287 302 292Z"/>
    <path id="rill" d="M314 298C333 293 360 312 388 288C356 315 335 293 314 298Z"/>
    <path id="rebound" d="M330 288Q349 293 369 278Q351 294 330 288Z"/>
  </g>
  <g id="paper">''')
Path('breeze.svg').write_text(p,encoding='utf8',newline='\n')
keys=[(0,-11,0,.15,0),(.09,-7,-1,.4,.24),(.23,-4,0,.78,.73),(.42,8,0,1,.81),(.65,36,-3,1.07,.52),(.8,54,-9,.93,.25),(1,70,-27,.6,0)]
form=dict(id='airflow',target='wind',pivot=[302,292],axes=[dict(parameter='breeze',keys=[r[0] for r in keys])],
          keys=[dict(at=[n],value=dict(move=[x,y],scale=[s,s],opacity=v,angle=-15*n*n)) for n,x,y,s,v in keys])
plan=dict(revision=3,reimport={'from':'breeze.svg','accept':['native-svg-1']},ops=[{'op':'param.set','id':'breeze','value':dict(min=0,max=1,default=0,label='一口气')},
                           {'op':'form.set','value':form}])
Path('wind.json').write_text(json.dumps(plan,separators=(',',':'),ensure_ascii=False),encoding='utf8')
pulse=dict(revision=4,keys=dict(fps=30,curve='pchip',params={'breeze':[[0,0],[140,0],[144,.27],[148,.57],[158,1],[264,1]]}))
Path('pulse.json').write_text(json.dumps(pulse,separators=(',',':')),encoding='utf8')
