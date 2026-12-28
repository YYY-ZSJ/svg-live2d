"""Check the filter and offscreen WebGL passes against area coverage and W3C color equations."""
import argparse
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
from benchmark_batch import FLAGS
from observe import HERE, open_page, pack, sync_playwright
from test_material_browser import asset
from test_export_media import pixels

INIT="""async()=>{
  document.getElementById('toggle').click();
  const {model,actors,createInstance,createBatch}=svgLive2D;
  actors.splice(0).forEach(a=>a.dispose());
  const {loadModel}=await import('studio/web-runtime.mjs');
  const w=240,h=160;
  document.body.replaceChildren();
  function host(){
    const div=document.createElement('div');document.body.append(div);
    div.style.cssText='position:fixed;inset:0;width:'+w+'px;height:'+h+'px;display:grid';
    return div;
  }
  const svg=host(),gpu=host(),c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const points=[[18,46],[42,46],[62,46],[98,46],[62,24],[62,8]];
  function samples(data,flip){
    return points.map(([x,y])=>{
      const index=(flip?h-1-y*2:y*2)*w*4+x*8;
      const [r,g,b,a]=data.slice(index,index+4),k=flip?1:a/255;
      return [r*k,g*k,b*k,a];
    });
  }
  window.inspectPart=async ([mode,alphaMode,heavy,source])=>{
    const m=structuredClone(model);
    Object.assign(m.rig.composites[0],{mode,alphaMode});
    if(heavy){
      m.rig.composites[0].alpha=1;
      m.source.svg.find(n=>n?.[1]?.id==='base')[1].opacity='.88';
    }
    if(source){
      const art=m.source.svg,locks=art.find(n=>n?.[1]?.id==='locks');
      if(source==='stylesheet')art.push(['style',{},'#locks{mix-blend-mode:'+mode+' !important}']);
      else locks[1].style='mix-blend-mode:'+mode;
      if(source==='anonymous')delete locks[1].id;
      if(source==='wrapper')m.rig.composites[0].mode='screen';
      else{
        const alpha=String(m.rig.composites[0].alpha);
        m.rig.composites=[];
        if(source!=='opacity')locks[1].opacity=alpha;
        if(['isolate','opacity','auto'].includes(source)){
          const attrs=source==='opacity'?{opacity:alpha}:{style:'isolation:'+source};
          art.splice(art.indexOf(locks),1,['g',{id:'parent',...attrs},locks]);
        }
      }
    }
    const frozen=loadModel(m),actor=createInstance(frozen,{host:svg}),batch=await createBatch(frozen,{host:gpu});
    try{
      const b=batch.add(),gl=batch.canvas.getContext('webgl2'),raw=new Uint8Array(w*h*4);
      const stats=batch.render();
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw);
      const error=gl.getError();
      const xml=new XMLSerializer().serializeToString(actor.svg);
      const image=new Image(),url=URL.createObjectURL(new Blob([xml],{type:'image/svg+xml'}));
      try{
        image.src=url;await image.decode();ctx.clearRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
      }finally{URL.revokeObjectURL(url);}
      const flat=ctx.getImageData(0,0,w,h).data;
      let max=0,sum=0,bad=0;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=(y*w+x)*4,v=((h-1-y)*w+x)*4;
        let delta=0;
        for(let j=0;j<4;j++)delta=Math.max(delta,Math.abs(flat[u+j]*(j===3?1:flat[u+3]/255)-raw[v+j]));
        sum+=delta;max=Math.max(max,delta);if(delta>24)bad++;
      }
      return {stats,error,gl:samples(raw,true),svg:samples(flat,false),max,mean:sum/(w*h),bad};
    }finally{batch.dispose();actor.dispose();}
  };
}"""


def color(mode,s,d):
    if mode=='normal':
        return s
    if mode=='add-glow':
        return s+d
    if mode in ('hue','color','luminosity','saturation'):
        lum=lambda c:np.dot(c,[.30,.59,.11])
        if mode=='luminosity':
            s,d=d,s
        l=lum(d)
        if mode=='saturation':
            s=(d-min(d))*np.ptp(s)/np.ptp(d)
        if mode=='hue':
            s=(s-min(s))*np.ptp(d)/np.ptp(s)
        c=s+l-lum(s)
        low,high=min(c),max(c)
        if low<0:
            c=l+(c-l)*l/(l-low)
        if high>1:
            c=l+(c-l)*(1-l)/(high-l)
        return c
    hard=lambda a,b:np.where(a<=.5,2*a*b,1-2*(1-a)*(1-b))
    kernel=np.where(d<=.25,((16*d-12)*d+4)*d,np.sqrt(d))
    out={'add':s+d,'darken':np.minimum(s,d),'lighten':np.maximum(s,d),
         'multiply':s*d,'screen':s+d-s*d,'color-burn':1-(1-d)/s,'color-dodge':d/(1-s),
         'linear-burn':s+d-1,'linear-light':2*s+d-1,'difference':np.abs(d-s),'exclusion':s+d-2*s*d,
         'overlay':hard(d,s),'hard-light':hard(s,d),
         'soft-light':np.where(s<=.5,d-(1-2*s)*d*(1-d),d+(2*s-1)*(kernel-d))}
    return np.clip(out[mode],0,1)


