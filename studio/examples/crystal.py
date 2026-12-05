"""Create a second topology using the shipped crystal sprite and the public Studio command interface."""
import json
import subprocess
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from import_svg import import_project

HERE=Path(__file__).resolve().parents[1]

def build(source,output):
    m=import_project(source);m["title"]="水晶精灵";m["provenance"].update(
        specified="示例数据指定不同表面的成员、深度、动作范围；眼组按源文件从左到右的顺序匹配",
        derived="由原眼白轮廓求开口与默认闭合形态；从 SVG data-spine 读取发根与末端",
        sourceArt="仓库 toolkit/example/character.svg")
    output.write_text(json.dumps(m,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    table={}
    def visit(n):
        if isinstance(n,list):
            table[n[1].get("id")]=n
            for el in n[2:]:visit(el)
    visit(m["source"]["svg"])
    commands=[{"op":"structure.analyze"}]
    for id_,low,high in [('yaw',-18,18),('pitch',-12,12),('roll',-7,7),('blink',0,1)]:
        commands.append({"op":"param.set","id":id_,"value":{"min":low,"max":high,"label":dict(yaw="左右",pitch="俯仰",roll="侧倾",blink="眨眼")[id_],"unit":"" if id_=="blink" else "°"}})
    def bind(kind,value):commands.append({"op":"binding.set","kind":kind,"value":value})
    groupids=["back_hair","body","mouth","eyes"]
    bind("bone",{"id":"crystal","members":groupids,"roll":"roll","pivot":[126,173]})
    bind("projection",{"origin":[126,127],"yaw":"yaw","pitch":"pitch","focal":520})
    for name,center,z in [('body',[126,123],11),('mouth',[126,147],24),('eyes',[126,115],29),('back_hair',[189,168],-16)]:
        bind("surface",{"id":name,"targets":[name],"center":center,"depth":z,"slope":[0,0]})
    categories={"white":"eye_whites","iris":"irises_pupils","light":"eye_highlights","upper":"upper_lashes","lower":"lower_lashes","brow":"eyebrows"}
    for i,surface in enumerate(["leftEye","rightEye"]):
        members={k:[table[g][2+i][1]["id"]] for k,g in categories.items()}
        commands.append({"op":"binding.fitEye","value":{"surface":surface,"parameter":"blink","members":members,"aperture":members["white"][0]}})
    for id_,n in table.items():
        if "data-spine" not in n[1]:continue
        spine=[[float(v) for v in pair.split(",")] for pair in n[1]["data-spine"].split()]
        bind("strand",{"target":id_,"owner":"back_hair","root":spine[0],"tip":spine[-1],"yawGain":.37,"pitchGain":.14})
    for name,keys in {"yaw":[[0,0],[1,18],[2,0],[3,-18],[4,0]],"pitch":[[0,0],[1,10],[2,0],[3,-12],[4,0]],"roll":[[0,0],[1,4],[3,-4],[4,0]],
                      "blink":[[0,0],[.72,0],[.92,1],[1.04,1],[1.27,0],[2.96,0],[3.15,1],[3.42,0],[4,0]]}.items():
        commands.append({"op":"track","name":name,"keys":keys})
    subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(output),"-"],
                   input=json.dumps({"op":"batch","commands":commands},ensure_ascii=False).encode("utf8"),check=True,stdout=subprocess.DEVNULL)

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
