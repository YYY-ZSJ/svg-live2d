# 去掉纸色灰边

只选已确认混入**同一已知纸色**的实色碎片。先用 `see --matte both` 看浅深底，用 `find` 核对局部图层。以下在仓库根目录执行，另存结果。

```powershell
'{"paint":[{"id":"edge","unmatte":"#203a64"}],"times":[0]}' | node studio/cli.mjs ai studio/examples/find-unmatte/overlap.svg do - --out test.json --sheet compare.png --matte both --brief
```

[三条色带](overlap.svg)中，横带从 `#737a8a` 变为 `#ffe6ca5f`。叠回蓝纸后，中间与原色一致，左侧前景绿条不变。**右侧藏在横带下的红条透出来了**，最大相差 100/255。跨过别的底层时先分开绘片，或试[分带保色与穿口修复](cuff.md)。勿选整片白衣、反光、渐变或整组。

按 [Source Over](https://www.w3.org/TR/compositing-1/#simplealphacompositing) 的 sRGB 分量求满足前景各通道不越界的最小 alpha。已知纸色仍有多解，实际颜料透明度无法唯一还原。只改指定图元的显式 `fill`，保留描边和绑定。接受 `#RGB`、`#RRGGBB`、整数 `rgb(r,g,b)` 和[无彩色名](https://www.w3.org/TR/css-color-4/#named-colors)。同纸色、已有透明、复用、遮罩、样式表、SVG 属性动画或内联 CSS 控制显色时整批拒绝。仍须完全不透明的极色原样保留，全为极色时拒绝空编辑。隐藏已确认的纸层要另写一行 `paint`。

## 先查指定点的下衬

```powershell
'{"under":"edge","points":[[36,36],[76,36],[115,36]],"side":160}' | node studio/cli.mjs ai studio/examples/find-unmatte/overlap.svg pick -
```

`pick.under` 每次指定一个原画绘片和 1–24 个静止 SVG 坐标。返回整片含描边的独显覆盖 `self` 和实见覆盖 `visible`，均为 0–255。三处依次为 `covered`（绿条 `front` 遮住）、`clear`（揭开后透明）、`backed`（红条 `behind`、RGB 192/60/56）。`belowRGB` 和 `belowAlpha` 是隐藏目标后的合成值，`below` 是主导图元，未必是唯一一层。

`partial-ink` 是墨边部分覆盖。遇到 `mixed-cover`、`mixed-backing`、`unresolved` 或缺少图元 ID，不能据此认定底层归属。`miss` 与 `outside-view` 要重新选点。CSS 样式表、无名绘片、滤镜等不适用时看 `reason`。检查不改画稿，也不支持把临时隐藏状态写成 `--report` 标注证据。

## 在《踏风》上复核

沿用 [CC0 原作和纸底成稿](../artist-dance/README.md) 的 `dance.json`。[短配方](edge.json) 隐藏 5 个纸色对象，再为选定的 40 个碎片指定 `#fefefe`。

```powershell
$q = '{"under":"dp_path528","points":[[188.4,823.44],[188.88,823.44],[189.36,823.44]],"side":2000}'
$q | node studio/cli.mjs ai dance.json pick -
'{"paint":[{"ids":["paper","dp_path610","dp_path611","dp_path612","dp_path613"],"attrs":{"display":"none"}}]}' | node studio/cli.mjs ai dance.json do - --out clear.json --brief
$q | node studio/cli.mjs ai clear.json pick -
```

鞋边首点的下衬从 `paper` 的 RGB 254/254/254 变为透明。第二点仍有黑色覆盖 16/255。原位叠回纸色的差异峰点 `dp_path458` 的 `[354.96,374.16]` 实见覆盖 152/255，揭开后留下黑色 103/255，无法确定是哪一层。请逐点判断。

鞋边三点用普通 `pick`、另存隐藏目标的副本、再 `pick` 共三次调用，输入/回执为 147/229 个 o200k_base token。直接查下衬只需一次，输入/回执为 56/124 个。计量时用内联 JSON，以上 PowerShell 示例从标准输入读取。普通 `pick` 仍可查当前白底色。[下衬复验](proof.json)的 `under` 项单独记录两轮，每轮 13 次调用。

```powershell
node studio/cli.mjs ai dance.json do studio/examples/find-unmatte/edge.json --out ink.json --sheet edges.png --matte both --brief
node studio/cli.mjs export-media ink.json dip.png --width 1252 --height 2000 --time 0.22 --supersample 2
```

[逐色配方](../artist-dance/overlay.json)与短版各 1 次 `do`，原生命令 45 条、工程、四时刻双底图逐字节相同。选层完成后，压紧 JSON 经标准输入提交，并保留 `--commands`。按 `verify_cli_cost.py` 计量，输入从 2160 B、725 个 o200k_base token 降到 825 B、265 个，回执同为 349 B、124 个。未计选层、看图或模型内部用量。[记录](proof.json)中的 37 次去纸色验证调用另计，包含新旧重放、导出、校样、撤销与拒绝路径。

只隐藏纸层后再去灰边，2× 超采样下 1252×2000 原位和 0.22 秒各从 26 处灰边候选降到 0，626×1000 的 0.22 秒仍有 4 处。三组叠回原纸色的最大通道差依次为 36、29、31。重叠和抗锯齿处须复看。灰边沿用原口径，距 alpha≤5 区域不超过 7 像素，alpha≥210，RGB 极差小于 5，最小分量 105–246，八连通至少 5 像素。另存默认采样结果，不能与两倍超采样混算。
