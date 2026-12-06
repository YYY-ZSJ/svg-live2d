"""Make a vector pattern from an editable source path at its original position in paint order."""
from repair_backing import create


def sampled_path(target,parent,view):
    x,y,w,h=view
    bounds={'x':str(x),'y':str(y),'width':str(w),'height':str(h)}
    defs=target+'-material';tile=target+'-tile';geometry=target+'-geometry'
    source=create('g',geometry,parent,{'opacity':'0','pointer-events':'all'})
    source['before']=target
    # The editable path still receives pointer hits, carries the same ancestry and provides
    # the only copy of the geometry to the paint. The painted rectangle lets clicks through.
    paint=create('rect',target+'-display',parent,{**bounds,'fill':f'url(#{tile})','pointer-events':'none'})
    paint['before']=geometry
    return [create('defs',defs,parent),create('pattern',tile,defs,{**bounds,'patternUnits':'userSpaceOnUse',
            'viewBox':f'{x} {y} {w} {h}','preserveAspectRatio':'none'}),source,
            {'op':'reparent','id':target,'parent':geometry,'keepLocal':True},
            create('use',target+'-ink',tile,{'href':'#'+target}),paint]
