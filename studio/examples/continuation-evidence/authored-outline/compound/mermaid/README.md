# 未见美人鱼原稿上的复合路径首测

作品为 johnny_automatic 的《Mermaid with Blonde Hair》，原稿来自美国专利图。作者和角色此前未进入本项目数据。输入在 `efa4c41` 登记，使用 `4cda854` 实现。按事前规则只取原稿中子路径数量最多的独立绘片，再取首、中、末三条。程序选中 `native-path-668`，含 647 条子路径。[原作者作品](https://openclipart.org/detail/2780/mermaid-with-blonde-hair) · [许可](https://openclipart.org/share) · [登记与 SHA-256](registration.json)

| 子路径（从零起） | 640 px 编辑器试分离的峰差 | 1024 px 裸 SVG 独立渲染的峰差 | 独立渲染超出 2/255 的像素 | Studio 决定 |
| --- | ---: | ---: | ---: | --- |
| 0 | 255 | 255 | 10,569 | 拒绝 |
| 323 | 161 | 162 | 132 | 拒绝 |
| 646 | 162.11 | 161 | 146 | 拒绝 |

A 将三个候选分别直接分离，三份原画全部发生超限变化。B 在 640 px 测量，三次都未给出可应用的分离命令。1024 px 独立复核支持这三次拒绝。在这张图的三个登记位置上没有安全正例，也没有获得新的运动绑定。编辑器与独立渲染在 640 px 对超差面积各有 14 像素的计数差异。原始结果均保留。该案例现作回归使用。[逐项原始结果](first-pass.json)

在仓库根目录运行 `python -B -X utf8 studio/verify_contour_holdout.py 新输出目录`。
