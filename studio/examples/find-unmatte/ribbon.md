# 绶带换深底，金饰保持挺直

接着[袖口的保色练习](cuff.md)做。上一次要留住搭在红衬上的灰色墨边。这一次假设它在**整条袖口都要透出新背景**，金色 V 字为硬饰片。要保留灰色装饰带、金色印花要跟着布弯，或袖上被挡住的布将来会露出来，请保留前一版。

## 在仓库根目录复现

从前一篇的 `done.json` 开始。先做同姿态校样，再独立微调两条运动曲线。任一步都可撤销。

```powershell
$e='studio/examples/find-unmatte'
node studio/cli.mjs ai done.json do "$e/ribbon.json" --out tail.json --sheet both.png --matte both --audit "$e/ribbon-audit.json" --brief
node studio/cli.mjs ai tail.json do "$e/ribbon-ease.json" --out flow.json --audit "$e/ribbon-audit.json" --brief
node studio/cli.mjs pack flow.json player.html player
node studio/cli.mjs pack flow.json edit.html editor
node --test studio/test_ai_ribbon.mjs
```

从编辑器另存为 `download.svgrig.json` 后可以复做双底成片。两段实测均能完整解码 90 帧，各长 1.5 秒。MP4 已合成背景，透明度和色差检查使用编码前的 PNG。

```powershell
node studio/cli.mjs export-media download.svgrig.json cream.mp4 --width 1360 --height 872 --fps 60 --background f5efe1
node studio/cli.mjs export-media download.svgrig.json dark.mp4 --width 1360 --height 872 --fps 60 --background 172334
```

想先判断下衬，分别在 `body.json` 和 `tail.json` 上执行下面的请求。

```powershell
'{"under":"hem","points":[[123,133],[203.5,133],[227,133],[250.5,133]],"side":680}' | node studio/cli.mjs ai tail.json pick -
```

后三个点原来都有暗红衬 `turn`，改后可见墨色 alpha 为 82，底下 alpha 为 0。第一个点改后为 `unresolved`，不能把它当成空白。用普通 `pick` 看到前层金扣 `clasp` 不透明。

## 拆开材质来修

1. **墨边与下衬。** [配方](ribbon.json)先按这幅原创稿的已知填色 `#a6acaa` 和纸色 `#f5efe1` 重新去色，得到 `#001f3652`。再将两层红布的上端裁到墨边下沿。外组有平移 [19,16]，路径局部 y=119 对应原画 y=135。亮红层向内各退 1 单位处再下收 1，减少两层的共边重叠。上方布料会从当前工程裁掉，原 SVG 单独保留。
2. **布和金饰。** 用 `skin.auto` 明确替换这条绶带的网格。纵向 17 格、横向 6 格，面数从 50 增至 204。沿中线画一笔，从袖口的零权重逐渐过渡到带尾的满权重。把 `gold` 移至布面与袖口之间，刚性跟原 `tie` 骨。已有手刷权重的商业稿不宜照抄网格替换。参照 [Spine 网格顶点放置](https://en.esotericsoftware.com/spine-meshes#Vertex-placement)与[权重试动](https://en.esotericsoftware.com/spine-weights#Smooth)的做法，复核摆幅两端和运动中间的折角、厚度、穿出与翻面。
3. **缓停。** [可选曲线](ribbon-ease.json)保留 0、0.5、1、1.5 秒四个姿态。三尺寸四姿态的 PNG 均逐对相同。24 fps 下 V 尖相邻两步的位移向量差峰值从 7.116 降到 1.681，代价是中段单帧最大位移由 4.59 增至 6.87 个原画单位。首尾角速度相接，袖骨为 −24°/秒，带尾为 +48°/秒。

另一种稿子把袖口和布都绑在同一张[弯曲网格](ribbon-bend.json)上。此时只复用 `paint`，金色标记照旧随布面弯曲，不引入骨骼。

```powershell
node studio/cli.mjs ai "$e/cuff.svg" do "$e/ribbon-bend.json" --out bow.json --brief
node -e "const {paint}=require('./studio/examples/find-unmatte/ribbon.json');process.stdout.write(JSON.stringify({paint}))" | node studio/cli.mjs ai bow.json do - --out bend.json --sheet flex.png --matte both --brief
```

## 看哪里，付出多少代价

每隔一个材料单位看布边切向，最大折角从 38.63° 降到 9.22°，暗红折面边从 16.95° 降到 4.37°。金饰直边的 25.28° 折角降到浮点误差，厚度从 1.776–3.347 稳定在 2.560，离带边最少 5.69。仍能看见少量分段感。过早给满权重会把局部面积压到 4.07%，过软的候选有 7 个采样点伸出布边。

[接缝检查](ribbon-audit.json)在真实接合线每 4 单位取一点，共 13 点，另查带尾 3 点。37 帧各查 16 点，同姿态与缓停版实测最大接缝误差分别为 0.00002565 和 0.00002477，均在 0.01 内。笔半径从 32 缩到 25 会漏掉下角，带尾超差 70 次、翻面 24 帧，审片拒绝写出。若在已有网格上用严格增量笔触一次加满，单笔边向量检查也会拒绝。测试中分四笔加 0.24、0.26、0.25、0.25，每笔独立验 37 帧，最终逐点等于配方中的新建网格。

下表每格为 **RGB 单通道绝对差峰值 / 超过 8 的像素帧数**，左侧分带保色，右侧收口透墨。纸底对照同姿态、不透明原墨色的整幅画。深底只在原墨实色区对照均匀半透明墨色目标。对照组用同一条运动轨迹与网格，避免把形变计入色差。换底改善的同时，原纸上的抗锯齿边缘有代价。

| 版本 | 纸底 #f5efe1 | 深底 #172334 |
| --- | --- | --- |
| 同姿态 1× | 40 / 4274 → 49 / 6647 | 150 / 5465 → 9 / 1 |
| 同姿态 2× | 41 / 8490 → 49 / 13077 | 150 / 25524 → 15 / 10 |
| 同姿态 4× | 40 / 16953 → 44 / 26398 | 150 / 108955 → 13 / 15 |
| 弯袖 2× | 99 / 11263 → 45 / 13415 | 150 / 26137 → 13 / 2 |
| 缓停 2× | 40 / 8460 → 49 / 13053 | 150 / 25506 → 16 / 15 |

[数据与失败记录](ribbon-proof.json)中 `images` 的 `slit` 为定稿。三版各以 340×218、680×436、1360×872 看 37 帧，共 333 张软件 Chrome 输出。首尾 RGBA 一致，无翻面，无实芯像素变为全透明。另测白底和青底。四份工程含一次合并提交版均实际下载、重开、撤销、重做，播放器按 8 个时刻往返复验。下载物仅多 `workspace` 编辑状态。

按 o200k_base 计，合并返修和缓停的内联请求为 441 输入、123 回执 token，写满等价网格的请求为 3174、123。复用已保存的返修和 16 点检查，含双底图的单次命令从内联 903、154 缩到文件名短调用 48、154。后者不含首次写配方和选点。完整 27 次重演为 8311、2977，另 4 次文件对照和早一轮 16 次试作单列。以上只计命令与回执，图像阅读和脚本编写另计。
