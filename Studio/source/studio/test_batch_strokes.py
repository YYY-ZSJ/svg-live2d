"""静态图集应覆盖伸缩腿圆端、方端和变换后的斜接，无法界定的越界仍回退。"""
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, sync_playwright


BUILD = """
import {blankProject} from './project-settings.mjs';
import {pack} from './storage.mjs';
import fs from 'node:fs';
const m=blankProject('支撑',400,300);
const stroke={fill:'none',stroke:'#598aff','stroke-width':'34','stroke-linecap':'round'};
m.source.svg.push(
  ['g',{id:'spring',transform:'translate(68 62)'},
    ['path',{...stroke,d:'M0 0V45'}],['path',{...stroke,d:'M0 0V45','stroke-width':'29',stroke:'#183480'}]],
  ['g',{id:'brace',transform:'translate(280 142)'},
    ['path',{...stroke,d:'M-15 45L0 0L15 45',transform:'matrix(-1.6 .45 .7 1.45 0 0)',
      'stroke-linejoin':'miter','stroke-miterlimit':'4','stroke-width':'26'}]],
  ['g',{id:'cap',transform:'translate(106 204)'},
    ['path',{...stroke,d:'M-12 -12L12 12',transform:'scale(3 1.5)','stroke-linejoin':'bevel','stroke-linecap':'square'}]]);
fs.writeFileSync(process.argv[1],pack(m,'release'));
"""

CHECK = """async()=>{
  const {compileAtlas,maxMip}=await import('studio/batch-atlas.mjs');
  const {openSurfacePlan}=await import('studio/open-surface-plan.mjs');
  const {layerSampler}=await import('studio/batch-raster.mjs');
  const {model}=svgLive2D;
  const plan=openSurfacePlan(model,{batch:true}),{svg}=plan,sample=layerSampler(svg);
  const checks=[];
  try{
    for(const scale of [1,2]){
      const {layers,pages}=await compileAtlas(model,scale,2048);
      const w=400*scale,h=300*scale;
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      for(const {target,page,region,origin} of layers){
        const raw=await sample(svg,{x:0,y:0,w,h,step:1/scale},[svg.getElementById(target)]);
        const {x,y,width,height}=region,[u,v]=origin.map(n=>Math.round(n*scale));
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(pages[page],x,y,width,height,u,v,width,height);
        const saved=ctx.getImageData(0,0,w,h).data,margin=1<<maxMip;
        let filled=0,edge=0,max=0,diff=0;
        for(let i=0;i<w*h;i++){
          const a=raw[4*i+3],b=saved[4*i+3],col=i%w-u,row=Math.floor(i/w)-v;
          if(a)filled++;
          if(b&&(col<margin||col>=width-margin||row<margin||row>=height-margin))edge++;
          max=Math.max(max,Math.abs(a-b));diff+=Math.abs(a-b);
        }
        checks.push({target,scale,filled,edge,max,mae:diff/filled});
      }
    }
  }finally{plan.close();}
  const errors={};
  for(const kind of ['filter','ancestor','fixed','marker','huge']){
    const m=structuredClone(model),source=m.source.svg,group=source.find(n=>n[1]?.id==='spring'),path=group[2][1];
    if(kind==='filter')group[1].filter='blur(1px)';
    if(kind==='ancestor')source[1].filter='blur(1px)';
    if(kind==='fixed')path['vector-effect']='non-scaling-stroke';
    if(kind==='marker'){
      source.push(['defs',{},['marker',{id:'tip'},['circle',{cx:'1',cy:'1',r:'1'}]]]);
      path['marker-end']='url(#tip)';
    }
    if(kind==='huge')path['stroke-width']='100000';
    try{await compileAtlas(m,1,2048);}catch(e){errors[kind]=e.message}
  }
  return {checks,errors};
}"""


class BatchStrokes(unittest.TestCase):
    def test_stroke_bounds(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            html = Path(tmp)/'wide.html'
            subprocess.run(['node', '--input-type=module', '-e', BUILD, html], cwd=HERE, check=True)
            page = browser.new_page(offline=True, viewport={'width':400, 'height':300})
            page.goto(html.as_uri() + '?render=webgl&clean=1&autoplay=0')
            page.wait_for_function('!!window.svgLive2D')
            self.assertEqual(page.locator('#engine').text_content(), 'WebGL 2')
            result = page.evaluate(CHECK)
        self.assertEqual(len(result['checks']), 6)
        for check in result['checks']:
            with self.subTest(target=check['target'], scale=check['scale']):
                self.assertGreater(check['filled'], 500)
                self.assertEqual(check['edge'], 0)
                # A diagonal can have different edge coverage in a smaller SVG viewport.
                self.assertLessEqual(check['max'], 0 if check['target']=='spring' else 48)
                self.assertLess(check['mae'], 1)
        for name in ('filter', 'ancestor', 'fixed', 'marker'):
            self.assertIn('保留描边或滤镜边界 spring', result['errors'][name])
        self.assertIn('采样区超出预算', result['errors']['huge'])


if __name__=='__main__':
    unittest.main()
