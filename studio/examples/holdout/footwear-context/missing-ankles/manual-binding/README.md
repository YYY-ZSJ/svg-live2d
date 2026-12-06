# 用已经确认的关节点绑定源 SVG 绘片

在「结构分析与局部确认」选中原画上的单件或一组绘片，打开「从选区补建部件」。选定材质后，从「转轴根点来源」选择已经在肢体面板确认的关节，输入可见端点，保存部件。预览后点击「应用绑定」。如果后来重新指定关节位置，已有动画仍可播放。要把该部件绑到新位置，用相同的部件名保存新轴再绑定。文件命令和界面都使用 `structure.part` 与 `structure.bind`。[命令示例](../../../../../structure.md)

两幅完整角色均由脚本实际操作编辑器，分别指定每只鞋的源件、踝点及可见端点。两侧反向摆动 ±6°，每个角色有 25 个采样姿态。qubodup 是已观察到自动判定两鞋均为未知的回归。此前未在仓库使用的 arking 侧身站立，图中鞋底、裤腿和地面阴影相邻。两条轨道的名称是制作者根据画面位置指定，真实左右解剖归属仍未知。[输入与动作冻结](protocol.json) · [arking 原作](https://openclipart.org/detail/28402/standing-man) · [qubodup 原作](https://openclipart.org/detail/173958/cute-platformer-game-character)

| 检查 | qubodup | arking |
|---|---:|---:|
| 默认原生 SVG 与播放器，中性姿态、循环接点 | 逐像素一致 | 逐像素一致 |
| 与独立原生旋转相比，各通道差 ≤8/255 的整帧 | 21/25 | 25/25 |
| 单帧最大超限像素数 | 73 | 0 |
| 屏幕上绘片边界框四角的最大坐标误差 | 0.000205 px 以内 | 0.000005 px 以内 |
| 画面左右半幅实际随动超过 8/255 的像素数峰值 | 1,592 / 1,817 | 1,708 / 309 |
| 改填色、改节点分别改变的极限帧像素数（差 >8/255） | 10,129 / 734 | 1,245 / 86 |
| 改稿后的独立导出 SVG 对工程播放器 | 逐像素一致 | 逐像素一致 |

qubodup 失败的四帧集中在棕色鞋边。两种独立构造的原生 SVG 旋转之间在这些帧上均为零个超限像素。小于千分之一像素的全件仿射位置误差仍伴随边缘栅格差异，原门槛保留。两个角色的固定上部均逐像素稳定。直接编辑和 CLI 生成的两侧骨、绑定和控制参数逐字段相等。撤销重做后分别保存原工程和改稿工程，四份可编辑工程、两份独立极限帧 SVG 随回放归档。[qubodup 最大差异局部](replay/qubodup/largest-difference.png) · [qubodup 回放](replay/qubodup/poses.png) · [arking 回放](replay/arking/poses.png) · [qubodup 工程](replay/qubodup/editable.zip) · [arking 工程](replay/arking/editable.zip)

静止视觉登记把原图两轴各自映射到长边 640 的整数像素画幅；默认播放器按原纵横比等比适配。两种取景在 qubodup 的 607×640 和 arking 的 315×640 画面上分别有 2,880 和 3,091 个超限像素。原始颜色摘要按登记取景核对，动画帧按播放器同相机的原生 SVG 核对。[qubodup 取景记录](replay/qubodup/camera.json) · [arking 取景记录](replay/arking/camera.json)

在仓库根目录重放下列命令。逐帧文件的 `nativePixelGate` 记录是否通过。添加 `--require-native-match` 可把既有的独立原生像素门槛用于验收，程序会先写完两份角色的差异图与导出结果，再用退出码报告失败。[qubodup 全部姿态](replay/qubodup/result.json) · [arking 全部姿态](replay/arking/result.json)

```powershell
python -B -X utf8 studio/verify_reviewed_joint_pivots.py "$env:TEMP\manual-joint-pivots"
node --test studio/test_footwear_binding.mjs studio/test_structure_inspection.mjs
```
