# SVG Live2D Studio

[简体中文](README.md) · **English** · [日本語](README.ja.md) · [한국어](README.ko.md)

Animate layered SVG characters in your browser. Direct a glance, rig the limbs and keyframe a performance. Export an interactive page, a video or a Spine animation.

**[Download Studio Alpha](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip)**　·　[Standalone editor](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html)　·　[Stable ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)　·　[Release notes & known issues](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)

[<img src="examples/previews/studio-v0.1.0-alpha.2.png" width="880" alt="Studio Alpha editing a portrait with a layer panel, live preview, timeline and controls for head rotation, blinking and gaze">](examples/previews/studio-v0.1.0-alpha.2.png)

**v0.1.0-alpha.2**　Open `启动 Studio.html` and drop in an SVG, or click **巡夜猫** to adjust the portrait’s head, gaze and blink. Extract the full ZIP and open `Studio/index.html` for seven editable projects and six modeling tools.

[Workbench preview](examples/previews/studio-v0.1.0-alpha.2-workbench.png) · [AI editing workflow](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/AI制作.md) · [Authoring Skill](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/svg-live2d/SKILL.md) · [Web runtime](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/Web运行库.md) · [Modeling tools](#modeling) · [Editable tutorial](#tutorial) · [Spine 4.2](#spine) · [All downloads](#downloads)

## Sunna from Zenless Zone Zero · Six-second loop

[<img src="examples/previews/sunna-v14.gif" width="247" alt="Sunna leans forward, lifting her overlapping hands as the wings on her backpack sway">](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) [<img src="examples/previews/sunna-v14-detail.gif" width="300" alt="Close-up of the same animation showing Sunna’s fingertips, blink and moving hair clips">](examples/previews/sunna-v14-detail.gif?raw=true)

Watch the weight shift and the wings in the full frame. The close-up shows how the fingers overlap and the clips follow the hair. Sunna is a rendered showcase. For a project you can edit, start with the scarf tutorial below.

**[Watch the HD MP4](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.mp4)** (1038 × 1516, 24 fps) · [Open the full GIF](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) (640 × 934)

<a name="modeling"></a>

## Six modeling tools

Open `Studio/index.html` in the Alpha package or `index.html` in the stable package. Choose a tool under **建模试摆**. In **衣装** (clothing), raise the arm with **抬臂**. Compare the cuff’s seam length with its apparent width and watch the fabric gather at the elbow.

[<img src="examples/previews/modeling-tools.png" width="850" alt="Offline studies for face and hair, hands, limbs and footwear, torso, clothing and skin tones">](modeling/README.md)

**[Download all six skills](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)** · [Rebuild with your own measurements (Chinese)](modeling/README.md) · [See the tools](modeling/preview/garments.png)

<a name="downloads"></a>

## Downloads and setup

> [Alpha release notes](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)　Open the editor in a recent version of Chrome or Edge. Your project files stay on your device.

| Use | Get it | First step |
| --- | --- | --- |
| Offline Studio · Alpha | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip) | Open `Studio/index.html` to start a project or work on an existing SVG. The standalone editor includes an editable portrait. |
| Standalone editor | [HTML](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html) | Download the HTML file and open it in Chrome or Edge. |
| Alpha source | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/svg-live2d-0.1.0-alpha.2-source.zip) · [Browse source](https://github.com/YYY-ZSJ/svg-live2d/tree/v0.1.0-alpha.2) | Source, tests and examples for this release. [Checksums](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SHA256SUMS.txt) |
| Stable Studio | [Download ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip) · 2026-12-18.1 | Extract all files and open `index.html` in desktop Chrome or Edge. Includes six modeling tools and seven editable projects. The interface is in Chinese. |
| Six modeling skills | [Download bundle](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip) · 2026-12-18.1 | Copy the six `svg-live2d*` folders to `.agents/skills/`. Keep `modeling/` alongside the skill folders in the extracted bundle to rebuild the examples. |
| Standalone AI skill | [Download skill ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d.zip) · 2026-12-18.1 | Extract `svg-live2d/` into your project’s `.agents/skills/` folder and invoke `$svg-live2d` in Codex. |
| Spine 4.2 examples | [Download examples](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-spine-examples.zip) · 2026-12-18.1 | Unzip the archive and import `frames/skeleton.json` for full frames or `rig/skeleton.json` for an editable rig. Set the import scale to 1. |
| MDPro3 summon animation skill | [Download ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/mdpro3-summon.zip) · v1.0.0 | Extract into `.agents/skills/` and call `$mdpro3-summon` to combine a transparent character, effects, a card nameplate and sound into an MP4. [Setup and demo (Chinese)](mdpro3-summon/) |
| Windows x64 toolkit | [Download ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/svg-live2d-toolkit-windows-x64.zip) · 2026-12-05.1 | Extract and run `svg-live2d.cmd doctor`. Includes Python, Node.js, Chromium and FFmpeg. |
| Examples and assets | [Scarf tutorial](examples/chibi-neko/README.md) | In the Alpha package, open `Studio/projects/neko/assets/stilg4r.svgrig.json`. |
| Studio development build | [Verified builds](https://github.com/YYY-ZSJ/svg-live2d/actions/workflows/studio-release.yml?query=branch%3Amain+is%3Asuccess) | Sign in to GitHub, select the latest successful main run and download `studio-creator-…`. Extract it and open `index.html` in Chrome or Edge. |

[Release notes and checksums](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/2026-12-18.1) · Development artifacts expire after 14 days. The offline page does not call an AI service.

[Stable checksums](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/SHA256SUMS.txt) · [Build locally](studio/release.md) · [Project versions and export](workflow/README.md) · [Skill source](svg-live2d/) · [MIT license for code](LICENSE) · [Art and third-party terms](docs/RIGHTS.md) · [Earlier seven-character demo](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip)

<a name="tutorial"></a>

## Make Chibi Neko’s scarf swing

| Original SVG | Two-second loop | Recolored and reopened |
| :---: | :---: | :---: |
| [<img src="studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg" width="205" alt="Chibi Neko · Original SVG">](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) | [<img src="examples/chibi-neko/scarf.gif" width="205" alt="Chibi Neko · Two-second loop">](studio/examples/creation-evidence/stilg4r.mp4) | [<img src="examples/chibi-neko/reopened.png" width="205" alt="Chibi Neko · Recolored and reopened">](examples/chibi-neko/README.md) |

The stripes, shading and outline move with the loose end. The neck wrap stays in place. Change the stripe to green, save the project and check both ends of the swing.

**[Seven-step walkthrough (Chinese)](examples/chibi-neko/README.md)** · [Original SVG](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) · [Editable project](studio/examples/creation-evidence/stilg4r.svgrig.json) · [Full MP4](studio/examples/creation-evidence/stilg4r.mp4) · [Replay script](studio/examples/creation-evidence/stilg4r-script.json)

<a name="spine"></a>

## Bring the scarf animation into Spine 4.2

Open the editable project above and click **导出动画** (Export animation) in the toolbar. Choose **逐帧保真** to keep each frame as a full PNG or **可编辑骨架** to adjust the scarf’s motion in Spine. Click **导出文件**, unzip the download and import `skeleton.json` into Spine.

<details>
<summary>Preview the new export panel</summary>

[<img src="examples/chibi-neko/studio-spine.png" width="820" alt="Frame-by-frame and editable rig export options in the Chibi Neko project">](examples/chibi-neko/studio-spine.png)

</details>

Both options are also available under **导出画面与动画** in the right sidebar. The CLI can convert an existing MP4, WebM, GIF or Studio PNG sequence to a frame-by-frame animation. On Windows, you can also drop the file onto `成片转Spine.cmd` in the Studio package. [Commands, import steps and limitations (Chinese)](studio/export.md#spine)

### Hand an existing drawing to an agent

> Use $svg-live2d to make a six-second loop from this illustration. Stagger the hair motion and keep the clips attached to their strands. Show me the layer plan first.

Give a vision-capable agent the layered SVG or saved `.svgrig.json` and describe what should move and what should stay fixed. The agent can identify materials and joints, rig the parts, and test hair branches, strands behind hands and translucent fabric. It needs local file and tool access. No masks or model weights are required from you.

[Build guide](studio/release.md) · [Four task prompts](svg-live2d/references/07_AI拆分与补画提示词.md) · [Rigging example](svg-live2d/references/08_智能体绑定与复查.md)

## What you can edit in Studio

[<img src="examples/mouse-head-studio/editor.png" width="720" alt="Early Studio build with the mouse-eared character. Layers are on the left, the canvas and timeline in the center, and head and eye controls on the right.">](examples/mouse-head-studio/README.md)

[Explore the mouse-ear sample and its controls](examples/mouse-head-studio/README.md)

- **Vector artwork** — Drag Bézier handles to refine a silhouette. Edit gradients, strokes, clipping paths and draw order. Group each lock of hair with its highlights, clip and outer border so the shapes stay individually editable.
- **Rigging and motion** — Place pivots at the shoulders, elbows and neck. Give loose strands and earrings a delayed swing. Combine blinks, gaze, breathing and gestures on the timeline, and inspect overlaps at both ends of a movement.
- **Projects and exports** — A `.svgrig.json` project stores the SVG artwork, rig and motion. Reopen it to edit, undo or redo. Package a standalone HTML editor or player, or export transparent PNGs, frame sequences, GIFs and MP4s.

## More animation studies

| Red-Eyes dragon | Nazrin | Pink-haired girl |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="180" alt="Red-Eyes dragon">](examples/steel-dragon.gif?raw=true) | [<img src="examples/previews/mouse-eared-girl.gif" width="180" alt="Nazrin">](examples/mouse-eared-girl.gif?raw=true) | [<img src="examples/previews/pink-ribbon-girl.gif" width="180" alt="Pink-haired girl">](examples/pink-ribbon-girl.gif?raw=true) |

### Kurisu Makise and the TV wall

[<img src="examples/previews/kurisu-tv-wall.gif" width="196" alt="Kurisu Makise and the TV wall">](examples/kurisu-tv-wall.gif?raw=true) [<img src="examples/previews/kurisu-blink.gif" width="210" alt="Blink close-up">](examples/kurisu-blink.gif?raw=true)

Two slow blinks and a row of television screens changing out of sync share one six-second timeline. [MP4](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-v7.mp4) · [Editable project](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-project-v7.zip)

Original Kurisu illustration credited to ©2009–2012 5pb. / Nitroplus.

### Gandora

[<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="180" alt="Gandora">](examples/gandora.gif?raw=true) [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="340" alt="Layer and occlusion walkthrough">](svg-live2d/references/甘多拉图例.md)

Compare the eight-second animation with the six planning views to see how the armor behind the foreclaw was reconstructed. [Full loop](examples/gandora.gif?raw=true) · [Layer and occlusion walkthrough](svg-live2d/references/甘多拉图例.md)

## From illustration to loop

Aim for 100% fidelity with independently editable vector paths. Preserve the light, gradients and texture even when this increases file size. Once an independently movable group aligns with the original, you can sample colors densely within its visible area. Adjust SVG gradient stops according to the fitting error and draw highlights and shadows as separate curves. Keep bitmaps, pixel mosaics and drafts made by automatic color separation out of the master.

Check the difference image at the original size, render details directly from the SVG at 4× and edit a node and a color. Correct any mismatches, recheck the same area and record any remaining differences. [Crystal sprite example in Chinese](工具集使用说明.md#材质与其他工具)

[Verify ownership → Review occlusion → Check connections and binding → Map exposed gaps → Reconstruct missing art → Validate in motion](svg-live2d/references/06_动作范围与补画.md)

Use the six reference views and inspect the original behind each foreground part. Static illustrations can leave hidden areas empty. For animation, test the agreed extremes of limbs, braids, fabric and props, together and separately. Combine missing areas per underlying surface, continue the original paint there and replay the export three times at normal speed.

[See the base shape, shading and highlights of Gandora’s wing armor alongside the reference](svg-live2d/references/翼甲校色对照.png) · [Masks and strand inputs](svg-live2d/references/01_拆分与参考图.md)

## Render your first animation on Windows

Open PowerShell in the extracted portable toolkit. These commands create a fresh project from the bundled Crystal Sprite and render it to MP4. For your own character, use the same folder layout and replace `character.svg` and `rig.config.js`.

```powershell
.\svg-live2d.cmd doctor
.\svg-live2d.cmd init my-sprite
.\svg-live2d.cmd video my-sprite --out my-sprite/loop.mp4
.\svg-live2d.cmd gif my-sprite/loop.mp4 my-sprite/loop.gif
```

## Open a sample from source

Run these commands from the repository root with Node.js 22 or later. The first checks resource references in the Crystal Sprite artwork. The second builds `studio.html`, which you can open in a browser. A 4× visual comparison and a path edit complement the structural check.

```sh
node studio/cli.mjs diagnostics studio/examples/crystal.svgrig.json --pure-vector
node studio/cli.mjs pack studio/examples/crystal.svgrig.json studio.html editor
```

## Documentation and releases

The detailed guides are in Chinese. Offline packages reflect their release versions. The current vector artwork checks are on `main`.

- [Studio manual](studio/README.md) · [Windows toolkit guide](工具集使用说明.md) · [Vector shading](svg-live2d/references/05_按原画还原材质.md) · [Feature and test matrix](studio/功能矩阵.md)
- [Offline sample projects](examples/studio-2d5/README.md) · [Release archive](https://github.com/YYY-ZSJ/svg-live2d/releases) · [Seven-character test results](studio/examples/export-evidence/creator-release7-contours.json)
- [Development notes](studio/研发进度.md) · [Project scope](docs/MASTER_TASK.md) · [Third-party notices](toolkit/THIRD_PARTY.md)

<details>
<summary>Earlier studies and known limits</summary>

At extreme poses, some of Julio’s hair shading and Sobek’s sleeve painting still drift. The four-character build also documents editing contours under a mesh and binding a ponytail’s ink and fill to the same surface. [Early mouse-ear demo](examples/mouse-head-studio/README.md) · [Four-character build](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/studio-creator-1ff7257) · [Runtime versions](toolkit/windows-x64.json)

</details>

## Contributors

- **[YYY-ZSJ](https://github.com/YYY-ZSJ)** — Project maintainer. Sets the direction of the tools, defines motion and visual targets, and reviews artwork and animation revisions.
- **[OpenAI Codex](https://openai.com/codex/)** — AI development collaborator. Contributed to Studio and the skill, vector redraws and rigs, animation renders, regression checks and documentation.
