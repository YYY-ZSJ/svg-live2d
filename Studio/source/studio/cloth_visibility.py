"""Read independent paint/shape/foreground coverage in the registered display pixels."""
import base64

import numpy as np
from test_export_media import pixels


def layers(page,view,c,times):
    data=page.evaluate("""async ([v,c,times])=>{
      const {openExportFrame}=await import('studio/export-frame.mjs');
      const {foregroundNeighbors,sampleAlpha,relativeSpace}=await import('studio/exposure-render.mjs');
      const frame=await openExportFrame(studio.snapshot(),v);const [x,y,w,h]=v.view;
      const grid={x,y,w:v.width,h:v.height,step:w/v.width};
      if(Math.abs(grid.step-h/v.height)>1e-8)throw Error('验收需等比例取景');
      const canvas=document.createElement('canvas');canvas.width=v.width;canvas.height=v.height;
      const ctx=canvas.getContext('2d'),image=ctx.createImageData(v.width,v.height),rows=[];
      function pack(arrays){
        for(let i=0;i<grid.w*grid.h;i++){
          for(let ch=0;ch<3;ch++)image.data[4*i+ch]=arrays[ch][i];
          image.data[4*i+3]=255;
        }
        ctx.putImageData(image,0,0);return canvas.toDataURL();
      }
      let restFront;
      try{for(const time of times){
        frame.render(time);const svg=frame.svg,back=svg.getElementById('reviewed-garment'),front=svg.getElementById('moving-detail');
        const ids=[c.material,...[...back.querySelectorAll('path')].map(p=>p.id).filter(i=>i.endsWith('-completion'))];
        const alpha=(include,geometry=[])=>sampleAlpha(svg,svg,grid,include,[],false,null,geometry);
        const [geometry,paint,cover]=await Promise.all([alpha([back],ids),alpha([back]),alpha(foregroundNeighbors(svg,back))]);
        if(time===0){const a=await alpha([front]);restFront=pack([a,a,a]);}
        rows.push({map:relativeSpace(svg,back),image:pack([geometry,paint,cover])});
      }return {rows,restFront};}finally{frame.close();}
    }""",[view,c,times])
    decode=lambda text:pixels(base64.b64decode(text.split(',')[1]))
    return [(r['map'],decode(r['image'])[:,:,:3]) for r in data['rows']],decode(data['restFront'])[:,:,0]


def in_region(view,roi,frame,neutral,rest_front):
    w,h=view['width'],view['height'];x,y,vw,vh=view['view']
    ys,xs=np.mgrid[:h,:w];xg=x+(xs+.5)*vw/w;yg=y+(ys+.5)*vh/h
    a,b,c,d,e,f=frame
    # Map current pixel centres to the back's rest material coordinates.
    det=a*d-b*c;lx=(d*(xg-e)-c*(yg-f))/det;ly=(-b*(xg-e)+a*(yg-f))/det
    inside=np.zeros((h,w),bool)
    for i,(x0,y0) in enumerate(roi):
        x1,y1=roi[(i+1)%len(roi)]
        if y1!=y0:inside^=((y0>ly)!=(y1>ly))&(lx<(x1-x0)*(ly-y0)/(y1-y0)+x0)
    a,b,c,d,e,f=neutral
    # Nearest display-centre sample at rest. Quantization is at most half a display pixel per axis.
    rx=np.floor((a*lx+c*ly+e-x)*w/vw).astype(int);ry=np.floor((b*lx+d*ly+f-y)*h/vh).astype(int)
    incl=(rx>=0)&(rx<w)&(ry>=0)&(ry<h)
    initial=np.zeros((h,w),np.int32);initial[incl]=rest_front[ry[incl],rx[incl]]
    return inside,initial


def largest(mask):
    from cv2 import connectedComponentsWithStats
    count,_,stats,_=connectedComponentsWithStats(mask.astype('uint8'),connectivity=8)
    return int(stats[1:,4].max()) if count>1 else 0


def premultiplied(image):
    result=image.copy();result[:,:,:3]=(result[:,:,:3]*result[:,:,3,None]+127)//255
    return result


def score(expected,painted,truth,proposed,inside,initial):
    geometry,alpha,front=truth.transpose(2,0,1);candidate,source,_=proposed.transpose(2,0,1)
    changed=np.abs(premultiplied(expected)-premultiplied(painted)).max(axis=2)>8
    show=inside&(initial>=254)&(front<=4)
    visible_truth=show&(alpha>8)
    hole=visible_truth&(geometry>=128)&(candidate<128)
    under=visible_truth&(alpha-source>8)
    soft=(alpha>8)&(alpha<247)
    geometry_error=show&(np.abs(geometry-candidate)>8)
    alpha_error=show&~geometry_error&(np.abs(alpha-source)>8)
    color=show&changed&~geometry_error&~alpha_error
    n=lambda v:int(v.sum())
    return {'roiPixels':n(inside),'displayMismatch':n(changed&inside),
        'displayMismatchFraction':n(changed&inside)/n(inside),'newlyExposed':n(show),
        'uncertainTranslucentForeground':n(inside&(initial>=254)&(front>4)&(front<251)),
        'nearTransparentMaterial':n(show&(geometry>=128)&(alpha<=8)),
        'opaqueReferenceMaterial':n(show&(alpha>=247)),'softReferenceMaterial':n(show&soft),
        'missingFootprint':n(hole),'largestConnectedHole':largest(hole),
        'opaqueReferenceMissing':n(hole&(alpha>=247)),'softReferenceMissing':n(hole&soft),
        'alphaDeficit':n(under),'largestConnectedAlphaDeficit':largest(under),
        'extraFootprint':n(show&(geometry<128)&(candidate>=128)),
        'softBoundaryMismatch':n(geometry_error&((geometry>4)&(geometry<251)|(candidate>4)&(candidate<251))),
        'displayMismatchByCause':{'shapeEdge':n(geometry_error&changed),'paintAlpha':n(alpha_error&changed),
                                  'colorOnly':n(color),'outsideNewExposure':n(inside&changed&~show)}}
