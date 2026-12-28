# 踏风 · 一只鞋稳稳落地

第一次在这幅稿件上做动作。要求是单足支撑，膝盖降重心后后踢，抬手，发尾与裙摆跟随，四秒回到原位。原稿是 [hotta 的 A Girl Dancing](https://openclipart.org/detail/321883/a-girt-dancing)，站方标明 [CC0](https://openclipart.org/share)。取作品页的原始 SVG，保存为 `source.svg`。本次用的是 381,559 字节、SHA-256 为 `c94d14d21205f4d78d2f72e18c3ff25061e2d276473dbb5d9f68ed88b014475c` 的文件。

## 先看片

从仓库根运行。随包的制作练习可直接用目录里的 `base.svg`。命令中的输出使用新文件名。

```powershell
node studio/cli.mjs ai source.svg see --sheet original.png
node studio/cli.mjs ai source.svg pick '{"points":[[224,957],[215,927],[301,486]],"detail":true}'
node studio/cli.mjs ai source.svg do studio/examples/artist-dance/answer.json --out dance.json --html dance.html --sheet first.png --audit --report check.json --brief
node studio/cli.mjs ai check.json issues '{"kind":"rendering"}'
```

角色的整圈黑线和衣纹共用一个画组。把其中某块肤色单独移走会拉开外轮廓。这里用同一张 24 × 32 网格控制 624 条路径，9 个主轴通道分开控制压步、反摆、后踢、鞋跟、伸臂、举腕、点头、跟随和留边。0.22 秒下压，0.31 秒低头，0.35 秒发尾追上，0.56 秒后踢。留出两侧空间，支撑鞋附近的材料点保持静止。

首版通过数值检查，但手部太贴边，踝部也缺少跟随。第二版修了姿态。检查透明通道时，又看到四角的实绘纸跟着网格移动。0.22 秒在 626 × 1000 画幅中出现 23,826 个全透明像素。定稿加了一张独立的同色纸，便于输出实底影片。此做法会填满透明度。如果要叠加到其他画面，需要单独处理画稿里的实绘底色。

## 只改一次抬手

```powershell
node studio/cli.mjs ai dance.json find '{"kind":"tracks","q":"wave","at":2.26}'
node studio/cli.mjs ai dance.json do '{"keys":{"params":{"wave":[[2.26,0.55]]}},"times":[1.75,2.26,2.49,2.88],"region":[315,146,286,245],"expect":[{"at":2.26,"values":{"wave":0.55}}]}' --sheet wrist.png --out wrist.json --brief
node studio/cli.mjs ai wrist.json see --audit '{"fps":60}' --report adjusted.json --brief
node studio/cli.mjs export-media wrist.json wrist.mp4 --width 1252 --height 2000 --fps 60 --supersample 2
```

局部返修只有一个键。1.75 和 2.88 秒是两侧固定姿态，校样应与成稿一致。2.26 秒的伸臂高度收小，2.49 秒的过渡也会跟着改变。如重写最开始的配方，需要同步更新那份配方中 2.26 秒的预期值。

[制作实测](../../roadmap-evidence/artist-dance.json)保留失败、返修和额外调用。原定稿每秒 60 次加关键时刻共检查 306 帧，解码影片 240 帧，支撑鞋范围不变。这个练习验证单组连贯轮廓和局部动作。不涵盖换脚、转身或背面补画。分骨和双侧连接另看机械鸮、拾星手臂等练习。

## 透底返修

制作台中点「试换透明底」可立即查看并下载独立草案。「恢复示例」回到收腕配方。也可以把[透底配方](overlay.json)用于上面的纸底成稿或改过手的副本。

```powershell
node studio/cli.mjs ai dance.json do studio/examples/artist-dance/overlay.json --out overlay.json --sheet edges.png --matte both --audit --report edges.json --brief
```

配方同时隐藏定稿的独立纸层和四块原绘纸色，保留裙、鞋、牙齿和眼睛的白色。依据对原画的局部观察，40 块外缘实绘灰色改用黑色与透明度模拟。原画纸色上的重叠处仍有局部差异。按临近透明区的灰亮连片统计，1252 × 2000 的原位和压步各从 26 处降至 0 处。在 626 × 1000 同样取 7 像素查找半径，压步仍有 4 处候选，包含头发和服饰内部的绘片。两版都保留以便复核。
