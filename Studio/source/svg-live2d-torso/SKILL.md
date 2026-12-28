---
name: svg-live2d-torso
description: 按人形角色正侧背参考量体，建立躯干网格与脊柱控制。适用于换身材、重定颈肩腰髋高度、肩带和骨盆接点、侧弯扭转、提肩移胯、领口腰封对位、分件试穿及 SVG 和 Blender 复建。袖裙打版和布料动作配合 svg-live2d-garments。
---

# 躯干量体 · 从正侧图到可动截面

先对齐目标角色的正、侧、背视图与站姿。找出颈根、肩带、腰线、髋与髋下。转面互相矛盾时，标明每处采用哪张图和哪些仍属推定。复建既有角色时先读原工程生成入口，保留已认可的头部、四肢与服装。

1. 从图纸量宽深或改肩腰髋高度，用[图纸量体实作](references/图纸量体实作.md)和 `--survey`。已有逻辑截面表用 `--measure`。二者都先出独立躯干，换衣、改四肢或重画局部另行完成。
2. 胸廓与骨盆分开自转，腰段分摊弯曲。沿脊柱累计相邻截面的实际长度。颈部、肩窝和髋心从相应父级取位。保留截面次序、相位和封口。
3. 按[接点与正面绑定](references/接点与正面绑定.md)查肩髋重叠、脚底落点、领圈和腰封。与 `$svg-live2d-limbs` 交换根点，与 `$svg-live2d-garments` 对齐固定边。前后肌群轮廓清楚时不做整体平滑。
4. 看量体图，再在观察页看中立、侧转、鞠躬、提肩与移胯。对比结构窗和最终 SVG。说明哪些角度是模型观察，哪些是正面皮套可用动作。

复建历史 V26 整套试穿时去掉 `--survey` 和它的文件参数。单独取原体用 `--body`。原配衣装只是这一版的设计。

## 运行独立练习

在本技能根目录用 PowerShell 执行。Node.js 24 可直接运行本例，无需联网或安装 npm 包。正式改型把输入复制到工作区，换成目标稿的值。输出使用新目录。

```powershell
$s = (Get-Location).Path
$out = Join-Path $env:TEMP ("svg-live2d-torso-" + [guid]::NewGuid().ToString("N"))
node "$s/scripts/build.mjs" --out "$out" --survey "$s/assets/图纸量体.json" --atlas
if ($LASTEXITCODE -ne 0) { throw "生成失败" }
node "$s/scripts/check.mjs" --dir "$out"
if ($LASTEXITCODE -eq 0) { Write-Output "$out/躯干观察.html" }
```

基准只证明这组样例可重建。交付时给出目标角色实际用过的输入、命令、同帧对照、已测范围和剩余限制。

## 教程与出处

[图纸量体实作](references/图纸量体实作.md)　·　[量体与建模](references/量体与建模.md)　·　[接点与正面绑定](references/接点与正面绑定.md)　·　[命令与验收](references/命令与验收.md)　·　[来源](references/来源.md)

需要更多教程、参考和复盘时，按[检索指南](references/检索指南.md)查[本专题索引](references/资料索引.jsonl)，先按问题和作者筛选，再读对应条目。历史结论与用户最新决定冲突时以后者为准。
