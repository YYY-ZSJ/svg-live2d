"""Check competing limb votes against real foreground and revealed original SVG material."""
from collections import defaultdict

import cv2
import numpy as np

from limb_votes import MIN_OBJECT_SHARE,MIN_VISIBLE_PAINT,summarize
from vision_capture import source_page
from vision_native_orders import MIN_AFTER,MIN_GAIN,PROBE,uncover_contributors


METHOD="visible-limb-native-overlap/1"
MIN_EXCLUSIVE=.25
UNSUPPORTED_SCENE={"mix-blend-mode","source-filter","marker-instance"}


def competitors(parts,rows):
    checks=defaultdict(lambda:defaultdict(list))
    for i,row in enumerate(rows):
        front=parts.get(row["target"]);loses=row["selected"]
        if not loses or not front or front["kind"]=="unknown" or not front["candidates"]:continue
        wins=front["candidates"][0]["segment"]
        if wins==loses or wins.split("-",1)[1]!=loses.split("-",1)[1]:continue
        for back in parts.values():
            if back["target"]!=row["target"] and back["kind"]!="unknown" and back["selected"]==loses:
                checks[row["target"]][back["target"]].append((i,wins,loses))
    return checks


def proposal(row,ids,names,visible,raw_votes,base,opened,local_votes,wins,loses):
    signal=opened.ravel()[ids]
    revealed=(signal>=MIN_AFTER)&(signal-base.ravel()[ids]>=MIN_GAIN)
    if revealed.sum()<max(MIN_VISIBLE_PAINT,MIN_OBJECT_SHARE*len(ids)):return None
    other=visible&(opened<=255-MIN_AFTER)
    if other.sum()<max(len(ids),MIN_EXCLUSIVE*np.count_nonzero(visible)):return None
    choice,exclusive_votes,_=summarize(raw_votes[other],names)
    if choice!=wins:return None
    local=local_votes.ravel()[ids].copy();changed=revealed&(local==names.index(loses))
    local[changed]=names.index(wins)
    selected,rank,status=summarize(local,names)
    if selected!=wins:return None
    proof={"segment":wins,"previous":loses,"previousCandidates":row["candidates"],"revealedPixels":int(revealed.sum()),
           "changedPixels":int(changed.sum()),"componentPixels":int(visible.sum()),"exclusivePixels":int(other.sum()),
           "exclusiveCandidates":exclusive_votes}
    return {"selected":selected,"candidates":rank,"status":status,"overlapEvidence":proof}


def check_overlap(path,project,side,parts,rows,samples,codes,table,names,raw_votes,local_votes):
    checks=competitors(parts,rows)
    if not checks:return
    ids_by_name={v:k for k,v in table.items()};proposals=defaultdict(list)
    def inspect(front,back,components,base,opened):
        for i,wins,loses in checks[front][back]:
            ids=samples[i];keys=np.unique(components.ravel()[ids])
            if len(keys)!=1 or not keys[0]:continue
            visible=components==keys[0]
            out=proposal(rows[i],ids,names,visible,raw_votes,base,opened,local_votes,wins,loses)
            if out:
                out["overlapEvidence"].update({"front":front,"behind":back})
                proposals[i].append(out)
    with source_page(path,project["view"],side,offline=True) as (page,_,__):
        items={k["id"]:k for k in page.evaluate(PROBE)}
        if {k["reason"] for k in items.values()}&UNSUPPORTED_SCENE:return
        for front,choices in checks.items():
            if front not in items or items[front]["reason"]:continue
            backs=[b for b in choices if b in items and not items[b]["reason"]]
            _,components=cv2.connectedComponents((codes==ids_by_name[front]).astype("uint8"),connectivity=4)
            for start in range(0,len(backs),3):
                batch=backs[start:start+3];before,after=uncover_contributors(page,front,batch)
                for ch,back in enumerate(batch):inspect(front,back,components,before[:,:,ch],after[:,:,ch])
    for i,choices in proposals.items():
        if len(choices)!=1:continue
        if "spanEvidence" in rows[i]:choices[0]["overlapEvidence"]["previousSpan"]=rows[i].pop("spanEvidence")
        rows[i].update(choices[0])
