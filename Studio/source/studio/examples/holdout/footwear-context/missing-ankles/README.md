# 姿态模型漏掉两踝时定位可见材质

在 Studio 的「鞋面与脚部归属」执行「复核可见鞋面」，再打开「肢体归属与随骨绑定 → 在原画上确认关节或取局部观察点」。当姿态模型漏掉两踝时，选择人物左踝或右踝可以查看有得票支持的原画局部。绿色点标记确实可见的源绘片。作者独立选择实际关节位置、填写依据，然后保存。也可以直接在完整原稿点选放大位置，适用于模型没有提供任何窗口的图。

服饰解析在正向和镜像取景上分别给出鞋类概率。只有两个取景的鞋类票都超过相应竞争类别、满足已有绘片准入条件、并且原画该处确有可见绘片时，窗口才提供见证点。原画上已确认或驳回的部件从这项搜索中排除。相连支持区共用一个观察窗口，见证点取支持像素中距离本组质心最近的实际像素。工程保存原画像素位置、SVG 坐标、可见窗口、每个参与原生绘片的像素数和原画指纹。左右归属来自独立的侧别判断，关节与蒙皮分别使用正式绑定命令写入。

## 两个独立原稿及一个开发回归

原画与取景在 `e16a8ca` 登记，窗口算法于 `19da135` 冻结。首测分开运行自然踝点和主动去除双踝的条件。后者复用同一份逐像素服饰分数，以便单独检查姿态输入缺失时的行为。每位有鞋角色另提供两个人工参照踝点，重测材质与侧别。各条件逐件核对旧方法，材质判定和自动轴都与基线相同。[原画登记、输入与预设通过条件](protocol.json)

| 角色与状态 | 自然姿态观测 | 明确去除双踝后 | 对照原稿的结论 |
|---|---|---|---|
| Firkin，《Cartoon man 15》，已调试 | 模型漏掉双踝。两处窗口分别命中 `path18498` 和 `path18506`。 | 两处窗口分别含 5,982 和 5,827 个支持像素，覆盖 18 和 25 个可见绘片。 | 原稿 12 个鞋点在自动条件下仍为待确认。作者核对两个踝点后 12 个成为候选鞋面。两处实际踝点都在各自局部视图内。[逐点证据](first-pass/firkin/result.json) |
| qubodup，基于 PeterBrough 原作的《Cute Platformer Game Character》，独立正例 | 模型给出双踝，10 个可见鞋点仍待确认。 | 期望两个观察窗，实际为零，独立正例失败。 | 两只深棕鞋在正向和镜像取景的平均分分别为 0.2673 / 0.2366 和 0.3495 / 0.2847，未达到既有画片门槛。给定两踝后，这 10 点仍待定。[原稿](https://openclipart.org/detail/173958/cute-platformer-game-character) · [逐点证据](first-pass/qubodup/result.json) |
| voyeg3r，《boy-teaching.svg》，独立负例 | 模型自然漏掉两踝。原稿从头部画至裤腿上段，画布下方为空白。 | 期望零窗口，实际为零。 | 两种条件都没有误报待确认鞋区，也没有派生足部轴。此图是作者发布的原画。[原稿](https://openclipart.org/detail/278094) · [逐点证据](first-pass/voyeg3r/result.json) |

两个新原稿随附作者公开的源 SVG 和固定画面的 PNG，采用 Openclipart 的 CC0 授权。预登记期间另有一幅含 Illustrator 私有 `foreignObject` 的原稿被当前静态导入器拒绝，一幅线稿缺乏可确认为鞋的轮廓。两幅均在运行模型前排除。Firkin 是已知开发角色。关联的手动位置来自 Codex 对原图的静态判读，隐藏踝的真实位置和真人修正耗时未知。[许可](https://openclipart.org/share)

在 Firkin 的编辑器实测中，自动化脚本选了两个有投票支持的原画窗口。在 qubodup 的编辑器中，脚本按事先核对原稿的位置选了两处局部放大，再在图上点选踝。四次实际关节点选与预登记位置相距 0.43 至 1.04 个界面像素，保存时通过坐标输入框写入精确的预登记位置。返回全图或切换放大倍率时，待提交坐标和文字均保留。两个工程都经过撤销、重做、保存与离线重开，保留了模型的初始观测和人工指定的位置。[Firkin 的原画局部](interaction/firkin/evidence-window.png) · [qubodup 手选放大](interaction/qubodup/manual-zoom.png) · [Firkin 可编辑工程](interaction/firkin/editable.zip) · [qubodup 可编辑工程](interaction/qubodup/editable.zip)

## 复现

安装 Studio 已用的本地 Chrome、Playwright 和固定 ATR/姿态模型缓存后，在仓库根目录执行下列命令。使用 Git 历史中的基线模块核对每个源件，随后启动实际编辑器做原图点选、撤销、重做、保存和离线重开。

```powershell
python -B -X utf8 studio/verify_missing_ankle_windows.py "$env:TEMP\footwear-windows"
python -B -X utf8 studio/test_footwear_regions.py
```
