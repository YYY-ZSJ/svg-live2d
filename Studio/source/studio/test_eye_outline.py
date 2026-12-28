"""Reopen keyed eye windows and compare them with independent same-frame SVG clips."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_export_media import run_export

# press, gazeX, gazeY, blink, splay. Only the iris and pupil rotate with orbitR.
SAMPLES = [
    (0, 0, 0, 0, 0), (.5, 0, 0, 0, 0), (1, 0, 0, 0, .3),
    (1, 1, -1, 0, .75), (.6, -1, .5, 0, 1), (.7, .3, -.4, .4, 1),
    (1, 1, 1, 1, .4), (0, .8, -1, 0, 1), (0, 0, 0, 0, 0),
]
TIMES = [i/8 for i in range(len(SAMPLES))]


def make_case(path):
    tracks = {key: list(zip(TIMES, column, strict=True)) for key, column in
              zip(['press','gazeX','gazeY','blink','splay'], zip(*SAMPLES), strict=True)}
    request = {
        'revision': 0, 'groups': {'orbitR': ['irisR','pupilR']}, 'head': {'eyes': True, 'gaze': [10,6]},
        'paint': [
            {'id': 'eyeR', 'attrs': {'transform': 'translate(327 268) rotate(-8) scale(-.85 1.05)'}},
            {'ids': ['whiteL','whiteR','upperL','upperR'], 'points': {
                'indices': [1,2], 'by': [[0,14],[0,12]], 'key': {'parameter': 'press','at': 1,'create': True}}},
            {'ids': ['upperL','upperR'], 'points': {'indices': [4], 'by': [0,19],
                                                  'key': {'parameter': 'press','at': 1}}},
        ],
        'ops': [
            {'op': 'param.set', 'id': 'splay', 'value': {'min': 0, 'max': 1, 'default': 0}},
            {'op': 'form.set', 'value': {'id': 'orbit', 'target': 'orbitR', 'pivot': [0,0],
              'axes': [{'parameter': 'splay', 'keys': [0,1]}],
              'keys': [{'at': [1], 'value': {'move': [2,-1], 'scale': [.8,1.25], 'angle': 12}}]}},
        ],
        'timeline': {'duration': 1, 'loop': False}, 'keys': {'params': tracks},
    }
    subprocess.run(['node', HERE/'cli.mjs', 'ai', HERE/'examples/face-plan.svg', 'do',
                    '-', '--brief', '--out', path], input=json.dumps(request), text=True, check=True)


CHECK_WINDOWS = """times=>times.map(t=>{
  const {pose}=studio.seek(t),svg=document.querySelector('#drawing svg');
  const pressed=pose.press!==0||pose.gazeX!==0||pose.gazeY!==0;
  let count=0,max=0;
  const shapes=[],lids=[];
  function check(clip,white){
    const gate=svg.getElementById(clip.getAttribute('clip-path').slice(5,-1)).firstElementChild;
    const basis=clip.getScreenCTM().inverse().multiply(white.getScreenCTM());
    const list=gate.transform.baseVal,actual=list.numberOfItems?list.getItem(0).matrix:new DOMMatrix();
    for(const key of 'abcdef')max=Math.max(max,Math.abs(basis[key]-actual[key]));
    return gate.getAttribute('d');
  }
  for(const side of ['L','R']){
    const white=svg.getElementById('white'+side);
    shapes.push(white.getAttribute('d'));
    const lid=white.closest('[clip-path]');
    if(!!lid!==!!pose.blink)throw Error('眼白眨眼裁剪与当前姿势不符 '+t);
    const opening=lid&&check(lid,white);
    lids.push(opening);
    if(lid&&(opening==='M0 0Z')!==(pose.blink===1))throw Error('眼白闭合状态错误 '+t);
    for(const kind of ['iris','pupil','light']){
      const node=svg.getElementById(kind+side);
      let clip=node.closest('[clip-path]');
      if(pressed){
        if(!clip||check(clip,white)!==white.getAttribute('d'))throw Error('眼窗滞后 '+node.id);
        count++;
        clip=clip.parentElement.closest('[clip-path]');
      }
      if((clip&&check(clip,white))!==opening)throw Error('上下眼睑开口不一致 '+t+' '+node.id);
    }
  }
  return {count,max,shapes,lids};
})"""

# Rebind the unshifted artwork. The reference moves each original node directly,
# using the sampled eye-white outline and browser matrices from the current pose.
ORACLE = """async ({times,variant})=>{
  const {mountDrawing}=await import('studio/runtime.mjs');
  const {bindOutline}=await import('studio/outline-forms.mjs');
  const {openExportFrame}=await import('studio/export-frame.mjs');
  const model=studio.snapshot();
  if(variant==='still')delete model.rig.gazes;
  if(variant==='legacy'){delete model.rig.outlines;delete model.rig.forms;}
  const ids=model.rig.eyes.flatMap(e=>[...e.members.iris,...e.members.light]);
  const size={width:512,height:512,readPixels:true};
  // The fixture consists of two monotone cubic arcs. Solve each Y directly
  // by bisection at X, independently of the normalized x solver used in production.
  const {pathSegments}=await import('studio/path-data.mjs');
  function ordinate({from,c1,c2,end},x){
    const at=(i,t)=>from[i]*(1-t)**3+3*c1[i]*t*(1-t)**2+3*c2[i]*t*t*(1-t)+end[i]*t**3;
    let a=0,b=1;
    for(let i=0;i<32;i++){
      const t=(a+b)/2;
      if((at(0,t)<x)===(from[0]<end[0]))a=t;else b=t;
    }
    return at(1,(a+b)/2);
  }
  function independentLid(white,lash,k){
    if(k===1)return 'M0 0Z';
    const [,high,low]=pathSegments(white.getAttribute('d'));
    const transform=white.getScreenCTM().inverse().multiply(lash.getScreenCTM());
    const hi=[],lo=[],u=1-(1-k)**1.28;
    for(let i=0;i<=128;i++){
      const x=-42+84*(.001+.998*i/128);
      const y=ordinate(high,x),bottom=ordinate(low,x);
      const top=new DOMPoint(x,y).matrixTransform(transform).y;
      const end=y+(top-y)/u,lower=bottom+(end-bottom)*k**2.05+2.5*(1-k);
      hi.push([x,Math.min(top,lower)]);lo.push([x,lower]);
    }
    return 'M'+hi.concat(lo.reverse()).map(([x,y])=>x+','+y.toFixed(3)).join('L')+'Z';
  }
  function reference(host,m,options){
    const original=m.rig.outlines??[],eyes=m.rig.eyes,white=new Set(eyes.map(e=>e.aperture));
    const rig={...m.rig,gazes:[],outlines:original.filter(f=>!white.has(f.target))};
    const view=mountDrawing(host,{...m,rig},options),svg=view.svg,node=id=>svg.getElementById(id);
    const make=tag=>svg.ownerDocument.createElementNS(svg.namespaceURI,tag),defs=make('defs');
    svg.prepend(defs);
    const rows=[],lids=[];
    for(const eye of eyes){
      const rule=m.rig.gazes?.find(g=>g.surface===eye.surface);
      const source=node(eye.aperture),rest=source.getAttribute('d');
      const forms=original.filter(f=>f.target===eye.aperture),shape=bindOutline(rest,forms);
      if(forms.length){
        const recipients=[eye.aperture,...eye.members.iris,...eye.members.light].map(id=>{
          const holder=node(id).parentElement,clip=make('clipPath'),path=make('path');
          clip.id='blink-'+id;clip.setAttribute('clipPathUnits','userSpaceOnUse');
          clip.append(path);defs.append(clip);
          return {holder,clip,path};
        });
        lids.push({source,lash:node(eye.members.upper[0]),recipients});
      }
      for(const id of [...eye.members.iris,...eye.members.light]){
        const n=node(id),window=make('g'),clip=make('clipPath'),path=make('path');
        clip.id='oracle-'+id;clip.setAttribute('clipPathUnits','userSpaceOnUse');clip.append(path);defs.append(clip);
        n.before(window);window.append(n);
        rows.push({n,window,clip,path,source,rule,rest,shape,live:forms.length>0});
      }
    }
    function draw(pose,context){
      const report=view.draw(pose,context),p=report.pose;
      for(const {n,window,clip,path,source,rule,rest,shape,live} of rows){
        const d=shape(p);source.setAttribute('d',d);
        const dx=rule?p[rule.x]*rule.travel[0]:0,dy=rule?p[rule.y]*rule.travel[1]:0;
        const space=window.getScreenCTM().inverse().multiply(source.getScreenCTM());
        const track=dx||dy||live&&(d!==rest||(n.id==='irisR'||n.id==='pupilR')&&p.splay!==0);
        if(track){
          path.setAttribute('d',d);path.setAttribute('transform',DOMMatrix.fromMatrix(space).toString());
          window.setAttribute('clip-path','url(#'+clip.id+')');
        }else window.removeAttribute('clip-path');
        // These original eye pieces have no individual transform. Express the
        // displacement as a vector in their current parent, independently of the runtime.
        const delta=new DOMPoint(dx,dy,0,0).matrixTransform(space);
        n.setAttribute('transform','translate('+delta.x+' '+delta.y+')');
      }
      for(const {source,lash,recipients} of lids){
        const d=p.blink?independentLid(source,lash,p.blink):null;
        for(const {holder,clip,path} of recipients){
          if(!d){holder.removeAttribute('clip-path');continue;}
          const matrix=holder.getScreenCTM().inverse().multiply(source.getScreenCTM());
          path.setAttribute('d',d);path.setAttribute('transform',DOMMatrix.fromMatrix(matrix).toString());
          holder.setAttribute('clip-path','url(#'+clip.id+')');
        }
      }
      return report;
    }
    return {svg,draw,get frame(){return view.frame;}};
  }
  const live=await openExportFrame(model,size);
  const expected=await openExportFrame(model,size,null,null,reference);
  let peak=0,over8=0,matrix=0;
  const images={};
  try{
    for(const t of times){
      const a=await live.pixels(t),b=await expected.pixels(t);
      if((t===.375||t===.625)&&variant==='active')images[1000*t]=a.toDataURL().split(',')[1];
      const rgba=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const [x,y]=[rgba(a),rgba(b)];
      for(let i=0;i<x.length;i+=4){
        let delta=Math.abs(x[i+3]-y[i+3]);
        for(let j=i;j<i+3;j++){
          delta=Math.max(delta,Math.abs(Math.round(x[j]*x[i+3]/255)-Math.round(y[j]*y[i+3]/255)));
        }
        peak=Math.max(peak,delta);
        if(delta>8)over8++;
      }
      for(const id of ids){
        const ctm=frame=>frame.svg.getElementById(id).getScreenCTM();
        const p=ctm(live),q=ctm(expected);
        for(const k of 'abcdef')matrix=Math.max(matrix,Math.abs(p[k]-q[k]));
      }
    }
    return {peak,over8,matrix,images};
  }finally{live.close();expected.close();}
}"""

CHECK_COLLAPSE = """async ()=>{
  const {openExportFrame}=await import('studio/export-frame.mjs');
  for(const target of ['orbitR','whiteR']){
    const m=studio.snapshot(),form=m.rig.forms[0];
    form.target=target;form.keys[0].value.scale=[0,1];
    const frame=await openExportFrame(m,{width:512,height:512});
    try{
      for(const t of [.25,.5,.625,.6875,.625,.25]){
        const xml=frame.xml(t);
        const win=frame.svg.getElementById('irisR').closest('[clip-path]');
        const d=frame.svg.getElementById(win.getAttribute('clip-path').slice(5,-1)).firstElementChild.getAttribute('d');
        const flat=t===.5||t===.625;
        if(/NaN|Infinity/.test(xml)||flat!==(d==='M0 0Z'))throw Error('退化眼窗未能恢复 '+target);
        const lid=win.parentElement.closest('[clip-path]');
        if(!lid)continue;
        const gate=frame.svg.getElementById(lid.getAttribute('clip-path').slice(5,-1)).firstElementChild;
        if(flat!==(gate.getAttribute('d')==='M0 0Z'))throw Error('退化眼睑未能恢复 '+target);
      }
    }finally{frame.close();}
  }
}"""


def inspect(page):
    times = [*TIMES, *reversed(TIMES), .5, .125, .625, .125, 0]
    rows = page.evaluate(CHECK_WINDOWS, times)
    assert max(r['max'] for r in rows)<.0001
    assert rows[0]['count']==0 and rows[2]['count']==6
    paths = [(r['shapes'], r['lids']) for r in rows]
    for t, d in zip(times, paths, strict=True):
        assert d==paths[TIMES.index(t)], t
    return paths[:len(TIMES)]


def run(out):
    out.mkdir(exist_ok=False, parents=True)
    original, saved = out/'eyes.json', out/'saved.json'
    make_case(original)
    reports = {}
    with TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
        editor, player = Path(folder)/'editor.html', Path(folder)/'player.html'
        pack(original, editor, 'editor')
        page = open_page(browser, editor, (940,710), False, offline=True)
        expected = inspect(page)
        page.evaluate("studio.dispatch({op:'undo'})")
        assert not page.evaluate('studio.snapshot().rig.outlines?.length')
        page.evaluate("studio.dispatch({op:'redo'})")
        assert inspect(page)==expected
        page.evaluate(CHECK_COLLAPSE)
        dense = [.5+i/256 for i in range(1,96)]
        for times, variants in [(TIMES, ('active','still','legacy')), (dense, ('active','still'))]:
            for variant in variants:
                report = page.evaluate(ORACLE, {'times': times,'variant': variant})
                for stamp, image in report.pop('images').items():
                    if times is TIMES:
                        (out/f'at-{stamp}ms.png').write_bytes(base64.b64decode(image))
                assert report['peak']<=3 and report['matrix']<.0001, (variant, report)
                reports[f'{variant}-{len(times)}']=report
        with page.expect_download() as download:
            page.locator('#save').evaluate('b=>b.click()')
        download.value.save_as(saved)
        page.close()
        pack(saved, player)
        page = open_page(browser, player, (940,710), False, offline=True)
        assert inspect(page)==expected
        page.close()
    for key in ('source','rig','animation'):
        assert json.loads(original.read_bytes())[key]==json.loads(saved.read_bytes())[key]
    for i in [3,5]:
        svg=out/f'at-{int(1000*TIMES[i])}ms.svg'
        run_export(saved, svg, '--width','512','--height','512','--time',str(TIMES[i]))
        root=ElementTree.parse(svg)
        clips={n.get('d') for n in root.findall('.//{*}clipPath/{*}path')}
        shapes,lids=expected[i]
        for side,d,lid in zip('LR',shapes,lids,strict=True):
            assert root.find(".//*[@id='white"+side+"']").get('d')==d
            assert d in clips and (not lid or lid in clips)
    print(json.dumps(reports))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out',type=Path)
    run(parser.parse_args().out)
