"""Independent barycentric material probes, silhouette crossings and branch cross-section sampling."""
import math
import numpy as np


def premul(image):
    a=np.asarray(image,dtype=np.float32).copy()
    a[:,:,:3]*=a[:,:,3,None]/255.
    return a


def sample(a,points,view):
    x=(points[...,0]-view[0])*a.shape[1]/view[2]-.5;y=(points[...,1]-view[1])*a.shape[0]/view[3]-.5
    i=np.floor(x).astype(int);j=np.floor(y).astype(int)
    if np.any(i<0)|np.any(j<0)|np.any(i+1>=a.shape[1])|np.any(j+1>=a.shape[0]):raise ValueError('probe outside the frozen camera')
    u=(x-i)[...,None];v=(y-j)[...,None]
    return (a[j,i]*(1-u)+a[j,i+1]*u)*(1-v)+(a[j+1,i]*(1-u)+a[j+1,i+1]*u)*v


def bound(mesh,points):
    src=np.asarray(mesh['source']);tri=np.asarray(mesh['triangles']);v=src[tri]
    ab=v[:,1]-v[:,0];ac=v[:,2]-v[:,0];d=ab[:,0]*ac[:,1]-ab[:,1]*ac[:,0]
    result=[]
    for p in points:
        delta=p-v[:,0];u=(delta[:,0]*ac[:,1]-delta[:,1]*ac[:,0])/d;w=(ab[:,0]*delta[:,1]-ab[:,1]*delta[:,0])/d
        bary=np.column_stack((1-u-w,u,w));i=np.argmax(bary.min(axis=1))
        if np.min(bary[i])<-.00001:raise ValueError(f'art probe outside rest mesh {p.tolist()}')
        result.append((tri[i],bary[i]))
    return result


def image_points(mesh,binding):
    verts=np.asarray(mesh['svg']);return np.asarray([w@verts[tri] for tri,w in binding])


def native_edges(native,cfg,surface,y):
    x=np.linspace(412,440,1401);q=np.column_stack((x,np.full_like(x,y)))
    a=sample(native,q,cfg['view'])[:,3]-127.5;ids=np.where((a[:-1]>0)!=(a[1:]>0))[0]
    crossings=x[ids]+(x[ids+1]-x[ids])*(-a[ids])/(a[ids+1]-a[ids])
    runs=list(zip(crossings[::2],crossings[1::2]))
    center={'shaft-surface':427,'left-surface':422,'right-surface':432}[surface]
    if not runs:raise ValueError(f'no native silhouette at {surface}/{y}')
    left,right=min(runs,key=lambda interval:abs(sum(interval)/2-center))
    return [[left,y],[right,y]]


