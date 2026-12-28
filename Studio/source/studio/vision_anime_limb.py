"""Refine the anime parser's ambiguous limb-wear masks using independent, visible evidence."""
import numpy as np
from vision_review import MAX_COLOR_DISTANCE

VISIBLE_MAJORITY=.65
MIN_PAINT_VOTES=6
SHOES={'left_shoe','right_shoe'}
BARE_LIMBS={'left_leg','right_leg','left_arm','right_arm'}
GARMENTS={'upper_clothes','pants','dress','skirt','coat','jumpsuits'}


def dominates(votes,labels,visible):
    support=sum(votes.get(k,0) for k in labels)
    return support>=MIN_PAINT_VOTES and support>=VISIBLE_MAJORITY*visible


def face_paints(parts,styles):
    seeds={}
    for part in parts:
        sample=styles.get(part['id']);obs=part.get('observations') or {}
        if sample is None or part['kind']!='face' or part['status']=='rejected':continue
        if dominates(obs.get('resolvedLabelVotes',{}),{'face'},obs.get('pixels',0)):seeds[part['id']]=sample[0]
    return seeds


def refine_limb(part,styles,seeds,other):
    if part['kind'] not in ('clothing','unknown') or part['status'] not in ('candidate','unknown'):return None
    obs=part.get('observations') or {};fine=obs.get('resolvedLabelVotes',{});count=obs.get('pixels',0)
    if not dominates(fine,{'handwear','legwear','footwear'},count):return None
    distal=dominates(fine,{'legwear','footwear'},count)
    sample=styles.get(part['id']);match=None
    if sample is not None and seeds:
        distance,id_=min((float(np.linalg.norm(sample[0]-paint)),key) for key,paint in seeds.items())
        if distance<=MAX_COLOR_DISTANCE:match={'id':id_,'deltaE76':round(distance,3)}
    obs2=(other or {}).get('observations') or {};votes=obs2.get('votes',{});total=obs2.get('pixels',0)
    shoe=distal and dominates(votes,SHOES,total);limb=dominates(votes,BARE_LIMBS,total)
    garment=dominates(votes,GARMENTS,total)
    if shoe and not match:kind,why='accessory','两个解析器均提示脚部，独立分类较明确地指向鞋'
    elif match and other is not None and not (shoe or garment):kind,why='skin','肢体区域的实色与本角色脸部一致，第二解析器无相反衣物证据'
    elif match or limb:kind,why='unknown','肢体类别、画色或另一解析器存在歧义，需点选核对'
    else:return None
    return {'original':{'kind':part['kind'],'status':part['status'],'confidence':part['confidence']},
            'proposed':kind,'reason':why,'facePaint':match,'visiblePixels':count,
            'limbWearVotes':{k:v for k,v in fine.items() if k in {'handwear','legwear','footwear'}},
            'secondFineVotes':votes,'secondSourcePixels':total}
