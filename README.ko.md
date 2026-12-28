# <img src="examples/previews/v0.2.0/mark.svg" width="35" alt=""> SVG Live2D Studio

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **한국어**

레이어가 있는 SVG나 PSD에 뼈대를 심고, 표정과 동작을 만든 뒤 여러 컷을 한 장면으로 이어 보세요. 캔버스에서 직접 편집하거나 AI가 제안한 변경 사항을 미리 보고 적용할 수 있습니다. 현재 작업 화면은 중국어로 제공됩니다.

**[브라우저에서 열기 ↗](https://yyy-zsj.github.io/svg-live2d/)**　·　[작품 보기](https://yyy-zsj.github.io/svg-live2d/#showcase)　·　[Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip)　·　[오프라인 웹 버전](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip)　·　[v0.2.0](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0)

[![SVG Live2D Studio 홈 화면의 작품, 예제 프로젝트와 포즈 도구](examples/previews/v0.2.0/workbench.png)](https://yyy-zsj.github.io/svg-live2d/)

## 작품을 보고 직접 수정하기

[갤러리](https://yyy-zsj.github.io/svg-live2d/#showcase)에는 영상 19편이 있습니다. 아래 무음 미리보기를 누르면 해당 분류가 열립니다. 동작을 바꾸려면 [Studio 예제 17편](https://yyy-zsj.github.io/svg-live2d/#showcase/examples) 중 하나를 고른 후 **进入编辑**를 누르세요.

| [호박 · 눈을 감고 끄덕이기　/　퍼펫 애니메이션](https://yyy-zsj.github.io/svg-live2d/#showcase/puppet) | [별부엉이 · 등장　/　소환 연출](https://yyy-zsj.github.io/svg-live2d/#showcase/summon) |
|:---:|:---:|
| <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/puppet"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/amber-nod-still.webp"><img src="examples/previews/v0.2.0/amber-nod.webp" width="416" alt="호박 · 눈을 감고 끄덕이기　/　퍼펫 애니메이션"></picture></a> | <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/summon"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/star-owl-still.webp"><img src="examples/previews/v0.2.0/star-owl.webp" width="416" alt="별부엉이 · 등장　/　소환 연출"></picture></a> |

<a name="tutorial"></a>

## 고양이에게 눈 깜박임 넣기

1. [홈 화면](https://yyy-zsj.github.io/svg-live2d/)에서 **试调头像**를 선택해 순찰 고양이의 얼굴을 엽니다.
2. `Ctrl + K` 로 작업대로 돌아가 **AI 局部试算**을 열고 **眨眼示例**와 **试算**을 차례로 누릅니다.
3. 2초 지점에서 눈꺼풀을 확인합니다. **丢弃**로 취소하거나 **应用此稿**로 적용한 뒤 실행 취소와 다시 실행을 시험하세요. **保存工程**을 누르면 다시 열 수 있는 `.svgrig.json` 프로젝트가 저장됩니다.

[![2초 지점에서 미리 확인한 고양이의 눈 깜박임](examples/previews/v0.2.0/pose-preview.png)](https://yyy-zsj.github.io/svg-live2d/#portrait)

<a name="modeling"></a>

## 작업 단계

| 단계 | Studio에서 할 수 있는 일 |
| --- | --- |
| 원화 | SVG와 8비트 RGB 레이어 PSD를 불러와 경로와 겹침 순서를 편집합니다. 픽셀 레이어는 텍스처로 유지됩니다. |
| 표정 | 시선, 눈 깜박임, 입 모양, 고개 방향을 조절하고 여러 파라미터의 키폼과 머리카락의 물리 움직임을 조합합니다. |
| 전신 | 회전축, 뼈대 계층, 제약 조건, 메시, 가중치를 조절해 팔꿈치와 소매가 자연스럽게 이어지는지 확인합니다. |
| 장면 | [예제 프로젝트 24개](https://yyy-zsj.github.io/svg-live2d/#library)에서 캐릭터와 여러 컷으로 구성된 `.scene.json`을 엽니다. SVG와 인터랙티브 HTML로 내보낼 수 있고 데스크톱 버전은 MP4와 GIF도 지원합니다. |
| AI 협업 | [제작 도구 41개](https://yyy-zsj.github.io/svg-live2d/#tools)와 [스킬 8개](https://yyy-zsj.github.io/svg-live2d/#skills)를 검색하고, 일괄 변경을 미리 본 후 주요 포즈를 비교해 필요한 부분만 고칩니다. |

<a name="downloads"></a>

## 다운로드

| 버전 | 시작 방법 |
| --- | --- |
| [온라인](https://yyy-zsj.github.io/svg-live2d/) | 최신 데스크톱 브라우저에서 엽니다. `/` 로 검색하고 `Ctrl + K` 로 작업대와 캔버스를 전환합니다. |
| [오프라인 웹](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip) | ZIP 전체를 풀고 최상위의 `index.html` 을 엽니다. 예제와 소재 폴더를 함께 보관하세요. |
| [Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip) | 압축을 풀고 `setup-windows.cmd` 를 한 번 실행합니다. 브라우저와 영상 구성 요소 약 425 MiB를 각 배포처에서 내려받아 검증합니다. 이후 `打开 SVG Live2D Studio.cmd` 로 실행합니다. [오프라인 캐시](workbench/windows/setup-windows.md) |
| [단일 파일 편집기](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-editor.html) | HTML만으로 SVG와 캐릭터를 편집합니다. PSD, 갤러리, 데스크톱 도구는 전체 버전에 포함됩니다. |
| [제작 스킬 모음](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-skills.zip) | Studio 안내, 캐릭터, 손, 팔다리, 몸통, 의상, 피부 채색, 소환 연출이 있습니다. Studio 명령을 실행하려면 본체가 필요합니다. |

[릴리스 안내 및 SHA-256 목록](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0) · [Windows 안내](工具集使用说明.md) · [사용 설명서](https://yyy-zsj.github.io/svg-live2d/#guide)

### AI와 작업하기

원화와 함께 “2초에 눈을 깜박여 줘. 입과 머리카락은 고정하고 앞뒤 세 프레임을 보여 줘”처럼 확인할 수 있는 목표를 알려 주세요. Studio는 조회, 미리보기, 실행 취소를 제공합니다. 채팅 모델은 포함되지 않습니다. 외부 AI에 전달할 자료는 직접 선택하세요.

Windows 버전의 압축을 푼 폴더에서 PowerShell을 열고 도구를 검색하거나 나뭇잎 예제의 교정본을 만들 수 있습니다.

```powershell
.\svg-live2d.cmd tools --json
.\svg-live2d.cmd ai help --find blink
.\svg-live2d.cmd make "Studio\source\studio\examples\ai-leaf.svg" --out "..\leaf-proof"
```

[AI 명령](studio/AI制作.md) · [부분 수정 예제](studio/examples/ai-visible.md) · [모델링 연습](modeling/README.md)

<a name="spine"></a>

### 외부 형식과 연동하기

자체 편집기와 캐릭터 리깅, 장면 재생 기능은 Cubism이나 Spine SDK 없이 작동합니다. Spine 4.2로 내보낼 때 프레임 기반 재생 또는 편집 가능한 뼈대를 선택할 수 있습니다. 외부 JSON을 가져오기 전에 매핑과 손실 내역을 확인하세요. `.moc3` 와 `.cmo3` 원본의 완전한 가져오기는 아직 지원하지 않습니다. [내보내기](studio/export.md#spine) · [지원 범위](studio/interop.md)

## 개발 참여

- [작업대 소스와 테스트](workbench/) · [배포된 사이트 파일](https://github.com/YYY-ZSJ/svg-live2d/tree/gh-pages) · [편집기](studio/) · [기능표](studio/功能矩阵.md) · [검증 및 제한 사항](studio/研发进度.md)
- [이전 목도리 및 Spine 튜토리얼](https://github.com/YYY-ZSJ/svg-live2d/blob/2ac0bccc35a02acf103d72ca7387fd42661425fc/README.ko.md#tutorial) · [문제 신고](https://github.com/YYY-ZSJ/svg-live2d/issues/new/choose) 시 버전과 공유 가능한 최소 재현 절차를 첨부해 주세요.
- 자체 프로그램 코드는 [MIT 라이선스](LICENSE)를 따릅니다. 원화, 문서, 예제, 외부 구성 요소에는 [별도 조건](docs/RIGHTS.md)이 적용됩니다.

---

**[YYY-ZSJ](https://github.com/YYY-ZSJ)** 가 프로젝트 관리, 제작 방향, 작품 검수를 맡고 **[OpenAI Codex](https://openai.com/codex/)** 가 구현, 애니메이션 제작, 테스트, 문서화에 참여합니다.
