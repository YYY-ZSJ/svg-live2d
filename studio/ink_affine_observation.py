"""Compare each material triangle with an independent native render at the same pixel density."""
from collections import Counter
from ink_full_reference import FullReference
import math

import numpy as np

from hair_fork_metrics import premul,sample
from test_hair_fork_authored import capture
from test_ink_positions import anchors,crossings

INSTALL="""([columns,rows,side])=>{
  const root=document.documentElement,ns=root.namespaceURI,tag=name=>document.createElementNS(ns,name);
  const defs=tag('defs'),paint=tag('g');paint.id='independent-paint';
  for(const child of [...root.children])if(child.localName==='defs')defs.append(...child.children);else paint.append(child);
  root.replaceChildren(defs);defs.append(paint);
  root.setAttribute('width',columns*side);root.setAttribute('height',rows*side);
  root.setAttribute('viewBox',[0,0,columns*side,rows*side].join(' '));const tiles=[];
  window.referenceTiles=items=>items.forEach(([box,m],i)=>{
    if(!tiles[i]){const svg=tag('svg'),use=tag('use');
      svg.setAttribute('x',side*(i%columns));svg.setAttribute('y',side*Math.floor(i/columns));
      svg.setAttribute('width',side);svg.setAttribute('height',side);use.setAttribute('href','#independent-paint');
      svg.append(use);root.append(svg);tiles[i]=[svg,use];}
    const [svg,use]=tiles[i];svg.setAttribute('viewBox',box.join(' '));use.setAttribute('transform','matrix('+m.join(' ')+')');
  });
}"""


def unique_hit(image,point,direction,steps,level,sign):
    xy=point[None,:]+steps[:,None]*direction
    values=sample(image,xy,[0,0,image.shape[1],image.shape[0]])[:,3]
    hits=crossings(steps,values,level,sign)
    return None if not hits.size else float(hits[np.argmin(abs(hits))]),int(hits.size)


def corners_clear(xy,triangle,gap):
    sides=np.roll(triangle,-1,axis=0)-triangle
    normals=np.column_stack([-sides[:,1],sides[:,0]])/np.linalg.norm(sides,axis=1)[:,None]
    if np.dot(normals[0],triangle[2]-triangle[0])<0:normals=-normals
    margins=np.einsum('pij,ij->pi',xy[:,None]-triangle[None],normals)
    return margins.min(axis=1)>=gap


def metrics(values):
    return {'n':len(values),'p95':float(np.percentile(values,95)) if values else None,'max':max(values,default=None)}


def observe(browser,work,spec,cfg,path,ref,rest,frame,side,full_group=None):
    sites=anchors(spec,cfg,ref,rest);count=len(sites);columns=min(8,max(1,count));rows=math.ceil(count/columns)
    if full_group:
        oracle=FullReference(browser,work/'reference.svg',spec['pixelSize'],full_group)
    else:
        oracle=browser.new_page(viewport={'width':columns*side,'height':max(1,rows)*side})
        oracle.goto((work/'reference.svg').as_uri());oracle.evaluate(INSTALL,[columns,rows,side])
    view=np.array(cfg['view']);scale=spec['displaySide']/view[2]
    dr=.5/scale;steps=np.arange(-spec['searchRadiusDisplayPx'],spec['searchRadiusDisplayPx']+.001,1/spec['subpixelsPerPixel'])
    gradients=[]
    for _,_,q,_,_ in sites:
        alpha=sample(ref,q+np.array([[dr,0],[-dr,0],[0,dr],[0,-dr]]),view)[:,3]
        gradients.append([alpha[0]-alpha[1],alpha[2]-alpha[3]])
    stats={k:Counter() for k in ('horizontal','normal')};drifts={k:[] for k in stats};native_offsets={k:[] for k in stats}
    coverage=[];worst={};rest_fail={};records=[]
    for f in range(spec['frames']):
        maps,image=frame(f/spec['fps']);tiles=[];locations=[]
        for i,(name,(indices,weights),p,level,sign) in enumerate(sites):
            mesh=maps[name];source=np.array(mesh['source'])[indices];posed=np.array(mesh['svg'])[indices]
            transform=np.linalg.solve(np.column_stack((source,np.ones(3))),posed);A=transform[:2]
            point=(weights@posed-view[:2])*scale;origin=np.floor(point-side/2).astype(int)
            box=[*(view[:2]+origin/scale),side/scale,side/scale]
            horizontal=A[0]/np.linalg.norm(A[0]);normal=np.linalg.solve(A,np.array(gradients[i]));normal/=np.linalg.norm(normal)
            tiles.append([box,transform.ravel().tolist()])
            locations.append((point,origin,(posed-view[:2])*scale,horizontal,normal,level,sign))
        if full_group:references=oracle.tiles(tiles,locations,side)
        else:
            oracle.evaluate('v=>referenceTiles(v)',tiles);sheet=premul(capture(oracle))
            references=[sheet[(i//columns)*side:(i//columns+1)*side,(i%columns)*side:(i%columns+1)*side] for i in range(count)]
        frame_errors=[]
        for i,(point,origin,triangle,horizontal,normal,level,sign) in enumerate(locations):
            tile=references[i]
            px,py=origin;actual=image[py:py+side,px:px+side];center=point-origin
            gy,gx=np.mgrid[:side,:side];grid=np.column_stack([gx.ravel()+.5,gy.ravel()+.5])
            interior=(np.linalg.norm(grid-center,axis=1)<=2)&corners_clear(grid+origin,triangle,1)
            differences=abs(actual[:,:,3]-tile[:,:,3]).ravel()[interior]
            coverage.extend(differences.tolist())
            if differences.size and differences.max()>worst.get('alpha',-1):
                worst={'alpha':float(differences.max()),'frame':f,'anchor':i,'screen':point.tolist()}
            for axis,direction,ascending in [('horizontal',horizontal,sign),('normal',normal,1)]:
                real,num=unique_hit(actual,center,direction,steps,level,ascending)
                ideal,denom=unique_hit(tile,center,direction,steps,level,ascending)
                dest=stats[axis];dest['checks']+=1
                key='bothMissing' if real is None and ideal is None else 'studioMissing' if real is None else 'nativeMissing' if ideal is None else 'bothLocated'
                dest[key]+=1;dest['multiStudio']+=num>1;dest['multiNative']+=denom>1
                if ideal is not None:native_offsets[axis].append(abs(ideal))
                if real is not None and ideal is not None:drifts[axis].append(abs(real-ideal))
                if f==0 and (real is None or ideal is None):rest_fail[axis]=rest_fail.get(axis,0)+1
                if real is None or ideal is None or abs(real-ideal)>2:
                    frame_errors.append([i,axis,real,ideal])
                if not corners_clear(point+steps[[0,-1],None]*direction,triangle,0).all():dest['searchCrossesTriangleEdge']+=1
        if frame_errors:records.append({'frame':f,'events':frame_errors})
    oracle.close()
    return {'path':path,'anchors':count,'phase':{k:{**stats[k],'relativeToAffineNativePx':metrics(drifts[k]),
            'affineNativeVsDoubleDensityPx':metrics(native_offsets[k]),'restMissingInEither':rest_fail.get(k,0)} for k in stats},
            'withinTriangleAlphaDifference':metrics(coverage),'maxInteriorAlpha':worst,'differenceAndMissingRecords':records}
