"""离线推断工作范围，仅供建议，不执行操作或授权发布。"""

import re


_FOCUS = {
    "mouth": "嘴|口型|口部|下颚|下颌|舌|咆哮",
    "eye": "眼|瞳",
    "wing": "翅|翼|长羽",
    "hand": "(?<!触)手|爪|胳膊|臂",
    "tendril": "触手|触须|触角|镰须|后须|短须|腹鞭",
    "orb": "球|宝珠|法珠",
    "camera": "镜头|运镜|相机|机位",
}
_RULES = {
    "CREATE": "新建|从零|创建|全新|新做|新角色|新工程",
    "EDIT": "改画|重画|重绘|补画|改色|换色|颜色|线条|造型|拆分|分层|绑定|遮挡|支点|接缝|穿帮|断开|分离|补全|卡名|卡号|攻守|攻击力|防御力|星级|属性",
    "MOTION": "动作|运动|关键帧|时间轴|调慢|调快|加速|减速|快点|慢点|慢一|速度|时长|节奏|幅度|运镜|"
              "张开|张嘴|开合|打开|闭合|展开|收起|抬起|眨眼|摆动|转动|旋转|起伏|咆哮|出场|入场|不同步|同步|错开|心跳|滞空|停顿|卡顿|自转",
    "PREVIEW": "预览|试看|看下|看看|回看|回放|对比|复查|检查",
    "RELEASE": "发布|发行|打包|交付|导出成片|出包",
}
_NEGATED = re.compile(
    r"(?:别|不要|不用|不必|无需|不再|不)(?:再|重新|给我|直接)?"
    r"(?:重画|重绘|改画|修改|新建|预览|发布|打包|导出|出包|交付|发行)"
)


def _requested(text: str) -> list[str]:
    if re.search("只看|仅看|只要预览|只预览|仅预览", text):
        return ["PREVIEW"]
    modes = set()
    for clause in re.split(r"[，,。；;！!\n]|然后|再|并", text):
        if re.match("(?:先|请)?(?:预览|看看|回看|检查|对比)", clause):
            modes.add("PREVIEW")
            continue
        matches = {name for name, pattern in _RULES.items()
                   if re.search(pattern, clause) or name.lower() == clause}
        if not matches and re.search("改|修|调整|换", clause):
            matches.add("EDIT")
        modes.update(matches)
    return [name for name in _RULES if name in modes]


def _from_state(has_art: bool, has_rig: bool, changed: set[str]) -> tuple[list[str], str]:
    if not has_art:
        return ["CREATE"], "未找到画稿"
    if not has_rig:
        return ["EDIT"], "已有画稿，待绑定"
    scope = []
    if changed & {"art", "rig", "card", "pack"}:
        scope.append("EDIT")
    if "motion" in changed:
        scope.append("MOTION")
    if scope:
        return scope, "根据工程变更推断"
    return ["PREVIEW"], "未指定修改，建议先预览"


def suggest(request: str, *, has_art: bool, has_rig: bool, changed: set[str]) -> dict:
    text = _NEGATED.sub("", re.sub(r"[^\S\n]+", "", request.lower()))
    focus = [name for name, pattern in _FOCUS.items() if re.search(pattern, text) or name in text]
    scope = _requested(text)
    if scope:
        reason = "根据原话中的操作推断"
    else:
        scope, reason = _from_state(has_art, has_rig, changed)
    return {"mode": scope[0], "scope": scope, "reason": reason, "focus": focus}
