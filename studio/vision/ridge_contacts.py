"""Track painted intervals on parallel rings outside an occluding surface."""
from dataclasses import dataclass
import cv2
import numpy as np

from color_ridges import MIN_RGB_CHANGE, PaintedTrace

# Distance to the observed front, measured in analysis pixels.
RADII = (2, 5, 9, 14, 21)
PROFILE_SIDES = (2, 4, 7, 11, 16, 24)
MIN_RING_OBSERVATIONS = 3
MAX_CHAINS_PER_TIP = 4
NEIGHBORHOOD_RADIUS = 16
NEAR_PAINT_RGB = 11


@dataclass
class Spot:
    xy: np.ndarray
    paint: np.ndarray
    width: int
    polarity: int


def spot_runs(contour, rgb):
    """A run is a coloured extremum on a closed contour with actual different paint on BOTH sides."""
    count = len(contour)
    if count < 8:
        return []
    colors = rgb[contour[:, 1], contour[:, 0]].astype(np.int16)
    dark = np.zeros(count, np.int16);light = dark.copy()
    for side in PROFILE_SIDES:
        if 2*side >= count:
            break
        a, b = np.roll(colors, side, axis=0)-colors, np.roll(colors, -side, axis=0)-colors
        dark = np.maximum(dark, np.minimum(a,b).max(axis=1))
        light = np.maximum(light, -np.maximum(a,b).min(axis=1))
    found = []
    for polarity, score in enumerate((dark, light)):
        inside = score >= MIN_RGB_CHANGE
        for start in np.flatnonzero(inside & ~np.roll(inside, 1)):
            length=1
            while inside[(start+length) % count]:
                length+=1
            if length > min(count//3, 2*max(PROFILE_SIDES)):
                continue
            arc = (start+np.arange(length)) % count
            # Median pigment avoids giving antialias endpoints the same influence as flat interior paint.
            top = arc[score[arc] >= .65*score[arc].max()]
            xy = np.average(contour[arc],axis=0,weights=score[arc])
            found.append(Spot(xy,np.median(colors[top],axis=0),int(length),polarity))
    return found


def ring_spots(rgb, mask):
    x,y,w,h=cv2.boundingRect(np.uint8(mask))
    if not w:return [[] for _ in RADII]
    margin=max(RADII)+3
    x0,y0=max(0,x-margin),max(0,y-margin)
    tile=mask[y0:y+h+margin,x0:x+w+margin]
    dist=cv2.distanceTransform(np.uint8(~tile),cv2.DIST_L2,5)
    rings=[]
    for radius in RADII:
        contours,_=cv2.findContours(np.uint8(dist<=radius),cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE)
        row=[]
        for path in contours:
            points=path.reshape(-1,2)+[x0,y0]
            for spot in spot_runs(points,rgb):
                ix,iy=np.rint(spot.xy).astype(int)
                # The trace along the edge of the camera is not a front boundary.
                if 1<=ix<rgb.shape[1]-1 and 1<=iy<rgb.shape[0]-1 and abs(dist[iy-y0,ix-x0]-radius)<=2.:
                    row.append(spot)
        rings.append(row)
    return rings


def continuation_cost(chain, spot, step, previous_step):
    last=chain[-1]
    delta=np.linalg.norm(spot.paint-last.paint)
    jump=np.linalg.norm(spot.xy-last.xy)
    if spot.polarity!=last.polarity or delta>48 or jump>4*step:
        return None
    if len(chain)>1:
        incoming=(last.xy-chain[-2].xy)/previous_step
        predicted=last.xy+step*incoming
        dist=np.linalg.norm(spot.xy-predicted)
        if dist>2*step:return None
    else:
        dist=max(0.,jump-step)
    return dist/step+delta/36.+abs(np.log((spot.width+1)/(last.width+1)))


def majority_surface(rgb,mask,point,paint):
    # The interstice between two highlights also makes a pair of extrema. If it is the majority
    # visible pigment around this end, the pixels alone do not establish a separate thin mark.
    x,y=np.rint(point).astype(int)
    tile=np.s_[max(0,y-NEIGHBORHOOD_RADIUS):y+NEIGHBORHOOD_RADIUS+1,
               max(0,x-NEIGHBORHOOD_RADIUS):x+NEIGHBORHOOD_RADIUS+1]
    colors=rgb[tile][~mask[tile]]
    return not len(colors) or np.mean(np.max(np.abs(colors-paint),axis=1)<=NEAR_PAINT_RGB)>.5


def contact_traces(rgb, mask):
    rings=ring_spots(rgb,mask);traces=[]
    for start in rings[0]:
        active=[(0.,[start])]
        for i,spots in enumerate(rings[1:],1):
            extensions=[]
            for cost,chain in active:
                for spot in spots:
                    score=continuation_cost(chain,spot,RADII[i]-RADII[i-1],RADII[i-1]-RADII[i-2] if i>1 else 1)
                    if score is not None:extensions.append((cost+score,chain+[spot]))
            if not extensions:break
            active=sorted(extensions,key=lambda v:v[0])[:MAX_CHAINS_PER_TIP]
        _,chain=active[0]
        if len(chain)<MIN_RING_OBSERVATIONS:continue
        points=np.array([s.xy for s in chain],np.float32)
        paint=np.median([s.paint for s in chain[:3]],axis=0)
        if majority_surface(rgb,mask,points[2],paint):continue
        traces.append(PaintedTrace(points,(True,False),np.array([paint,chain[-1].paint]),start.polarity))
    return traces


def visibly_connected(rgb,mask,first,second):
    """Abstain on a hidden bridge if the same actual pigment already connects both contact runs around the front."""
    colors=(first.colors[0],second.colors[0])
    if np.max(np.abs(colors[0]-colors[1]))>2*NEAR_PAINT_RGB:return False
    paint=np.zeros(mask.shape,bool)
    for c in colors:
        paint|=cv2.inRange(rgb,np.maximum(0,c-NEAR_PAINT_RGB).astype(np.uint8),
                          np.minimum(255,c+NEAR_PAINT_RGB).astype(np.uint8))!=0
    _,labels=cv2.connectedComponents(np.uint8(paint&~mask))
    def component(trace):
        xy=np.rint(trace.points[:4]).astype(int);ids=labels[xy[:,1],xy[:,0]]
        values,count=np.unique(ids[ids>0],return_counts=True)
        return int(values[count.argmax()]) if len(count) and count.max()>=2 else 0
    a,b=component(first),component(second)
    return a!=0 and a==b