class Probes:
    def __init__(self,cfg,native,maps):
        self.cfg=cfg;self.native=native;self.at={};self.edges={};self.anchor_errors=[];self.edge_errors=[];self.missed=[]
        self.seam_alpha=[];self.seam_errors=[];self.root_errors=[];self.travel=[];self.forks=[];self.seam_failures=[]
        for id_,anchors in cfg['anchors'].items():
            anchors=np.array(anchors,dtype=float);mesh=maps[id_]
            self.at[id_]=(bound(mesh,anchors),sample(native,anchors,cfg['view']))
            edges=np.array([p for y in cfg['edgeRows'][id_] for p in native_edges(native,cfg,id_,y)])
            # Probing a short local horizontal interval also yields the deformed cross-section direction.
            self.edges[id_]=(bound(mesh,edges),bound(mesh,edges+[.005,0]))
        self.spans=np.linspace(0,1,65)[:,None]
        self.rest={k:np.asarray(v['source']) for k,v in maps.items()}
        self.scale=cfg['renderSide']/cfg['view'][2]

    def measure(self,image,maps,frame):
        view=self.cfg['view'];pose={k:np.asarray(v['svg']) for k,v in maps.items()}
        self.root_errors.extend(np.linalg.norm(pose['shaft-surface'][:2]-self.rest['shaft-surface'][:2],axis=1))
        near,far=pose['shaft-surface'][-2:];mid=(near+far)/2;w=self.spans
        for name,(a,b) in [('right-surface',(near,mid)),('left-surface',(mid,far))]:
            child=pose[name][:2]
            self.seam_errors.extend(np.linalg.norm((a*(1-w)+b*w)-(child[0]*(1-w)+child[1]*w),axis=1))
            original=self.rest[name][:2];rest=original[0]*(1-w)+original[1]*w
            expected=np.minimum.reduce([sample(self.native,rest+[0,dy],view)[:,3] for dy in [-.25,0,.25]])
            visible=expected>=250
            points=a*(1-w[visible])+b*w[visible];coverage=sample(image,points,view)[:,3];self.seam_alpha.extend(coverage)
            for j in np.flatnonzero(coverage<self.cfg['limits']['seamCoverageFloor']):
                self.seam_failures.append({'frame':frame,'surface':name,'rest':rest[visible][j].tolist(),'posed':points[j].tolist(),
                                           'referenceMin':float(expected[visible][j]),'observed':float(coverage[j])})
            tip=pose[name][-2:].mean(axis=0);tip0=self.rest[name][-2:].mean(axis=0)
            self.travel.append(np.linalg.norm(tip-tip0))
            first=pose[name][2:4].mean(axis=0)-child.mean(axis=0)
            rest_dir=self.rest[name][2:4].mean(axis=0)-original.mean(axis=0)
            base=far-near;ref=self.rest['shaft-surface'][-1]-self.rest['shaft-surface'][-2]
            phi=math.atan2(first[1],first[0])-math.atan2(rest_dir[1],rest_dir[0])-math.atan2(base[1],base[0])+math.atan2(ref[1],ref[0])
            self.forks.append(abs(math.degrees(math.atan2(math.sin(phi),math.cos(phi)))))
        for name,(binding,colors) in self.at.items():
            anchor=image_points(maps[name],binding);self.anchor_errors.extend(abs(sample(image,anchor,view)-colors).max(axis=1))
            base,direction=self.edges[name];pt=image_points(maps[name],base);axis=image_points(maps[name],direction)-pt
            axis=axis/np.linalg.norm(axis,axis=1)[:,None];steps=np.linspace(-4,4,33)
            probes=pt[:,None,:]+axis[:,None,:]*steps[None,:,None]/self.scale
            alpha=sample(image,probes,view)[:,:,3]-127.5
            for i,line in enumerate(alpha):
                ids=np.where((line[:-1]>0)!=(line[1:]>0))[0]
                if not len(ids):self.missed.append([frame,name,i]);continue
                roots=steps[ids]+(steps[ids+1]-steps[ids])*(-line[ids])/(line[ids+1]-line[ids])
                self.edge_errors.append(float(np.abs(roots).min()))

    def report(self):
        q=lambda a,x:float(np.percentile(a,x))
        return {'rootSectionMaxSvg':max(self.root_errors),'forkSamples':len(self.seam_errors),'forkSectionMaxSvg':max(self.seam_errors),
                'firstSectionAngleDifferenceDegrees':q(self.forks,100),'peakTipTravelSvg':max(self.travel),
                'materialSamples':len(self.anchor_errors),'materialP95':q(self.anchor_errors,95),'materialMax':max(self.anchor_errors),
                'opaqueSeamSamples':len(self.seam_alpha),'opaqueSeamMinAlpha':min(self.seam_alpha),
                'opaqueSeamBelowFloor':int(np.count_nonzero(np.array(self.seam_alpha)<self.cfg['limits']['seamCoverageFloor'])),
                'silhouetteSamples':len(self.edge_errors)+len(self.missed),'silhouetteP95Px':q(self.edge_errors,95),'silhouetteMaxPx':max(self.edge_errors),
                'silhouetteMisses':self.missed}
