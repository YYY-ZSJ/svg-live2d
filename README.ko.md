# SVG Live2D Studio

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **한국어**

브라우저에서 SVG 캐릭터에 표정과 움직임을 더하세요. 시선과 입 모양을 조절하고 팔다리에 본을 연결한 뒤 웹 페이지, 동영상 또는 Spine 애니메이션으로 내보낼 수 있습니다.

**[Studio Alpha 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip)**　·　[단일 파일 편집기](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html)　·　[안정판 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)　·　[릴리스 설명 및 알려진 문제](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)

[<img src="examples/previews/studio-v0.1.0-alpha.2.png" width="880" alt="Studio Alpha의 레이어 목록, 캐릭터 미리 보기, 타임라인, 머리 방향과 눈 깜박임 및 시선 조절 패널">](examples/previews/studio-v0.1.0-alpha.2.png)

**v0.1.0-alpha.2**　`启动 Studio.html`을 열고 SVG를 끌어 놓거나 ‘巡夜猫’를 선택해 머리 방향, 시선, 눈 깜박임을 조절하세요. 전체 ZIP을 풀고 `Studio/index.html`을 열면 예제 7개와 모델링 도구 6종을 이용할 수 있습니다.

[작업 화면 보기](examples/previews/studio-v0.1.0-alpha.2-workbench.png) · [AI 제작 및 수정](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/AI制作.md) · [제작 Skill](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/svg-live2d/SKILL.md) · [웹 런타임](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/Web运行库.md) · [모델링 도구](#modeling) · [편집 실습](#tutorial) · [Spine 4.2](#spine) · [전체 다운로드](#downloads)

## 〈젠레스 존 제로〉 수나 · 6초 루프

[<img src="examples/previews/sunna-v14.gif" width="247" alt="수나가 몸을 살짝 앞으로 기울이며 포갠 두 손을 들어 올리고, 등에 달린 날개가 흔들린다">](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) [<img src="examples/previews/sunna-v14-detail.gif" width="300" alt="같은 장면을 확대한 모습. 손끝의 움직임과 눈 깜박임, 머리카락을 따라 움직이는 머리핀이 보인다">](examples/previews/sunna-v14-detail.gif?raw=true)

전체 화면에서는 무게중심과 날개의 움직임을, 확대 화면에서는 포개진 손가락과 머리카락을 따라 움직이는 머리핀을 살펴보세요. 수나는 완성된 영상 예시입니다. 직접 편집하려면 아래 목도리 예제로 시작하세요.

**[고화질 MP4 보기](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.mp4)** (1038 × 1516, 24 fps) · [원본 크기 GIF 열기](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) (640 × 934)

<a name="modeling"></a>

## 모델링 도구 6종

Alpha 버전에서는 `Studio/index.html`, 안정판에서는 `index.html`을 열고 ‘建模试摆’에서 도구를 선택하세요. ‘衣装’에서 ‘抬臂’ 슬라이더로 팔을 올리며 소맷단의 둘레와 화면에 보이는 폭을 비교하고 팔꿈치에 생기는 주름을 살펴보세요.

[<img src="examples/previews/modeling-tools.png" width="850" alt="얼굴과 머리카락, 양손, 팔다리와 신발, 몸통, 의상, 피부색을 다루는 오프라인 모델링 도구">](modeling/README.md)

**[스킬 6종 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)** · [다른 캐릭터로 재현하기(중국어)](modeling/README.md) · [도구 화면 보기](modeling/preview/garments.png)

<a name="downloads"></a>

## 다운로드 및 설치

> [Alpha 릴리스 정보](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)　최신 Chrome 또는 Edge에서 여세요. 작업 파일은 기기 안에서 처리됩니다.

| 용도 | 다운로드 | 시작 방법 |
| --- | --- | --- |
| 오프라인 Studio · Alpha | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip) | `Studio/index.html`에서 프로젝트를 만들거나 SVG를 여세요. 단일 파일 편집기에도 편집 가능한 예제가 포함되어 있습니다. |
| 단일 파일 편집기 | [HTML](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html) | 내려받은 HTML 파일을 브라우저에서 바로 여세요. |
| Alpha 소스 | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/svg-live2d-0.1.0-alpha.2-source.zip) · [소스 보기](https://github.com/YYY-ZSJ/svg-live2d/tree/v0.1.0-alpha.2) | 이번 버전의 소스, 테스트 및 예제입니다. [체크섬](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SHA256SUMS.txt) |
| Studio 정식 버전 | [ZIP 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip) · 2026-12-18.1 | 압축을 모두 풀고 데스크톱 Chrome이나 Edge에서 `index.html`을 여세요. 모델링 도구 6종과 편집 가능한 프로젝트 7개가 들어 있습니다. 화면 언어는 중국어입니다. |
| 모델링 스킬 6종 | [묶음 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip) · 2026-12-18.1 | `svg-live2d*` 폴더 6개를 `.agents/skills/`에 복사하세요. 예제를 다시 생성할 때는 압축을 푼 곳에서 `modeling/`과 스킬 폴더를 같은 경로에 두세요. |
| 독립 AI 스킬 | [스킬 ZIP 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d.zip) · 2026-12-18.1 | 압축을 푼 `svg-live2d/`를 `.agents/skills/`에 복사하고 Codex에서 `$svg-live2d`를 호출하세요. |
| Spine 4.2 예제 | [예제 ZIP 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-spine-examples.zip) · 2026-12-18.1 | 압축을 푼 뒤 프레임 방식은 `frames/skeleton.json`을, 편집 가능한 리그는 `rig/skeleton.json`을 가져오세요. 배율은 1로 설정하세요. |
| MDPro3 소환 연출 스킬 | [ZIP 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/mdpro3-summon.zip) · v1.0.0 | `.agents/skills/`에 압축을 풀고 `$mdpro3-summon`으로 투명 캐릭터, 속성 효과, 카드 이름과 사운드를 MP4로 합성합니다. [설치와 예제(중국어)](mdpro3-summon/) |
| Windows x64 포터블 도구 | [ZIP 다운로드](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/svg-live2d-toolkit-windows-x64.zip) · 2026-12-05.1 | 압축을 풀고 `svg-live2d.cmd doctor`를 실행하세요. Python, Node.js, Chromium, FFmpeg가 포함됩니다. |
| 예제 및 소재 | [목도리 제작 예제](examples/chibi-neko/README.md) | Alpha 버전에서는 `Studio/projects/neko/assets/stilg4r.svgrig.json`을 여세요. |
| Studio 개발 검증판 | [검증된 빌드](https://github.com/YYY-ZSJ/svg-live2d/actions/workflows/studio-release.yml?query=branch%3Amain+is%3Asuccess) | GitHub에 로그인해 main에서 최근 성공한 실행의 `studio-creator-…`를 받으세요. 압축을 풀고 Chrome이나 Edge에서 `index.html`을 여세요. |

[릴리스 설명 및 체크섬](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/2026-12-18.1) · 개발 검증판은 14일간 보관됩니다. 오프라인 페이지는 AI 서비스에 연결하지 않습니다.

[안정판 체크섬](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/SHA256SUMS.txt) · [로컬 빌드](studio/release.md) · [프로젝트 버전 및 내보내기](workflow/README.md) · [스킬 소스](svg-live2d/) · [코드 MIT 라이선스](LICENSE) · [소재 및 타사 이용 조건](docs/RIGHTS.md) · [이전 캐릭터 7종 체험판](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip)

<a name="tutorial"></a>

## Chibi Neko의 목도리 움직이기

| 원본 SVG | 2초 반복 재생 | 색을 바꾸고 다시 연 모습 |
| :---: | :---: | :---: |
| [<img src="studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg" width="205" alt="Chibi Neko · 원본 SVG">](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) | [<img src="examples/chibi-neko/scarf.gif" width="205" alt="Chibi Neko · 2초 반복 재생">](studio/examples/creation-evidence/stilg4r.mp4) | [<img src="examples/chibi-neko/reopened.png" width="205" alt="Chibi Neko · 색을 바꾸고 다시 연 모습">](examples/chibi-neko/README.md) |

목에 감긴 부분은 그대로 두고 늘어진 끝부분과 함께 줄무늬, 그림자, 윤곽선을 움직입니다. 줄무늬를 녹색으로 바꾸고 저장한 뒤 다시 열어 양쪽 끝 자세를 확인하세요.

**[7단계 제작 과정(중국어)](examples/chibi-neko/README.md)** · [원화](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) · [편집용 프로젝트](studio/examples/creation-evidence/stilg4r.svgrig.json) · [전체 MP4](studio/examples/creation-evidence/stilg4r.mp4) · [재현 스크립트](studio/examples/creation-evidence/stilg4r-script.json)

<a name="spine"></a>

## 목도리 애니메이션을 Spine 4.2로 가져오기

위의 편집용 프로젝트를 열고 상단의 ‘导出动画’를 클릭하세요. 각 프레임을 PNG로 보존하려면 ‘逐帧保真’을, Spine에서 목도리 움직임을 조정하려면 ‘可编辑骨架’를 선택하세요. ‘导出文件’를 누른 뒤 ZIP 압축을 풀고 Spine에서 `skeleton.json`을 가져오세요.

<details>
<summary>새 내보내기 화면 보기</summary>

[<img src="examples/chibi-neko/studio-spine.png" width="820" alt="Chibi Neko 프로젝트의 프레임별 내보내기와 편집 가능한 스켈레톤 내보내기 옵션">](examples/chibi-neko/studio-spine.png)

</details>

오른쪽 ‘导出画面与动画’에서도 두 형식을 선택할 수 있습니다. 기존 MP4, WebM, GIF 또는 Studio PNG 시퀀스는 명령줄이나 Studio 패키지에 포함된 Windows용 `成片转Spine.cmd`를 통해 프레임 단위 애니메이션으로 변환할 수 있습니다. [명령어, 가져오기 절차 및 재현 범위(중국어)](studio/export.md#spine)

### 파츠 분리와 리깅을 에이전트에 맡기기

> $svg-live2d로 이 일러스트를 6초 루프 애니메이션으로 만들어 줘. 머리카락은 가닥마다 시차를 두고 흔들리게 하고 머리핀도 같이 움직이게 해 줘. 먼저 파츠 분리도를 보여 줘.

레이어가 있는 SVG 또는 저장된 `.svgrig.json`을 전달하고 움직일 부분과 고정할 부분을 알려 주세요. 이미지를 읽고 로컬 파일과 도구를 사용할 수 있는 에이전트가 재질과 관절을 파악하고 리깅한 뒤, 갈라지는 머리카락과 손 뒤를 지나는 머리카락, 반투명 천의 움직임을 확인합니다. 마스크나 모델 가중치를 미리 준비할 필요가 없습니다.

현재 버전의 [빌드 방법](studio/release.md), [요청 예시 네 가지](svg-live2d/references/07_AI拆分与补画提示词.md), [리깅 및 검증 예시](svg-live2d/references/08_智能体绑定与复查.md)를 참고하세요.

## Studio에서 편집할 수 있는 것

[<img src="examples/mouse-head-studio/editor.png" width="720" alt="쥐 귀 캐릭터를 연 초기 Studio 편집기. 왼쪽은 레이어, 가운데는 캔버스와 타임라인, 오른쪽은 머리와 눈 조절 패널이다.">](examples/mouse-head-studio/README.md)

[쥐 귀 캐릭터 예제와 조작 방법 보기](examples/mouse-head-studio/README.md)

- **벡터 원화** — 베지어 핸들을 드래그해 실루엣을 다듬고 그라데이션, 외곽선, 클리핑 경로와 레이어 순서를 편집합니다. 머리카락과 하이라이트, 흰 테두리를 한 그룹으로 묶어도 각 경로를 따로 선택할 수 있습니다.
- **리깅과 동작** — 어깨, 팔꿈치, 목에 회전축을 놓고 머리끝과 귀걸이는 조금 늦게 흔들리도록 설정합니다. 타임라인에서 눈 깜박임, 시선, 호흡, 손짓을 조합하고 동작 양 끝에서 파츠의 겹침을 확인합니다.
- **프로젝트와 내보내기** — `.svgrig.json`에 SVG 원화, 리그, 동작을 함께 저장합니다. 다시 열어 수정하거나 작업을 취소하고 재실행할 수 있습니다. 독립 실행형 HTML 편집기와 플레이어로 묶거나 투명 PNG, PNG 시퀀스, GIF, MP4로 내보낼 수 있습니다.

## 다른 애니메이션과 제작 사례

| 붉은 눈의 드래곤 | 나즈린 | 분홍 머리 소녀 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="180" alt="붉은 눈의 드래곤">](examples/steel-dragon.gif?raw=true) | [<img src="examples/previews/mouse-eared-girl.gif" width="180" alt="나즈린">](examples/mouse-eared-girl.gif?raw=true) | [<img src="examples/previews/pink-ribbon-girl.gif" width="180" alt="분홍 머리 소녀">](examples/pink-ribbon-girl.gif?raw=true) |

### 마키세 크리스와 TV 벽

[<img src="examples/previews/kurisu-tv-wall.gif" width="196" alt="마키세 크리스와 TV 벽">](examples/kurisu-tv-wall.gif?raw=true) [<img src="examples/previews/kurisu-blink.gif" width="210" alt="눈 깜박임 확대">](examples/kurisu-blink.gif?raw=true)

6초 동안 천천히 두 번 눈을 깜박이고, 뒤편 TV 화면은 서로 다른 타이밍에 바뀝니다. [MP4](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-v7.mp4) · [편집용 프로젝트](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-project-v7.zip)

크리스 원화의 저작권 표기는 ©2009–2012 5pb. / Nitroplus입니다.

### 간드라

[<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="180" alt="간드라">](examples/gandora.gif?raw=true) [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="340" alt="파츠 분리와 가려진 부분 그리기">](svg-live2d/references/甘多拉图例.md)

8초 애니메이션과 여섯 장의 파츠 분리도를 비교하면 앞발 뒤에 가려진 갑옷을 어떻게 그려 넣었는지 알 수 있습니다. [전체 루프](examples/gandora.gif?raw=true) · [파츠 분리와 가려진 부분 그리기](svg-live2d/references/甘多拉图例.md)

## 원화 한 장이 움직이기까지

원화의 100% 재현을 목표로 모든 그림을 개별 편집 가능한 벡터 경로로 만듭니다. 용량보다 명암, 그라데이션, 질감의 보존을 우선합니다. 독립적으로 움직이는 그룹을 원화에 맞춰 정렬한 뒤, 보이는 영역에서만 색을 촘촘히 추출할 수 있습니다. 원화와의 오차에 따라 SVG 그라데이션의 색상 정지점을 조절하고 밝은 부분과 그림자는 별도의 곡선으로 그립니다. 마스터에는 비트맵, 픽셀 단위 모자이크, 자동 색상 분리로 만든 초안을 사용하지 않습니다.

원본 크기의 차이 이미지를 확인한 뒤 SVG에서 세부 영역을 4배로 렌더링하고 노드와 색을 직접 바꿔 봅니다. 차이가 나는 부분을 수정한 뒤 같은 영역을 다시 확인하고 남은 차이를 기록합니다. [수정 요정 색상 보정 및 검토 예시(중국어)](工具集使用说明.md#材质与其他工具)

[파츠 소속 확인 → 가림 관계 확인 → 연결과 바인딩 확인 → 보완 범위 결정 → 보완 작업 → 동작 검증](svg-live2d/references/06_动作范围与补画.md)

참고도 여섯 장과 앞 파츠를 치운 원본을 확인합니다. 정지 그림에서는 가려진 곳을 비워 둘 수 있습니다. 애니메이션에서는 팔다리, 머리카락, 천, 소품을 따로 또 함께 정한 범위 끝까지 움직입니다. 뒤쪽 표면별로 드러날 빈 곳만 모아 이어 그리고 내보낸 결과를 원래 속도로 세 번 반복 재생합니다.

[간드라의 날개 갑옷을 예로 들어 기본 형태, 명암, 하이라이트를 원본과 비교하기](svg-live2d/references/翼甲校色对照.png) · [마스크와 머리카락 입력 형식](svg-live2d/references/01_拆分与参考图.md)

## Windows에서 첫 영상 내보내기

포터블 도구 모음의 압축을 푼 폴더에서 PowerShell을 엽니다. 다음 명령으로 수정 정령 예제를 새 프로젝트로 만들고 MP4로 내보낼 수 있습니다. 직접 그린 캐릭터를 쓸 때는 같은 폴더 구조에서 `character.svg`와 `rig.config.js`를 교체하세요.

```powershell
.\svg-live2d.cmd doctor
.\svg-live2d.cmd init my-sprite
.\svg-live2d.cmd video my-sprite --out my-sprite/loop.mp4
.\svg-live2d.cmd gif my-sprite/loop.mp4 my-sprite/loop.gif
```

## 소스에서 예제 열기

Node.js 22 이상을 설치하고 저장소의 루트에서 실행합니다. 첫 명령은 수정 정령 예제 원화의 리소스 참조를 검사합니다. 두 번째 명령으로 만든 `studio.html`을 브라우저에서 열 수 있습니다. 그림의 완성도는 4배 확대 비교와 경로 편집으로도 확인합니다.

```sh
node studio/cli.mjs diagnostics studio/examples/crystal.svgrig.json --pure-vector
node studio/cli.mjs pack studio/examples/crystal.svgrig.json studio.html editor
```

## 문서와 릴리스

상세 기술 문서는 중국어로 제공됩니다. 오프라인 패키지는 각 릴리스 시점의 기능을 담고 있으며, 현재 벡터 원화 검사 기능은 `main`에서 확인할 수 있습니다.

- [Studio 사용 설명서](studio/README.md) · [Windows 도구 모음](工具集使用说明.md) · [벡터로 명암 그리기](svg-live2d/references/05_按原画还原材质.md) · [기능별 검증 범위](studio/功能矩阵.md)
- [오프라인 예제](examples/studio-2d5/README.md) · [이전 릴리스](https://github.com/YYY-ZSJ/svg-live2d/releases) · [캐릭터 7종 검증 결과](studio/examples/export-evidence/creator-release7-contours.json)
- [개발 기록](studio/研发进度.md) · [개발 범위](docs/MASTER_TASK.md) · [서드파티 라이선스](toolkit/THIRD_PARTY.md)

<details>
<summary>이전 예제와 알려진 한계</summary>

캐릭터 7종 체험판에서 동작이 가동 범위 끝에 이르면 Julio의 머리카락 음영과 Sobek의 소매 무늬가 조금 어긋나는 구간이 있습니다. 캐릭터 4종 검증판에서는 메시 아래의 윤곽을 편집하거나 포니테일의 선화와 채색을 같은 곡면에 연결한 사례도 볼 수 있습니다. [쥐 귀 캐릭터 초기판](examples/mouse-head-studio/README.md) · [캐릭터 4종 검증판](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/studio-creator-1ff7257) · [런타임 버전](toolkit/windows-x64.json)

</details>

## 기여자

- **[YYY-ZSJ](https://github.com/YYY-ZSJ)** — 프로젝트 관리자. 도구의 개발 방향과 캐릭터 동작, 원화 재현 기준을 정하고 원화와 애니메이션 수정본을 검토합니다.
- **[OpenAI Codex](https://openai.com/codex/)** — AI 개발 협력자. Studio와 스킬 구현, 벡터 원화 제작, 리깅, 렌더링, 회귀 테스트와 문서 작성에 참여했습니다.
