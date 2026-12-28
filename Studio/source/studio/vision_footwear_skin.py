"""Visible paint comparisons for the automatic skin witness and optional author inspection."""
import numpy as np

MAX_REFERENCE_COLOR_DISTANCE = 1.
MAX_REFERENCE_ANKLE_SHARE = .10
MAX_PAINT_CHOICES = 3


def outside_ankles(indices,shape,context):
    if not context['ankles']:
        return None,None
    y,x=np.unravel_index(indices,shape)
    xy=np.column_stack((x,y))
    near=[np.linalg.norm(xy-j['xy'],axis=1)<=context['ankleRadius'] for j in context['ankles'].values()]
    share=float(np.any(near,axis=0).mean())
    return share,xy


def matching_paints(id_, ids, styles, pixels):
    if id_ not in styles:
        return []
    matches=[]
    for other in ids:
        if other==id_:
            continue
        difference=float(np.linalg.norm(styles[id_][0]-styles[other][0]))
        if difference<=MAX_REFERENCE_COLOR_DISTANCE and not np.intersect1d(pixels[id_],pixels[other],assume_unique=True).size:
            matches.append((difference,other))
    return matches


def color_choices(target,leaf_parts,styles,pixels,shape,context,origin,scale):
    choices=[]
    matches=matching_paints(target,leaf_parts,styles,pixels)
    for difference,other in sorted(matches,key=lambda m:(m[0],-len(pixels[m[1]]),m[1])):
        share,xy=outside_ankles(pixels[other],shape,context)
        if share is None or share>MAX_REFERENCE_ANKLE_SHARE:
            continue
        center=np.median(xy,axis=0)
        chosen=xy[np.argmin(np.linalg.norm(xy-center,axis=1))]
        choices.append({'id':other,'source':leaf_parts[other],'point':(origin+chosen*scale).tolist(),
                        'deltaE76':round(difference,3),'visiblePixels':len(xy),'ankleShare':round(share,4)})
        if len(choices)==MAX_PAINT_CHOICES:
            break
    return choices
