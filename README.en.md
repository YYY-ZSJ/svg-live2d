# <img src="examples/previews/v0.2.0/mark.svg" width="35" alt=""> SVG Live2D Studio

[简体中文](README.md) · **English** · [日本語](README.ja.md) · [한국어](README.ko.md)

Rig a layered SVG or PSD, animate a face and body, then cut several shots into a scene. Edit on the canvas or preview a small set of changes from an AI assistant before committing them. The workbench currently uses a Chinese interface.

**[Open Studio ↗](https://yyy-zsj.github.io/svg-live2d/)**　·　[Watch the gallery](https://yyy-zsj.github.io/svg-live2d/#showcase)　·　[Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip)　·　[Offline web app](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip)　·　[v0.2.0](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0)

[![SVG Live2D Studio home with Amber, Star Owl, projects and pose tools](examples/previews/v0.2.0/workbench.png)](https://yyy-zsj.github.io/svg-live2d/)

## Watch a shot, then change it

The [gallery](https://yyy-zsj.github.io/svg-live2d/#showcase) has 19 playable clips. These silent previews link to the two showcase categories. To change the animation, open one of the [17 Studio examples](https://yyy-zsj.github.io/svg-live2d/#showcase/examples) and choose **进入编辑** (Edit).

| [Amber · A sleepy nod　/　Puppet animation](https://yyy-zsj.github.io/svg-live2d/#showcase/puppet) | [Star Owl · Entrance　/　Summoning sequence](https://yyy-zsj.github.io/svg-live2d/#showcase/summon) |
|:---:|:---:|
| <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/puppet"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/amber-nod-still.webp"><img src="examples/previews/v0.2.0/amber-nod.webp" width="416" alt="Amber · A sleepy nod　/　Puppet animation"></picture></a> | <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/summon"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/star-owl-still.webp"><img src="examples/previews/v0.2.0/star-owl.webp" width="416" alt="Star Owl · Entrance　/　Summoning sequence"></picture></a> |

<a name="tutorial"></a>

## Try a blink

1. On the [home screen](https://yyy-zsj.github.io/svg-live2d/), choose **试调头像** to load the Night Watch Cat portrait.
2. Press `Ctrl + K`, open **AI 局部试算**, then select **眨眼示例** (Blink) and **试算** (Preview).
3. Check the eyelids at two seconds. Discard the preview or apply it and try undo and redo. Choose **保存工程** to save a `.svgrig.json` project you can reopen.

[![Blink preview at two seconds on the Night Watch Cat canvas](examples/previews/v0.2.0/pose-preview.png)](https://yyy-zsj.github.io/svg-live2d/#portrait)

<a name="modeling"></a>

## What you can make

| Stage | Work in Studio |
| --- | --- |
| Artwork | Import SVG or layered 8-bit RGB PSD. Edit paths and layer order. Raster layers remain textures. |
| Faces | Pose the eyes, mouth, head and hair. Combine parameter keyforms with secondary motion. |
| Body | Set pivots, bone hierarchies, constraints, meshes and weights. Check joints and clothing across the timeline. |
| Scenes | Try [24 sample projects](https://yyy-zsj.github.io/svg-live2d/#library), including multi-shot `.scene.json` files. Export SVG and interactive HTML. The desktop kit adds MP4 and GIF output. |
| AI-assisted editing | Search [41 tool entries](https://yyy-zsj.github.io/svg-live2d/#tools), choose from [8 production skills](https://yyy-zsj.github.io/svg-live2d/#skills), preview a batch, inspect key poses and revise the affected parts. |

<a name="downloads"></a>

## Downloads

| Edition | Start here |
| --- | --- |
| [Online](https://yyy-zsj.github.io/svg-live2d/) | Open in a recent desktop browser. Press `/` to search and `Ctrl + K` to switch between canvas and workbench. |
| [Offline web app](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip) | Extract the full ZIP. Open the top-level `index.html` and keep the asset folders next to it. |
| [Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip) | Extract the ZIP and run `setup-windows.cmd` once. It verifies about 425 MiB of browser and video components from upstream sources. Launch `打开 SVG Live2D Studio.cmd`. [Offline cache](workbench/windows/setup-windows.md) |
| [Single-file editor](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-editor.html) | Open the HTML to edit SVG and character projects. PSD decoding, the gallery and desktop tools require a full edition. |
| [Production skills](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-skills.zip) | Studio entry, character, hands, limbs, torso, garments, skin shading and summoning. Studio commands still use the kit. |

[Release notes and SHA-256 checksums](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0) · [Windows guide](工具集使用说明.md) · [Manual](https://yyy-zsj.github.io/svg-live2d/#guide)

### Work with your own AI assistant

Give your assistant the artwork and a checkable goal, such as “Blink at two seconds, keep the mouth and hair still, and show me three frames around the blink.” Studio provides queries, previews and reversible edits. You choose the assistant and the files to share. No chat model is bundled.

In PowerShell, from the extracted Windows kit, try a tool query and build a leaf animation in a fresh folder.

```powershell
.\svg-live2d.cmd tools --json
.\svg-live2d.cmd ai help --find blink
.\svg-live2d.cmd make "Studio\source\studio\examples\ai-leaf.svg" --out "..\leaf-proof"
```

[AI commands](studio/AI制作.md) · [Local repair example](studio/examples/ai-visible.md) · [Modeling exercises](modeling/README.md)

<a name="spine"></a>

### Interchange

The native editor, rig and scene runtime work without Cubism or Spine SDKs. For Spine 4.2, choose frame-based playback or an editable skeleton. Check the mapping and loss report before importing external JSON. Full `.moc3` and `.cmo3` import is unavailable. [Export](studio/export.md#spine) · [Supported mappings](studio/interop.md)

## Development

- [Workbench source and tests](workbench/) · [Published site files](https://github.com/YYY-ZSJ/svg-live2d/tree/gh-pages) · [Editor](studio/) · [Features](studio/功能矩阵.md) · [Test results and limits](studio/研发进度.md)
- [Previous scarf and Spine tutorial](https://github.com/YYY-ZSJ/svg-live2d/blob/2ac0bccc35a02acf103d72ca7387fd42661425fc/README.en.md#tutorial) · [Report an issue](https://github.com/YYY-ZSJ/svg-live2d/issues/new/choose). Include the version and a minimal example you can share.
- Original program code is [MIT licensed](LICENSE). See [rights and attribution](docs/RIGHTS.md) for artwork, examples, documentation and third-party components.

---

**[YYY-ZSJ](https://github.com/YYY-ZSJ)** maintains the project, directs production and reviews the animation. **[OpenAI Codex](https://openai.com/codex/)** contributes implementation, animation work, testing and documentation.
