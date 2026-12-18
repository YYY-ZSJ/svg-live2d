---
name: svg-live2d-limbs
description: 为不同身材的人形角色建立或修复可动手臂、腿、肘膝、肩腕、髋踝、脚与鞋靴。适用于骨段改长、关节轮廓、末端接合、动作重定向、分件转面、SVG 平涂投影和 Blender 骨架复建。仅改掌指时选 svg-live2d-hands。
---

# 可动四肢 · 骨段、接点与足靴

先确认目标动作、裸足与着鞋参考、角色自身左右和原工程生成入口。已有可用的关节形状先保留。遇到手腕、膝窝或靴口问题时，在不带衣服遮挡的结构稿中定位，回到最终画面验收。

1. 按[四肢改型实作](references/四肢改型实作.md)测四段骨长、臂腿宽、手脚尺度。脚和鞋分开建。正面角色右侧是内部 L、左侧是 R，越过中线不换骨架。
2. 按[分件与接入](references/分件与接入.md)区分肩髋起点、骨段自转、相机旋转和投影。与 `$svg-live2d-torso` 交换肩窝髋心，手势转交 `$svg-live2d-hands`。整臂接腕时只保留一只手。
3. 屈伸外侧沿骨点绕弧，内侧允许软组织沿骨干滑动。避免拼接圆球、胶囊或描整圈关节线。穿鞋、赤足分别解足底，脱鞋后保留足弓。
4. [八组练习](references/八组分件练习.md)和[结构与验收](references/结构与验收.md)覆盖轮廓、翻掌、踝口、极值和中间帧。先看结构，再看原速、遮挡与实际着地。

[原始姿势](assets/示例姿势.json)用于 V24 回归。新样例故意让手脚和骨长采用不同倍率，几何检查同时复核段长、腕踝和末端。

## 运行独立练习

在本技能根目录用 PowerShell 执行。Node.js 24 可直接运行本例，无需联网或安装 npm 包。正式改型把输入复制到工作区，换成目标稿的值。输出使用新目录。

```powershell
$s = (Get-Location).Path
$out = Join-Path $env:TEMP ("svg-live2d-limbs-" + [guid]::NewGuid().ToString("N"))
node "$s/scripts/build.mjs" --out "$out" --pose "$s/assets/异比例示例.json" --atlas
if ($LASTEXITCODE -ne 0) { throw "生成失败" }
node "$s/scripts/check.mjs" --dir "$out"
if ($LASTEXITCODE -eq 0) { Write-Output "$out/四肢观察.html" }
```

基准只证明这组样例可重建。交付时给出目标角色实际用过的输入、命令、同帧对照、已测范围和剩余限制。

## 教程与出处

[四肢改型实作](references/四肢改型实作.md)　·　[八组分件练习](references/八组分件练习.md)　·　[分件与接入](references/分件与接入.md)　·　[结构与验收](references/结构与验收.md)　·　[数据来源](references/数据来源.md)

需要更多教程、参考和复盘时，按[检索指南](references/检索指南.md)查[本专题索引](references/资料索引.jsonl)，先按问题和作者筛选，再读对应条目。历史结论与用户最新决定冲突时以后者为准。
