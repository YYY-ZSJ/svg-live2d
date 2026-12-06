"""Check a native single paint for the previously registered shared silhouette."""
import argparse
import json
from pathlib import Path

from repair_backing import BACK, CASE, DONOR, backing_bindings, create, run
from verify_shared_paint_range import verify


def single_coat(model,geometry,design,page):
    split=page.evaluate((CASE/'shared_paint_geometry.js').read_text(encoding='utf8'),{
        'donor':page.evaluate('id=>studio.inspect(id).attrs.d',DONOR),'rims':geometry['footprints'],
        'bridge':geometry['stationary'],'outerStart':4,'firstMoving':102,'afterMoving':120,'rimWidth':7,'inset':1})
    parent='native-g-1';defs='paint-boundaries';fixed='retained-hair-contour';clip='shared-black-contours'
    x,y,w,h=model['view'];carrier=f'M{x-1} {y-1}h{w+2}v{h+2}h{-w-2}Z '+split['opening']
    steps=[create('defs',defs,parent),create('path',fixed,parent,{'d':split['fixed'],'fill':'none'}),
           create('path',BACK,parent,{'d':split['moving'],'fill':'none'}),create('clipPath',clip,defs,{'clipPathUnits':'userSpaceOnUse'}),
           create('use','stationary-contour',clip,{'href':'#'+fixed}),create('use','articulated-contour',clip,{'href':'#'+BACK}),
           {'op':'attr','id':DONOR,'name':'d','value':carrier},{'op':'attr','id':DONOR,'name':'fill-rule','value':'evenodd'},
           {'op':'attr','id':DONOR,'name':'clip-path','value':f'url(#{clip})'}]
    steps.extend(backing_bindings(model,design,'静止和活动边界共用一次原生 SVG 填色。活动外缘取原路径第 102–119 段。背侧参考原有六圈及末珠，并限于原色内部；固定孔保留原来的三段曲线与直线。'))
    return {'op':'batch','commands':steps}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--skip-delivery',action='store_true');args=parser.parse_args()
    if (args.output/'checks.json').exists():
        parser.error('请选择新的输出目录，以保留已经记录的测量')
    gates=run(args.output.resolve(),not args.skip_delivery,single_coat)
    gates.update(verify(args.output.resolve()))
    print(json.dumps(gates));raise SystemExit(0 if all(gates.values()) else 1)