def reference(mode,op,heavy):
    s=np.array([194,105,50])/255
    d=np.array([66,138,206])/255
    blend=None if mode=='plus-lighter' else color(mode,s,d)
    def at(a,b):
        if mode=='plus-lighter':
            return 255*np.minimum(1,np.r_[s*a+d*b,a+b])
        if op=='out':
            return 255*np.r_[d*b*(1-a),b*(1-a)]
        overlap={'over':a*b,'atop':a*b,'conjoint':min(a,b),'disjoint':max(0,a+b-1)}[op]
        new=0 if op=='atop' else a-overlap
        alpha=new+b
        rgb=new*s+(b-overlap)*d+blend*overlap
        return 255*np.r_[np.minimum(alpha,rgb),alpha]
    a,b,c=(.5,.88,.75) if heavy else (.3,.42,.45)
    return np.array([at(0,b),at(a,b),at(c,b),at(a,0),at(0,b),at(c,0)])


def fixture(folder):
    source=folder/'part.json'
    src="""import {parts,modes,alphas} from './test_parts_fixture.mjs';
    console.log(JSON.stringify([parts(),modes,alphas]))"""
    m,modes,alphas=json.loads(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
    source.write_text(json.dumps(m),encoding='utf8')
    return source,modes,alphas


def cases(modes,alphas):
    for heavy in (False,True):
        for op in alphas:
            for mode in modes:
                yield mode,op,heavy,None,mode
        for mode in [*modes,'plus-lighter']:
            if mode not in ('linear-burn','linear-light','add','add-glow'):
                yield mode,'over',heavy,'inline',mode
        for origin,expected in [('stylesheet','multiply'),('auto','multiply'),('isolate','normal'),
                                ('anonymous','multiply'),('wrapper','screen'),('opacity','multiply' if heavy else 'normal')]:
            yield 'multiply','over',heavy,origin,expected


def matrix(browser,folder,out=None):
    source,modes,alphas=fixture(folder)
    subprocess.run(['node',HERE/'cli.mjs','sdk',source,folder/'sdk'],check=True,stdout=subprocess.DEVNULL)
    page=browser.new_page(viewport=dict(width=240,height=160))
    page.goto((folder/'sdk/index.html').as_uri())
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate(INIT)
    rows=[]
    for mode,op,heavy,origin,expected in cases(modes,alphas):
        result=page.evaluate('o=>inspectPart(o)',[mode,op,heavy,origin])
        ref=reference(expected,op,heavy)
        errors={k:float(abs(np.array(result[k])-ref).max()) for k in ['gl','svg']}
        rows.append(dict(heavy=heavy,mode=mode,alphaMode=op,source=origin,probeErrors=errors,
            max=result['max'],mean=result['mean'],over24=result['bad'],error=result['error']))
    page.close()
    summary=dict(chrome=browser.version,size=[240,160],probesPerMode=6,count=len(rows),stats=result['stats'],
                 maxGl=max(r['probeErrors']['gl'] for r in rows),maxSvg=max(r['probeErrors']['svg'] for r in rows),
                 maxMean=max(r['mean'] for r in rows),worstPixelsOver24=max(r['over24'] for r in rows))
    print(summary,flush=True)
    if out:
        out.write_text(json.dumps(dict(summary=summary,results=rows),indent=2),encoding='utf8')
    for r in rows:
        assert r['error']==0 and max(r['probeErrors'].values())<5 and r['mean']<4 and r['over24']<60,r


class PartInteractionTest(unittest.TestCase):
    def test_control_reorder_and_static_output(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,api.chromium.launch(channel='chrome',args=FLAGS) as browser:
            folder=Path(tmp)
            source,_,_=fixture(folder)
            editor=folder/'editor.html'
            pack(source,editor,'editor')
            p=open_page(browser,editor,(1340,900),False)
            p.set_default_timeout(10000)
            panel=p.get_by_label('建模类别').locator('xpath=ancestor::details[1]')
            panel.locator('summary').first.click()
            p.get_by_label('建模类别').select_option('composite')
            p.get_by_label('建模条目').select_option('hair')
            fields=panel.get_by_text('部件离屏合成',exact=True).locator('..')
            get=lambda k:fields.locator('[data-'+k+']')
            get('color').select_option('multiply')
            get('alpha').select_option('atop')
            get('preview').click()
            self.assertEqual(p.evaluate("studio.snapshot().rig.composites[0].alphaMode"),'over')
            get('save').click()
            self.assertEqual(p.evaluate("studio.snapshot().rig.composites[0].alphaMode"),'atop')
            png=lambda t:pixels(asset(p,time=t,width=720,height=480))
            baseline=png(0)
            self.assertEqual(baseline[46*6,98*6,3],0)
            self.assertEqual(baseline[46*6,62*6,3],107)
            self.assertFalse(np.array_equal(baseline,png(1)))
            self.assertTrue(np.array_equal(baseline,png(2)))
            p.evaluate("""studio.dispatch({op:'order.set',value:{id:'swap',parent:'drawing',
                parameter:'strength',targets:['locks','base'],range:[.9,1]}})""")
            self.assertFalse(np.array_equal(png(0),baseline))
            p.evaluate("studio.dispatch({op:'undo'})")
            self.assertTrue(np.array_equal(baseline,png(0)))
            p.evaluate("studio.load(studio.snapshot())")
            self.assertTrue(np.array_equal(baseline,png(0)))
            (folder/'image.svg').write_bytes(asset(p,format='svg',time=0,width=720,height=480))
            view=browser.new_page(viewport={'width':720,'height':480})
            view.goto((folder/'image.svg').as_uri())
            img=pixels(view.screenshot(omit_background=True))
            np.testing.assert_allclose(img[46*6,62*6],baseline[46*6,62*6],atol=3)
            view.close()
            p.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path',type=Path)
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    flags=FLAGS if args.software else [v for v in FLAGS if v!='--disable-gpu']
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,api.chromium.launch(channel='chrome',args=flags) as browser:
        matrix(browser,Path(tmp),args.path)
