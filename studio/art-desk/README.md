# 陌生原画作品台

解压完整的 `art-desk` 文件夹，直接在 Chrome 或 Edge 打开 `index.html`。页面包含原生 SVG、编辑器和静音成片。查看、比较、查局部、重算和下载均可在浏览器内离线完成。使用命令行才需要本地 Studio 源码。

## 从一个问题开始

1. 选「下午好」，点「对照问题处」。先看改前的腋下尖角，再点「改后」。保持局部取景，依次切到「屈肘」和「收臂」。停在 3.13 秒时腋线合拢，静止时两段线头之间保留原来的衣料色。
2. 到「在本机重放」，选「查局部」并执行。返回的是静止原画控制点。段号和点号从 0 开始，写回路径使用本地坐标。拆段后需重查编号。
3. 选「改一处」并执行。重算后比较标题、取景、原画、绑定、动画、姿态和资源。下载重算的工程并在编辑器打开，可撤销本次返修。每次执行都从同一份存档重新开始。
4. 选「从原画重做」并执行，检查基础配方能否从原画生成相同的创作内容。侧耳人像的基础配方已经包括睫线修订。其余作品的基础配方落在「改前」。
5. 选「枝头侧听」时，先放大 0.38 秒的眼圈，再看 1.73 秒收翼时枝条的位置。选「看成片」后可以逐帧前后看。点「编辑这一帧」，编辑器会打开影片使用的那一版并停在显示帧。帧号从 F0 开始。「编辑改前稿」和「编辑改后稿」则沿用原生舞台的当前时刻。

作品台里的 `parrot/base.svg` 是原画，`answer.json` 和 `repair.json` 对应制作记录的 `pose.json` 和 `detail.json`。前者建稿，后者只处理眼神、收翼和呼吸。`audit.json` 给出 32 个停栖检查点，`evidence.json` 包含原始试作记录。`variant.svgrig.json` 是可回编的成稿。文件名造成的默认标题差异不改变原画几何、动作或参数。

播放按钮驱动当前 SVG 工程。看成片使用选定版本的 MP4。「改前」和「改后」表示本次局部处理的两个版本。工作台采用已有作品的预演、编辑和查询引擎，页面内没有远程模型或上传入口。

## 独立重建

