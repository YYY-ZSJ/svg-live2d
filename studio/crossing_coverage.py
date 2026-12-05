"""Measure the original SVG curve alone on a fixed output pixel grid. No character colors or order images enter the cache."""
import argparse
import base64
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import HERE,browser_for


def scanlines(alpha):
    runs=[]
    for y,row in enumerate(alpha):
        edges=np.flatnonzero(np.r_[True,row[1:]!=row[:-1],True])
        for x,end in zip(edges[:-1],edges[1:]):
            if row[x]:runs.append([y,int(x),int(end),int(row[x])])
    return runs


def measure(file,rule_id,width,height):
    if not all(0<n<=8192 for n in (width,height)):raise ValueError('输出宽高应在 1–8192 像素内')
    m=json.loads(file.read_bytes());r=next((r for r in m['rig'].get('crossings',[]) if r['id']==rule_id),None)
    if not r or not r.get('stencil'):raise ValueError('请选择已有的曲线绘序规则')
    identity=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(file)]))['sha256']
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        svg=Path(tmp)/'source.svg'
        subprocess.run(['node',str(HERE/'cli.mjs'),'svg',str(file),str(svg)],check=True,stdout=subprocess.DEVNULL)
        page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,offline=True)
        page.goto(svg.as_uri())
        module='data:text/javascript;base64,'+base64.b64encode((HERE/'crossing-coverage.mjs').read_bytes()).decode('ascii')
        geometry=page.evaluate("""async ([r,view,w,h,url])=>{
          const root=document.documentElement;root.setAttribute('viewBox',view.join(' '));root.setAttribute('width',w);root.setAttribute('height',h);
          const clip=root.getElementById(r.stencil),p=root.id===r.parent?root:root.getElementById(r.parent);
          const {clipSampleShape}=await import(url),shape=clipSampleShape(clip);
          if(!p||!shape)throw Error('本尺寸采样需要仅含一条原生静止路径的父局部裁剪。复杂轮廓可以直接使用矢量绘序。');
          const m=p.getScreenCTM(),local=root.getScreenCTM().inverse().multiply(m),terms=v=>[v.a,v.b,v.c,v.d,v.e,v.f];
          const path=document.createElementNS(root.namespaceURI,'path');path.setAttribute('d',shape.d);
          if(shape.cssPath&&shape.cssPath!=='none')path.style.d=shape.cssPath;
          path.setAttribute('fill-rule',shape.rule);path.setAttribute('transform','matrix('+terms(local).join(' ')+')');
          path.style.fill='white';path.style.stroke='none';
          // A clean root preserves the original camera and removes decorative backgrounds, filters and inherited paint.
          const fresh=document.createElementNS(root.namespaceURI,'svg');
          for(const k of ['width','height','viewBox','preserveAspectRatio'])if(root.hasAttribute(k))fresh.setAttribute(k,root.getAttribute(k));
          fresh.append(path);root.replaceWith(fresh);return {matrix:terms(m),shape};
        }""",[r,m['view'],width,height,module])
        alpha=np.asarray(Image.open(BytesIO(page.screenshot(omit_background=True))).convert('RGBA'))[:,:,3]
        renderer='Chromium '+browser.version;page.close()
    return {'schema':1,'rule':rule_id,'parent':r['parent'],'stencil':r['stencil'],'sourceFingerprint':identity,
            'renderer':renderer,'pixels':[width,height],**geometry,'runs':scanlines(alpha)}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--rule',required=True);p.add_argument('--width',type=int,required=True);p.add_argument('--height',type=int,required=True)
    a=p.parse_args()
    if a.output.resolve()==a.project.resolve():p.error('输出应使用独立文件')
    cache=measure(a.project,a.rule,a.width,a.height)
    a.output.write_text(json.dumps(cache,ensure_ascii=False,separators=(',',':')),encoding='utf8',newline='\n')
    print(json.dumps({'pixels':cache['pixels'],'runs':len(cache['runs'])}))
