"""Local evidence from a single visible authored paint between both ends of a measured limb."""
import cv2
import numpy as np


METHOD="visible-four-connected-limb-span/1"
ALONG_RANGE=(-.30,1.35)
MAX_TRANSVERSE=.30
MIN_CENTERLINE=.75
MIN_MATERIAL=.30
MIN_SAME_AXIS=.20
MAX_OTHER_AXES=.10


def source_component(codes,paint_ids,axis,cache):
    h,w=codes.shape
    a,b=np.rint([axis["root"],axis["tip"]]).astype(int)
    if (np.minimum(a,b)<0).any() or (np.maximum(a,b)>=[w,h]).any():return None
    code=int(codes[a[1],a[0]])
    if code not in paint_ids or code!=codes[b[1],b[0]]:return None
    if code not in cache:
        _,cache[code]=cv2.connectedComponents((codes==code).astype("uint8"),connectivity=4)
    components=cache[code];key=int(components[a[1],a[0]])
    if not key or key!=components[b[1],b[0]]:return None
    return (code,key),components


def component_shape(axis,labels,key):
    a,b=np.asarray(axis["root"]),np.asarray(axis["tip"]);delta=b-a
    length=np.linalg.norm(delta)
    if length<1:return None
    center=np.rint(np.linspace(a,b,int(np.ceil(length))+1)).astype(int)
    fraction=float(np.mean(labels[center[:,1],center[:,0]]==key))
    yy,xx=np.where(labels==key);points=np.column_stack((xx,yy))-a
    along=(points@delta)/length**2
    perp=np.abs(points[:,0]*delta[1]-points[:,1]*delta[0])/length**2
    lo,hi=np.quantile(along,[.01,.99]);width=np.quantile(perp,.98)
    ids=yy*labels.shape[1]+xx
    return ids,along,perp,{"componentPixels":len(ids),"alongP01":float(lo),"alongP99":float(hi),
                           "centerlineShare":fraction,"transverseP98":float(width)}


def evidence(axis,index,labels,key,accepted,material_ok,semantic_material):
    shape=component_shape(axis,labels,key)
    if shape is None:return None
    ids,along,perp,geometry=shape
    if (geometry["centerlineShare"]<MIN_CENTERLINE or geometry["alongP01"]<ALONG_RANGE[0] or
        geometry["alongP99"]>ALONG_RANGE[1] or geometry["transverseP98"]>MAX_TRANSVERSE):return None
    known=accepted.ravel()[ids]
    same=int((known==index).sum());rival=int(((known>=0)&(known!=index)).sum())
    material=int(material_ok.ravel()[ids].sum())
    if same<MIN_SAME_AXIS*len(ids) or rival>MAX_OTHER_AXES*len(ids) or material<MIN_MATERIAL*len(ids):return None
    take=(known<0)&semantic_material.ravel()[ids]&(along>=ALONG_RANGE[0])&(along<=ALONG_RANGE[1])&(perp<=MAX_TRANSVERSE)
    proof={**{k:round(v,4) for k,v in geometry.items()},"materialPixels":material,"sameAxisPixels":same,
           "competingPixels":rival,"addedPixels":int(take.sum())}
    return ids[take],proof


def span_votes(codes,paint_ids,names,axes,accepted,material_ok,semantic_material):
    by_component={};cache={}
    for i,name in enumerate(names):
        if not name.endswith(("forearm","shin")):continue
        entry=source_component(codes,paint_ids,axes[name],cache)
        if entry is None:continue
        (code,key),labels=entry
        supported=evidence(axes[name],i,labels,key,accepted,material_ok,semantic_material)
        if supported is not None:by_component.setdefault((code,key),[]).append((i,*supported))
    extra=np.full(codes.shape,-1,np.int8);proofs={}
    for (code,_),choices in by_component.items():
        if len(choices)!=1:continue
        i,ids,proof=choices[0]
        if not len(ids):continue
        extra.ravel()[ids]=i
        proofs[(code,i)]=proof
    return extra,proofs


def attach_material_frames(path,project,side,rows):
    from vision_capture import source_page
    accepted=[r for r in rows if "spanEvidence" in r or "overlapEvidence" in r]
    if not accepted:return
    with source_page(path,project["view"],side,offline=True) as (page,_,__):
        frames=page.evaluate("""rows=>rows.map(({xy,target})=>{
          const root=document.documentElement,el=document.getElementById(target);
          if(!el||!['rect','path','ellipse','circle','polygon','polyline'].includes(el.localName))return null;
          const a=root.getScreenCTM(),b=el.getScreenCTM();
          if(!a||!b||!Number.isFinite(b.inverse().a))return null;
          const p=new DOMPoint(...xy).matrixTransform(a).matrixTransform(b.inverse()),box=el.getBBox();
          if(!(box.width>0&&box.height>0))return null;
          return {point:[p.x,p.y],box:[box.x,box.y,box.width,box.height]};
        })""",[{"xy":r["xy"],"target":r["target"]} for r in accepted])
    for row,frame in zip(accepted,frames):
        if frame:(row.get("overlapEvidence") or row["spanEvidence"])["materialFrame"]=frame
