"""同一父级的相邻绘制片段，可在约定的参数区间交换前后。"""
import math
from xml.dom import Node


def switch_phases(wave, low, high, amplitude):
    if wave not in ("sin","-sin","out") or not -1 <= low <= high <= 1:
        raise ValueError("局部遮挡需要已知波形与 [-1,1] 内的参数区间")
    cuts={0.,1.}
    for threshold in (low,high):
        if wave=="out":
            if not 0 <= threshold <= 1:
                continue
            angle=math.acos(1-2*threshold)/math.tau
            cuts.update((angle,1-angle))
        else:
            phase=math.asin(threshold if wave=="sin" else -threshold)/math.tau
            cuts.update((phase%1,(.5-phase)%1))
    phases=sorted(cuts)
    states=[]
    for a,b in zip(phases,phases[1:]):
        t=math.tau*(a+b)/2
        value=(1-math.cos(t))/2 if wave=="out" else math.sin(t)*(1 if wave=="sin" else -1)
        states.append(low <= (value if amplitude else 0) <= high)
    return phases,states+[states[0]]


def compile_orders(doc, rules, slots, ids, parameters, seconds, element, animate):
    used=set()
    for index,rule in enumerate(rules):
        front,back=rule["front"],rule["back"]
        if rule.get("scope")!="whole_fragment" or front==back or front not in slots or back not in slots:
            raise ValueError("局部换序需要两个已声明的绘制片段")
        if front in used or back in used:
            raise ValueError("同时影响同一片段的换序需要先拆分或消解")
        near,far=slots[front],slots[back]
        parent=near.parentNode
        if parent is not far.parentNode:
            raise ValueError("局部换序要求片段位于同一绘制父组")
        siblings=[n for n in parent.childNodes if n.nodeType==Node.ELEMENT_NODE and n.localName not in ("defs","title","desc","metadata")]
        if siblings.index(near)+1!=siblings.index(far):
            raise ValueError("将原本在后的相邻局部片段提升到前方，须保留其他对象的顺序")
        when=rule["when"]
        if when["min"] <= 0 <= when["max"]:
            raise ValueError("换序区间不能改变原画零位的前后关系")
        motion=parameters[when["parameter"]]
        phases,on=switch_phases(motion["wave"],when["min"],when["max"],motion["amplitude_px"])
        if not near.getAttribute("id"):
            key=f"svg-live2d-fragment-{index}"
            while key in ids:
                key+="-x"
            near.setAttribute("id",key)
            ids[key]=near
        low_slot=element(doc,"g")
        parent.replaceChild(low_slot,near)
        low_slot.appendChild(near)
        high_slot=element(doc,"use",href="#"+near.getAttribute("id"),display="none")
        parent.insertBefore(high_slot,far.nextSibling)
        keys=";".join(f"{p:.12g}" for p in phases)
        for node,active in ((low_slot,[not v for v in on]),(high_slot,on)):
            animate(doc,node,"display",["inline" if v else "none" for v in active],seconds,
                    keyTimes=keys,calcMode="discrete")
        used.update((front,back))
