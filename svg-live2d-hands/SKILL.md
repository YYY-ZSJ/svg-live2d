---
name: svg-live2d-hands
description: 为人形角色、SVG 皮套或矢量木偶建立独立可动双手。按掌宽、掌长、指区、厚度和肘腕坐标换型，处理手势、掌心翻转、拇指对掌、指间穿插、断腕、多角度线稿与双手姿势导出。
---

# 独立双手 · 从掌型到动作

先对照目标角色的手、肘到腕的轴线和要求的手势，确认骨指数量、朝向和手套结构。五指人形可改随包模板，爪、连指手套或特殊拓扑需保留相同的观察步骤并重画指缝与关节。只修已绑定手势时从该工程源码改相应通道。

1. 读[换型实作](references/双手换型实作.md)，把整体大小、掌型、腕心和姿势分开。复制参数到工作区，按角色自身左右填 right / left。正面角色右手在画面 L。镜像一次，越过中线不换骨架。
2. 掌心反了先查拇指侧、甲面和虎口。用[十五组练习](references/十五组手势练习.md)对照[手势图](references/手势基准.png)。四指张开、拇指外展与对掌单独调。找错时一次只动一项。
3. 按[接腕与动画](references/接腕与动画.md)沿同一腕环接回前臂。翻掌、朝镜头俯仰、平面腕角分别求解。指缝和甲面服从实际遮挡。
4. 在同尺寸手部特写和整人看开放、侧掌、抓握、换向中点与两端。保存参数后换目录回读。报告实测手势和未覆盖情形。

V22 自然侧放可省去 `--pose`。原先右拳左指见[旧练习](assets/example.json)。`--atlas` 输出原始预设的基准图册，当前手势的 24 格在模型台生成。新角色使用自己的比例。

## 运行独立练习

在本技能根目录用 PowerShell 执行。Node.js 24 可直接运行本例，无需联网或安装 npm 包。正式改型把输入复制到工作区，换成目标稿的值。输出使用新目录。

```powershell
$s = (Get-Location).Path
$out = Join-Path $env:TEMP ("svg-live2d-hands-" + [guid]::NewGuid().ToString("N"))
node "$s/scripts/build.mjs" --out "$out" --pose "$s/assets/短掌样例.json"
if ($LASTEXITCODE -ne 0) { throw "生成失败" }
node "$s/scripts/check.mjs" --dir "$out"
if ($LASTEXITCODE -eq 0) { Write-Output "$out/双手模型台.html" }
```

基准只证明这组样例可重建。交付时给出目标角色实际用过的输入、命令、同帧对照、已测范围和剩余限制。

## 教程与出处

[双手换型实作](references/双手换型实作.md)　·　[十五组手势练习](references/十五组手势练习.md)　·　[手型与线稿](references/手型与线稿.md)　·　[接腕与动画](references/接腕与动画.md)　·　[参数与复建](references/参数与复建.md)

需要更多教程、参考和复盘时，按[检索指南](references/检索指南.md)查[本专题索引](references/资料索引.jsonl)，先按问题和作者筛选，再读对应条目。历史结论与用户最新决定冲突时以后者为准。
