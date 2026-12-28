"""按实际动画网格输出原画笔触或材质组的独立透明 PNG 校样。"""
import argparse
import base64
from contextlib import contextmanager
import io
import json
import math
from pathlib import Path
import tempfile

from PIL import Image
from ink_proof_raster import MaterialProof
from observe import HERE,browser_for,open_page,pack,sync_playwright


@contextmanager
def proof_stage(browser,html,surface,stroke,width,material_width,*,contour=False):
    if width<1 or material_width<1:raise ValueError('画幅宽度需要正整数')
    if contour and material_width!=width*2:raise ValueError('轮廓校样需要材料宽度为输出宽度的两倍')
    page=open_page(browser,html,(1024,768),False)
    try:
        script=(HERE/'ink-proof-stage.mjs').read_text(encoding='utf8')
        options=dict(surface=surface,stroke=stroke,width=width,materialWidth=material_width)
        stage=page.evaluate_handle('('+script+'\n)',options)
        info=stage.evaluate('s=>s.info')
        texture=base64.b64decode(stage.evaluate('s=>s.texture'))
        with Image.open(io.BytesIO(texture)) as image:
            paint=MaterialProof(image,info['uv'],info['triangles'])
        size=(width,info['height'])
        renderer=paint
        if contour:
            from ink_proof_contours import ContourProof
            renderer=ContourProof(paint)

        def draw(time):
            if not 0<=time<=info['duration']:raise ValueError('校样时刻超出动作范围')
            frame=stage.evaluate('(s,t)=>s.frame(t)',time)
            return renderer.draw(frame['pixels'],size),frame['map']

        settings=dict(**options,height=size[1],grid=info['grid'],duration=info['duration'],contour=contour,
                      identity=info['identity'],sourceAlphaPeak=paint.peak,referenceHeight=info['referenceHeight'],
                      uncoveredSourcePixels=paint.uncovered,triangles=len(info['triangles']))
        yield settings,draw
    finally:
        page.close()


def ticks(duration,start,end,fps):
    if not 0<=start<=duration:raise ValueError('起点超出动作范围')
    if fps is None:
        if end is not None:raise ValueError('指定结束时刻需要 --fps')
        yield start
        return
    end=duration if end is None else end
    if not start<=end<=duration:raise ValueError('终点超出动作范围')
    if not math.isfinite(fps) or fps<=0:raise ValueError('帧率需要正数')
    for i in range(math.floor((end-start)*fps+1e-9)+1):
        yield min(end,start+i/fps)


def sequence(browser,html,out,args):
    records=[]
    with proof_stage(browser,html,args.surface,args.stroke,args.width,args.material_width,contour=args.contour) as (settings,draw):
        if args.check and settings['height']*2!=settings['referenceHeight']:
            raise ValueError('取景高度取整后无法精确对位，请改用保持原图比例的整数画幅')
        for i,t in enumerate(ticks(settings['duration'],args.start,args.end,args.fps)):
            file=f'ink-{i:06d}.png'
            try:
                image,_=draw(t)
            except Exception as error:
                raise ValueError(f'{t:.6f} 秒的网格无法校样，{error}') from error
            image.save(out/file,compress_level=1)
            records.append(dict(time=t,file=file))
    report=dict(**settings,fps=args.fps,frames=records,
        scope='原画静态材质沿网格运动，未合成遮挡、动态换色、换装及其他图层')
    (out/'ink-proof.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    return report


def export(args):
    if args.check and not args.contour:raise ValueError('--check 需与 --contour 一起使用')
    target=args.output.resolve()
    if target.exists():raise FileExistsError('输出位置已存在，请使用新目录')
    target.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        html=Path(temp)/'player.html'
        pack(args.project,html)
        out=Path(temp)/'proof'
        out.mkdir()
        with sync_playwright() as api,browser_for(api) as browser:
            report=sequence(browser,html,out,args)
            if args.check:
                reference=out/'reference'
                reference.mkdir()
                options=argparse.Namespace(**vars(args))
                options.width,options.contour,options.check=args.material_width,False,False
                sequence(browser,html,reference,options)
        if args.check:
            from ink_proof_check import check
            result=check(out,reference)
            report['comparison']=result
            (out/'coverage-check.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8',newline='\n')
        out.rename(target)
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('project',type=Path,help='Studio 工程')
    p.add_argument('output',type=Path,help='新建输出目录')
    p.add_argument('--surface',required=True,help='绑定网格、曲面或链接材质的 SVG 对象 ID')
    p.add_argument('--stroke',help='表面内的原画路径或子组 ID，省略时输出整组')
    p.add_argument('--width',type=int,required=True,help='透明 PNG 目标宽度')
    p.add_argument('--material-width',type=int,required=True,help='在原稿取景范围内的材料采样宽度')
    p.add_argument('--contour',action='store_true',help='按两倍材料采样恢复细纹和透明间隙，保留总透明量')
    p.add_argument('--check',action='store_true',help='另存双倍投影到 reference，逐帧复核落盘 PNG 并输出覆盖摘要')
    p.add_argument('--start',type=float,default=0,help='首帧秒数或单帧时刻')
    p.add_argument('--end',type=float,help='末帧上限，落在帧格上时包含该帧')
    p.add_argument('--fps',type=float,help='指定后按帧率导出序列，默认仅首帧')
    try:
        r=export(p.parse_args())
    except (OSError,ValueError) as error:
        p.error(str(error))
    if 'comparison' in r:
        print(json.dumps(dict(**r['comparison'],uncoveredSourcePixels=r['uncoveredSourcePixels']),separators=(',',':')))
        raise SystemExit(0 if r['comparison']['coverageChecks'] else 1)
    print(f"{len(r['frames'])} 帧，{r['width']} × {r['height']}，未被网格覆盖的原画像素 {r['uncoveredSourcePixels']}")
    print(r['scope'])
