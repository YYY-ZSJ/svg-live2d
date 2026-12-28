# 离线发行

[Studio v0.1.0-alpha.2](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2) 的工作台在 `Studio/index.html`，根目录的 `启动 Studio.html` 是单文件编辑器。开发者按下文打包生成的 ZIP 则从 `index.html` 或 `start.html` 进入。`start.html#new` 新建工程，`start.html#open` 选文件，`start.html#portrait` 打开头像练习。编辑和播放均可离线运行。

下载 [Studio 2026-12-18.1](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)，全部解压后打开 `index.html`。首页提供千夏的全幅与特写成片、六个独立建模工具和七个可编辑工程。围巾教程所用的原始画稿、重放脚本和成片在 `projects/neko/assets/`。自有程序见 `source/LICENSE`，各类示例与外部资料见 `source/docs/RIGHTS.md`。

想用自己的参数复建时，可单独下载[六项技能](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)或[主技能](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d.zip)。[发行说明](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/2026-12-18.1)和 [SHA-256 摘要](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/SHA256SUMS.txt)可用于核对下载。

在编辑器顶栏点「导出动画」，可以选择 [Spine 4.2 逐帧保真或可编辑骨架](export.md#spine)。Windows 用户可另用包内的 `成片转Spine.cmd` 转换视频和 PNG 序列，环境要求见包内使用说明。

## 从当前源码打包

当前源码重新生成的编辑器支持[原生独立交付](export.md#从当前工程独立交付)。无需安装 Spine 或 Cubism。上方历史发行包维持原状。[单工程便携包实测](roadmap-evidence/source-rebuild.json)从压缩包内的源码重新生成编辑器、播放器，再修改、撤销、下载和重开。

在仓库根目录用 Python 3.11+ 和 Node.js 24 运行以下命令。输出使用新文件名，避免覆盖历史包。

```powershell
python -B -X utf8 studio/release.py studio/examples/creator-release.json Studio.zip
python -B -X utf8 studio/package_skills.py downloads
```

第一条生成 Studio，第二条在 `downloads/` 生成主技能和六项合集。正式清单启用 `"modeling": true`，现场从将要发出的六个技能重建示例，检查来源和几何再提取离线页。`"showcase": "sunna-v14"` 将仓库已有的两张演示 GIF 放在启动页首位。自选工程清单可以省略这两项，保留原有的工程与主技能。

在解压后的 `source/` 或六项合集根目录，运行 `node modeling/rebuild.mjs --input modeling/example --out study`，再用 `node modeling/rebuild.mjs --check study` 回读。详见[建模练习](../modeling/README.md)。

完整解压并打开 `index.html`，可以离线编辑、播放或选取四种给智能体的任务说明。包中 `source/svg-live2d/` 随附技能、脚本、模板和图例，`source/studio/` 保留工程命令。单独安装技能时复制整个 `source/svg-live2d/`。给已有工程做绑定时保留两者，从 `source/` 执行[示例](../svg-live2d/references/08_智能体绑定与复查.md)。本地构建不等于完成下方验收。需要已验证的构建可在 [Actions](https://github.com/YYY-ZSJ/svg-live2d/actions/workflows/studio-release.yml) 选择对应提交通过的任务，下载仍在保留期内的 `studio-creator-<提交号>`。

## 固定七角色发行验证

从 Git 仓库根目录运行。使用 Python 3.12+、Node.js 24、Chrome、FFmpeg 与 FFprobe。建议在虚拟环境安装验收依赖。双击便携包的用户无需安装这些构建依赖。

```powershell
python -m pip install -r studio/requirements-release.txt
python -B -X utf8 studio/verify_release.py ../studio-verified
```

指定新的空目录。脚本锁定当前 HEAD 的完整提交号，以 [git archive](https://git-scm.com/docs/git-archive) 导出干净快照，未提交改动不参与。验证脚本本身也必须与 HEAD 一致。每一阶段的日志和总体结果保存在输出目录，失败返回非零。核对 `verification.json` 的 `passed`、提交号和 SHA-256，再使用该目录的 ZIP。

| 固定检查 | 通过条件 |
| --- | --- |
| Node、SVG 导入与检查 | 同时运行非夹具的 `test_*.mjs` 与 `test-*.mjs`，至少 150 项，跳过或待办均失败。覆盖重复分析的历史、重做和备份。原稿诊断与草稿再编辑进入浏览器验证 |
| 智能体与曲线绑定 | 检查技能内相对链接、提示词复制、文档绑定示例的预览与撤销重做、相对图片资源的替换重开。用实际曲面末端的两个顶点复核 41 个姿态的行程，并检查纯色绘片在 7 个角度的内部覆盖 |
| 发束与手部穿插 | 改动部件归属、撤销和重做后同姿态画面不变。整组与分层绘制分别对照原生绘序，核对 49 帧与 3 次时间跳转。两种画法互相比对时不允许预乘通道差超过 8/255 的像素 |
| 拆分和变形器 | 丢失骨权重的负对照必须产生差异，修后原例 6 帧一致。弯曲与逐顶点网格各 6 帧和独立分片绑定对照。另测混合骨骼、失败回滚、鼠耳眨眼、衣袖嵌套变形、编辑器和播放器 |
| 完整创作与默认导出 | 围巾和鞋面分别从原稿导入并改稿，各 25 个姿态，验证重开和命令重建。独立检查正反极限 SVG、默认 PNG 及 H.264，另测发束和默认舞台合成 |
| 动作预检 | 无关键帧试摆、补后原范围复查、透明衣料与完整粉发工程。不能只凭静止无差宣告通过 |
| 发行物本身 | 按 [creator-release.json](examples/creator-release.json) 构建。断网重开七角色，逐字节重建 14 个 HTML 入口，实改路径画色并核查三时刻、历史和保存。只保留验收通过的同一份 ZIP |

推送、拉取请求和手动运行使用同一条命令。配置见 [GitHub Actions 工作流](../.github/workflows/studio-release.yml) 及[官方工作流语法](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)。结果和日志分开留存，工作流不发布公开 Release。仓库是否要求合并前通过检查由 GitHub 分支规则决定。下文的自选工程打包与仅查哈希均不能代替固定检查。

网格拆分同时记录与未拆原稿的四倍渲染差异。互不相交的实色轮廓样例在变形器和逐顶点权重两种情况下都须与未拆和手工分绑的 6 帧逐像素一致。`contour-surface.json` 仍记录 `unsplitWithin2` 供旧报告对照。请结合原稿复核。自动发行验证只确认已接入的回归条件，不能作为母版全像素还原或全部产品能力达标的结论。

## 单独打包与历史发行

用 Python 3.11+ 和 Node.js 22+ 将一个或多个工程打进同一份 ZIP。解压后双击 `index.html` 可以选择不同角色的编辑器或播放器。离线页面使用原生 ES 模块，已在 Chrome 验证。保存的 JSON 工程可再次编辑。

历史试用包基于 `3f04c9e` 的独立快照。解压后打开 `index.html`。七份工程的填充或描边编辑、三个时刻的成品、编辑器撤销重做、下载重开和独立播放器均在断网条件下核验。随包源码可逐字节重建十四个入口。[下载七角色 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip) · [离线核验、公开下载摘要和版本](examples/export-evidence/creator-release7-contours.json) · [前版七角色验收](examples/export-evidence/creator-release7.json) · [前版五角色验收](examples/export-evidence/creator-release5.json)

`profile.json` 中的文件路径相对清单所在目录解析，也可写绝对路径。每个工程给出在发行包内部使用的独立 ID、素材来源与已有许可说明。`assets` 可选，列出的文件随包提供。

可用 `"paintCheck":{"id":"某条原路径","name":"stroke","value":"#00f1a8"}` 登记一次源稿改色验收，`name` 可取 `fill` 或 `stroke`。发行验收会核实三个登记时刻都能看到编辑结果，再通过界面执行撤销、重做与保存，分别重建编辑器和独立播放器，并比较改稿后的像素。原角色工程保留发布时的画色。

```json
{
  "title": "SVG Live2D Studio",
  "projects": [
    {"id":"mouse","project":"studio/examples/mouse-head.svgrig.json","source":"仓库内鼠耳示例；发束及眼睑已有人工标注","license":"按原工程所附说明使用"},
    {"id":"my-character","project":"角色/我的工程.svgrig.json","source":"填入实际作者与来源","license":"填入素材已有许可说明","assets":["角色/素材许可.txt"]}
  ]
}
```

```powershell
python -X utf8 studio/release.py ./profile.json ./SVG-Live2D-Studio.zip
python -X utf8 studio/test_release.py ./SVG-Live2D-Studio.zip ./发行验收.json
python -X utf8 studio/test_release.py ./SVG-Live2D-Studio.zip --hash-only
```

每个 `projects/<id>` 包含编辑器、播放器和完整可编辑工程。发行器首先复制 `source/studio`，然后使用这份源码快照执行各工程的可选 `commands` 配方并打包。`manifest.json` 记录原始工程和随包工程的 SHA-256、配方执行后的实际资源哈希、修订号、素材来源及许可说明，并覆盖除清单自身外的每个文件。相同输入与工具环境可重建相同字节的 ZIP。正式发行前宜运行完整验收。`--hash-only` 只读取清单和 ZIP。

对于 SVG 中引用的相对图片、CSS 图片和字体，打包器读取工程目录中的对应文件并将 MIME、原始字节和 SHA-256 写入工程资源表。位于工程目录以外的资源可通过 `assets` 明确提供。渲染时在派生 DOM 中解析本地资源，源 SVG 内的原 URI、路径和稳定 ID 继续保留。工程资源已随下载的 JSON 一起保存，换目录重开时仍能工作。原始模型中的 `#id` 和已内嵌资源继续由浏览器解析。外置 SVG 片段与 CSS `@import` 需要先合并至源文件；外网资源需显式提供字节。发行器会报出无法解析的依赖。

完整验收会校验哈希，解压到新目录，在完全断网的 Chrome 中打开每个角色的页面，比较 3 个时刻的状态，执行一次可撤销的编辑、保存与关闭重开，还会用包内源码逐字节重建两个页面。资源专项用鼠耳工程和一个图片测试夹具构建两次 ZIP，移走原图后检查页面实际像素。

`manifest.json` 的 `dependencies` 分项列出离线浏览器、命令行、截图、视频、视觉模型及外部兼容读取器所需条件。视觉分析所用 Python 包直接读取本次发行附带的 `vision/requirements.txt`，下载位置与字节校验值指向同包的 `vision/weights.py`。默认发行包含分析源码和回归工具，权重依赖通过 `PUPPET_MODEL_DIR` 管理。进入 Studio、修改原生 SVG 和播放已有角色时不需要这些权重。使用系统字体的文本外观受系统字体安装情况影响；需要固定字形时可将字体登记为工程资源。

双解析器材质复核的线性系数随包保存在 `source/studio/vision/material-fusion-v1.json`。需要重新分析时，在本机配置这两套解析器。已计算的候选、已确认的材质和绑定随工程保存，断网可继续编辑和播放。

```powershell
python -X utf8 studio/test_release_assets.py
```

### 带成片的放映室

在对应的工程条目中加入 `movie`。只有构建含影片的发行包时才用到 FFmpeg 和 FFprobe，看片、逐帧检查和回编都可离线完成。影片应来自该工程执行完配方后的完整主轴，从 0 秒起，不带片头或片尾补帧。

```json
{
  "movie": {
    "file": "角色/招手.mp4",
    "category": "肩袖接线",
    "note": "先看肩部，手抬起来时再看袖口。",
    "cover": 1.56,
    "markers": [[0.68,"抬臂"],[1.56,"挥手"],[1.89,"屈肘"],[3.13,"收臂"]]
  }
}
```

只填 `file` 即可。影片用 H.264 MP4，可有 AAC 音轨。封面和书签按秒取最近的画面，不能取到结束时间。默认按视频轨的标称帧率检查，若探测值不准确，可在 `movie` 内写 `"fps": "30000/1001"` 或数字。发行器解码每帧并比对显示时间戳、帧数和片尾，保留短尾帧。封面取自影片的实际帧。相同帧数和时长无法辨别两份画面内容不同的稿件，交付时仍需对照关键姿态。

解压后从首页打开 `films.html`，用进度条的左右键逐帧移动，用「定位此帧」记下链接。比如 `films.html#mouse/47` 对应工程 `mouse` 的第 47 帧，首帧从 0 计数。「编辑这一帧」进入暂停的主轴，「实时预览」尝试从该帧用 WebGL 2 继续播，遇到不支持的效果会提示并切换为 SVG。「下载工程」保留编辑历史。影片另附于 `projects/<id>/film.mp4`，不写入工程。

暂停后用「查绘片」定位单角色，勾选「同时查骨权重」查看笔刷附近的骨骼影响。分场片点「查演员」按前后顺序列出候选，勾选「同时查绘片」分别解析当前姿态下的绘片。可以连续选 24 点，逐个撤回。定位采用实际送显帧，排除黑边，换帧保留坐标，换片清空。

点「复制命令」后，在解压目录的 PowerShell 7 执行。命令只读工程，演员几何查询只需 Node.js。绘片和权重还需要 Python、Playwright 与本机浏览器。参阅[局部返修](AI制作.md#从成片回到这一笔)。

已经有多幕剪辑或自定义目录时，可单独运行 `node studio/build-films.mjs 展台/index.html`，从标准输入读取 JSON。所有路径相对输出页，文件要先放进展台目录。需要生成取点命令时在顶层加 `"cli":"source/studio/cli.mjs"`。单角色出片用过 `--view` 时，在对应片目加上 `"view":[342,86,682,682]` 等实际裁片参数，避免把特写中的像素误当整幅原稿的位置。分场片由镜头决定取景。以下示例对应一部含叠化的分场片。

```json
{
  "title":"动画作品选",
  "films":[{
    "id":"scene","title":"月下会合",
    "video":"scene/film.mp4","project":"scene/film.scene.json","editor":"scene/index.html",
    "cover":5,"markers":[[3.75,"叠化"],[5,"会合"]]
  }]
}
```

分场用工程的画幅、帧率和扣除转场重叠后的总帧数，编辑器链接为 `?frame=90`。普通工程的链接为 `?time=3.75`，可再给 `player` 指向独立播放页。构建器将核验后的片单写入标准输出，并生成放映页和 `posters/` 封面，不覆盖同名文件。用 `python -m unittest test_release_films` 复验短尾帧、错误影片拒收和断网回编。

## 导入和管理工程内的资源

编辑器中的“工程资源”面板可以选择文件、指定原 URI、导入或替换字节、查看真实摘要与引用对象。选定 `image` 或 `feImage` 可切换其资源，或解除引用。资源仍被样式或对象引用时，移除操作会列出需要先修改的对象。上传、替换、解除和删除均可撤销与重做。浏览器与 CLI 在提交事务时校验相同的内容摘要。[SHA-256 规范](https://csrc.nist.gov/pubs/fips/180-4/upd1/final)

```powershell
node studio/cli.mjs resources ./角色.svgrig.json
node --test studio/test_resources.mjs
```

接口范例 `{"op":"resource-set","uri":"art/ink.png","mime":"image/png","data":"…文件字节的 base64…"}` 接受可选的 `sha256`。`{"op":"resource-attach","id":"image1","uri":"art/ink.png"}` 为现有图像切换内容，`uri:null` 可解除。`{"op":"resource-remove","uri":"art/ink.png"}` 删除表项。浏览器内调用 `studio.resources("art/ink.png")` 可读取 MIME、字节数、SHA-256 和源 SVG 引用 ID。随包代码包含 `studio/vision` 的视觉分析模块和依赖清单。历史回归素材可按文件名在源码仓库核对。[示例工程与研究素材](https://github.com/YYY-ZSJ/svg-live2d/tree/main/studio/examples)

在正式发行的五个工程上，验收固定每个画幅的长边为 384 px，短边按原比例计算。程序记录开始、中途和结束时的 RGB 摘要，并比较编辑器与播放器。保存后在新页面直接读取停帧，验证已保存的视图和求值状态。ZIP 和原生源工程另有独立 SHA-256，断网请求数与实际浏览器版本写入验收记录。[发行包及验收记录](../examples/studio-2d5/README.md)

## 中断写入与可选依赖

从仓库根运行以下命令。第一项会实际终止测试工程的写入进程，第二项分别验证缺失、损坏和可用的本地依赖。

```powershell
python studio/test_disk_recovery.py
python studio/test_optional_dependencies.py
node studio/cli.mjs analyze studio/examples/crystal.svgrig.json ./候选.json --offline --general
```

`recover 原工程 新文件 --latest-valid` 优先取当前完整工程，再尝试上一有效备份。两份都无法验证时会分别报出原因。普通 `recover` 继续用上一版。恢复前先写同目录临时文件，再独占发布；本轮 Windows NTFS 验证了发布前终止时目标仍不存在。不能创建硬链接的文件系统会回退到独占复制，复制时的掉电行为尚未实测。[Node 文件系统接口](https://nodejs.org/api/fs.html#fslinksyncexistingpath-newpath)

实测覆盖首次生成备份前、主文件原子替换前和替换后强制终止三个时刻，恢复文件与选中的有效版本逐字节一致。随后对恢复副本编辑和撤销均成功。损坏 JSON、错误骨绑定、资源摘要失配、过期事务、竞争恢复到同名文件，以及构建坏工程覆盖已有发行包均有回归。已验证篡改 ZIP 内的工程会报告具体文件。

视觉分析的 `--offline` 使用本地检查过 SHA-256 的公开解析和姿态权重，历史单独转换的头像权重由用户提供。SVG 引用的外置素材须已纳入工程资源表。实测空缓存和损坏缓存均给出对应错误；在有权重的机器上运行 Crystal 回归，代理请求为零。有完整工程资源时也验证了停用网络后保留原 HTTP URI 的图片仍能产生正确颜色和对象 ID。该测试只核实依赖和输入来源。MP4 缺少 FFmpeg 时在抓帧前给出提示；本机使用已有 FFmpeg、FFprobe 实际导出并读回三帧 H.264 和 AAC。依赖完整性和可选模型仍需在目标机器上分别检验。