取下表原作页的原始 SVG，按给定文件名放进 `art-input`。原作者及许可由 Openclipart 标明，参见[站方的 CC0 1.0 说明](https://openclipart.org/share)。请使用对应版本，构建时会逐份核对 SHA-256。

| 文件及原作 | 原作者 | 原画 SHA-256 | 成片版本和尺寸 |
|---|---|---|---|
| `artist-wave.svg` · [Business Woman (#1e)](https://openclipart.org/detail/327517) | oksmith | `eb8c3a6a8051c9343ab20e98feb663003ff9d1563074451969e84cc729947a3e` | 改后，992 × 1240，30 fps |
| `artist-robot.svg` · [Friendly robot in yellow](https://openclipart.org/detail/289366/friendly-robot-in-yellow) | anarres | `7688d6450ac1dad98b3f54f34217814e8cce567c089c9ebbe2fadfe1df6e85a0` | 改前，680 × 890，30 fps |
| `artist-portrait.svg` · [Woman face](https://openclipart.org/detail/338832/woman-face) | molumen | `fb01a02a3ddfdfdbf5a16169511bc0fc641f693b69750f2437b546471d4ffa8a` | 改后，1120 × 1280，30 fps |
| `artist-dance.svg` · [A Girl Dancing](https://openclipart.org/detail/321883/a-girt-dancing) | hotta | `c94d14d21205f4d78d2f72e18c3ff25061e2d276473dbb5d9f68ed88b014475c` | 改前纸底，1252 × 2000，60 fps |
| `artist-parrot.svg` · [Parrot Colour](https://openclipart.org/detail/302549/parrot-colour) | j4p4n | `741ec355536c1eba84a3d8e099b766eec5e07d5ba4695de42bea27f160090f4a` | 改后，1152 × 1980，60 fps |

若沿用原四幅素材，可以省略鹦鹉。放入 `artist-parrot.svg` 后会重算这件作品及其查询和局部返修。成片沿用相同的 240 帧，归档版从透明序列另压了一次以减少循环首尾的量化差异。常规重绘按 Studio 默认编码输出。

在仓库根目录执行下列命令。使用本项目已有的 Node.js、Python 3.11+、Pillow、Playwright、Chrome、FFmpeg 和 ffprobe 环境。输出目录需为新目录。加 `--render` 只读取 SVG，逐件重放，使用 Studio 原生 `export-media` 串行导出，全部按每边两倍采样。压制舞者的 240 帧可能需要数分钟。

```powershell
node studio/art-desk/build.mjs art-desk art-input --render
python -B -X utf8 studio/art-desk/verify.py art-desk art-check
```

已有解压版时，可直接取其中的原画文件。下面的 PowerShell 从名为 `unpacked/art-desk` 的目录复制素材。省略 `--render` 时使用对应的存档 MP4，构建器会一并核对首次归档的成片摘要。不同编码环境的新片可以独立观看，重新打包时请从原画用 `--render` 制作。

```powershell
New-Item -ItemType Directory -Path art-input -ErrorAction Stop
$ids = @("wave","robot","portrait","dance")
if (Test-Path -LiteralPath "unpacked/art-desk/parrot") { $ids += "parrot" }
foreach ($id in $ids) {
    Copy-Item -LiteralPath "unpacked/art-desk/$id/base.svg" -Destination "art-input/artist-$id.svg"
    Copy-Item -LiteralPath "unpacked/art-desk/$id/film.mp4" -Destination "art-input/artist-$id.mp4"
}
node studio/art-desk/build.mjs art-desk art-input
```

## 从解压目录单独重做一处

把解压的 `art-desk` 放到源码仓库根目录。各作品的 `base.svg` 和 `answer.json` 用于生成 `project.svgrig.json`。修改工作副本时另取输出文件名。

```powershell
node studio/cli.mjs ai art-desk/robot/base.svg do art-desk/robot/answer.json --out robot.svgrig.json --brief
node studio/cli.mjs ai robot.svgrig.json find art-desk/robot/query.json
node studio/cli.mjs ai robot.svgrig.json do art-desk/robot/repair.json --out arm.svgrig.json --html arm.html --sheet arm.png --audit --brief
```

机器人只动软臂的一根控制柄，两个端点不变。舞者的局部处理会隐藏纸色，按已确认的 `#fefefe` 从 40 块实色边缘估算最小可行 Alpha，保留眼白和衣料白。原始透明度无法从一个底色唯一还原。检查鞋底和相邻衣料有没有透出其他颜色。侧耳人像按试作记录恢复半闭眼的旧睫线，存为 `portrait/variant.svgrig.json`。这一个案例从该文件执行 `repair.json`。页面自动选用正确输入。

## 怎样核验

验证器在断网浏览器内用 320、390、768、940、1180 和 1440 像素宽度检查布局，检查链接、原图和工程下载、影片播放、同帧版本切换、编辑器重开和撤销重做。每部影片点击三次回编，分别检查首帧、中段关键帧和末帧。原生舞台再各打开一次改前、改后，核对工作区时刻和暂停状态。对每一份作品再运行三条 CLI 命令，与网页的局部查询和两个重放结果逐项对照。结果在验收目录的 `proof.json` 和各作品截图里。窄屏使用桌面浏览器改窗口，不能代替真机验收。

表内是 AI 初遇原画、制作、尝试、返修和定稿时记录的 CLI 数据。各阶段含哪些内容由每个作品分别说明。完整调用与定稿存在重叠。图片、对话、开发过程与本次打包测试不计入。重放依赖原画与选定配方，不能据此推断任意陌生稿件的自动绑定成功率。
