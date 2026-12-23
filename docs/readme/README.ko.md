[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [中文](README.zh.md) · [日本語](README.ja.md) · **한국어**

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

애플리케이션의 화면을 **그 애플리케이션의 저장소 안에서**, 순수한 HTML, CSS, TypeScript(또는 JavaScript) 페이지로, **어떤 코딩 에이전트로든** 디자인하세요. 그리고 성능이 평범한 모델도 구현할 수 있도록 최적화된 형태로 개발에 넘겨, 구현 오류와 디자인과의 차이를 최소화하세요.

## 화면만이 아니라 프로젝트 전체를 설계하기

프로젝트나 기능을 준비하는 일은 설계 작업이며, 세 가지 수준이 있습니다. Dezaign Toolkit은 이 세 가지를 한곳에서 다룹니다:

- **기능 설계**: 각 기능이 하는 일, 규칙, 열린 질문, 작업 계획을 Markdown 문서로(**Documents**).
- **아키텍처 설계**: 시스템을 다이어그램으로 그리고, 이를 설명하는 아키텍처 문서와 함께(**Architecture**).
- **UI 설계**: 먼저 와이어프레임, 그다음 상태·토큰·텍스트를 갖춘 실제로 동작하는 화면(**Wireframes**, **board**).

이 문서들은 설계의 문서이므로 설계와 함께 둡니다. 기능 문서에는 그 와이어프레임과 페이지가 실시간으로 보이고, 아키텍처 문서에는 그 다이어그램이 보입니다. 에이전트가 기능 명세, 계획, 아키텍처 문서를 작성하면 툴킷에 넣어 두므로, 설계의 다른 부분처럼 읽고, 댓글을 달고, 수정할 수 있습니다. 프로젝트가 이미 문서를 다른 곳(`docs/` 폴더, 위키, Notion…)에 두고 있다면, 에이전트는 자기 방식을 강요하지 않고 여러분의 작업 방식을 따릅니다.

## 이 툴킷이 존재하는 이유

에이전트 제공사들은 이제 자체 디자인 도구를 내놓고 있습니다. Claude에는 디자인 아티팩트가 있고, 다른 어시스턴트에도 저마다의 도구가 있습니다. 편리하긴 하지만, **디자인이 한 제공사 안에 갇히게 됩니다**. 다른 모델(OpenAI의 Codex, Google의 Antigravity, 로컬 모델…)로 작업하고 싶어지는 날, 디자인은 그대로 남겨지거나 처음부터 다시 만들어야 합니다.

Dezaign Toolkit은 디자인을 코드가 있는 곳, 즉 저장소의 `design/` 폴더에 둡니다. 이 폴더는 어떤 에이전트든, 어떤 사람이든 읽을 수 있는 파일로만 이루어져 있습니다.

- **종속 없음**: 순수한 웹 페이지로, 프레임워크도, 빌드도, 계정도 필요 없습니다(TypeScript는 로컬 서버가 컴파일합니다). 파일을 읽고 쓸 수 있는 에이전트라면 무엇이든 이것으로 디자인할 수 있고, 누구나 브라우저에서 열어 볼 수 있습니다.
- **구현을 위해 만들어짐**: 각 페이지에는 짧은 명세(`page.md`), 마크업 안의 섹션 마커, 하드코딩된 값 대신 디자인 토큰, 키로 참조되는 모든 텍스트, 상태·언어·뷰포트별 스크린샷, 정확한 간격을 보여 주는 측정 샷이 함께 제공됩니다. 개발 세션은 파일 몇 개와 이미지 몇 장만 읽고 추측 없이 애플리케이션 자체의 프레임워크로 화면을 다시 만들 수 있습니다. 성능이 낮은 모델이라도 마찬가지입니다.
- **변경 비용이 낮음**: 색상 하나는 토큰 하나, 텍스트 하나는 키 하나, 열 페이지에서 쓰는 부품은 컴포넌트 하나입니다.
- **아무것도 잃어버리지 않음**: 디자인 오너의 모든 결정은 그 이유와 함께 기록되고, 모든 디자인 변경은 티켓으로 백로그에 반영됩니다.

## 언제 쓰면 좋은가

작은 프로젝트라면 에이전트에게 레이아웃을 고치거나 화면의 다른 버전을 시도해 달라고 하는 일은 금방 끝납니다. 큰 프로젝트에서는 그렇지 않습니다. 화면 하나를 바꾸면 개발 흐름 전체(규칙, 리뷰, 테스트)를 거치고, 백엔드와 데이터베이스까지 닿는 경우도 많습니다. 그런 곳에서 화면을 반복해서 다듬으면 시간이 오래 걸리고, 실제 코드에서 수정을 거듭할 때마다 멀리까지 퍼지는 부작용이 생길 수 있습니다.

Dezaign Toolkit은 그 반복을 코드 밖으로 꺼냅니다. 에이전트와 함께 `design/` 안에서 프런트엔드만, 필요한 만큼 몇 번이든 다듬을 수 있습니다. 빠르고, 애플리케이션에는 아무 위험이 없습니다. 화면이 확정되면, 구현 실수를 최대한 줄이도록 만든 디자인을 바탕으로 에이전트가 한 번에 구현하고, 여러분은 자신 있게 개발 단계로 넘어갑니다.

제품 아이디어를 검증하고, 프로토타입을 만들고, 무엇이든 만들기 전에 클릭해 볼 수 있는 프로토타입을 보여 주는 데에도 쓸 수 있습니다.

## 제공되는 것

- **보드**(`npm run serve` 실행 후 http://localhost:4300/): 모든 페이지와 컴포넌트를 하나의 캔버스에서 실시간으로 보여 줍니다.
- **와이어프레임**: 디자인 전에 원하는 화면을 간단한 블록이나 손그림으로 스케치하고(사각형·직선·원처럼 보이는 획은 구조화된 요소가 되고 나머지는 그림으로 남습니다), 각 부분이 무엇인지 메모로 알려 주세요. 에이전트는 JSON이나 이미지로 읽고 실제 디자인을 만듭니다.
- **아키텍처**: 간단한 도형(서비스, 데이터베이스, 클라우드, 서버, 사용자, 큐, 영역…)으로 시스템 다이어그램을 그립니다. 도형마다 SVG 파일 하나이며 에이전트가 추가할 수 있습니다. 에이전트는 다이어그램을 글로 읽습니다(`npx dezaign diagrams <id>`).
- **문서**: 프로젝트의 Markdown 문서(기능, 계획, 아키텍처)를 툴킷에서 읽고 편집하며, 그 안에 다이어그램·와이어프레임·페이지를 실시간으로 보여 줍니다. 어떤 Markdown 뷰어에서도 이미지가 보입니다.
- **폴더와 역할**: 모든 것을 폴더(웹, 모바일, 백엔드…)로 정리하고, 각자 자기 역할이 쓰는 영역만 표시합니다.
- **전달**: 디자인이 별도 저장소에 있을 때 `npx dezaign deliver`가 개발자 저장소로 pull request를 보내며, 상대 쪽 변경은 덮어쓰지 않습니다.
- **라이브 페이지**: 버튼, 메뉴, 대화 상자, 폼, 필터, 내비게이션이 샘플 데이터로 실제로 동작하므로, 그림이 아니라 경험 자체를 직접 써 볼 수 있습니다. 화면의 각 상태(비어 있음, 오류, 로딩 중…)는 스크린샷을 위한 고정 상태이기도 합니다.
- **프레임**: 페이지를 휴대폰, 태블릿, 데스크톱 창 또는 브라우저 안에 띄웁니다. 크기를 조절할 수 있고, 브레이크포인트는 375 px부터 4K까지 지원합니다. 너비와 높이는 직접 입력하거나 입력란의 화살표 또는 키보드로 조절합니다(↑ ↓ 1 px, Shift 10 px, Page Up / Down 100 px).
- **편집 모드**: 디자인 토큰으로 요소의 스타일을 바꾸고 그 스타일시트에 저장합니다. 에이전트에게 부탁할 필요가 없습니다. 텍스트도 디자인의 모든 언어로 바꿀 수 있습니다. 각 텍스트는 키이므로 변경은 그 키를 쓰는 모든 곳에 적용되고, 페이지 밖에서도 공유되는 텍스트는 먼저 확인을 요청합니다.
- **테마**: 토큰을 보고, 편집하고, 복사하며, 테마를 모든 곳에서 미리 보고, 애플리케이션의 테마를 고릅니다.
- **리뷰 코멘트**: 어떤 요소에든 코멘트를 고정할 수 있습니다. 에이전트가 이를 수정하고 *해결됨*(*resolved*)으로 표시하며, *완료*(*done*)로 표시할 수 있는 사람은 당신뿐입니다.
- **측정 모드**, **디자인 명세**, 모든 시나리오의 **스크린샷**, 그리고 **검사**(`npx dezaign check`: 파일, 모든 언어의 텍스트, 토큰만 사용).
- 툴킷 자체는 영어, 프랑스어, 스페인어, 포르투갈어, 독일어, 중국어, 일본어, 한국어를 지원합니다(환경설정 또는 툴바의 보기 메뉴에서 선택). 기본은 다크이며 라이트도 있습니다.
- **툴바**는 모든 페이지에 있습니다: 페이지와 상태, 미리보기·편집·측정·댓글 모드(P, E, M, C 키), 프레임, 이 페이지의 댓글, 보기 메뉴. 둥근 버튼으로 접을 수 있습니다. 둥근 버튼과 툴바(손잡이를 잡고)는 창 안 어디로든 끌어 옮길 수 있습니다.

## 미리 보기

예제 디자인으로 동작하는 툴킷의 스크린샷(`node scripts/readme-images.mts`로 생성). 안의 애플리케이션은 예시입니다.

**보드**: 모든 페이지와 컴포넌트를 실시간으로, 상태와 열린 댓글과 함께. 드래그로 이동, 휠로 확대/축소.

![보드](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.ko.png)

**디자인의 페이지**와 플로팅 툴바: 페이지와 상태, 미리보기·편집·측정·댓글 모드, 프레임, 댓글, 보기 메뉴.

![디자인의 페이지와 플로팅 툴바](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.ko.png)

**편집 모드**: 왼쪽에 레이어, 오른쪽에 변경이 들어갈 클래스와 파일을 보여 주는 인스펙터. 툴바가 저장되지 않은 변경을 세고 저장합니다.

![편집 모드](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.ko.png)

**측정 모드**: 고정한 요소의 박스와 값, 각각의 토큰.

![측정 모드](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.ko.png)

**댓글 모드**: 요소를 클릭하고 쓰기만 하면 됩니다. 오른쪽에 이 페이지의 댓글.

![댓글 모드](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.ko.png)

**프레임**: 휴대폰, 태블릿, 창, 브라우저 안의 페이지를 어떤 중단점에서나.

![프레임](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.ko.png)

**테마**: 각 토큰과 값, 실시간 미리보기, 테마 복사, 앱 테마 선택.

![테마](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.ko.png)

**댓글**: 확인을 기다리는 댓글부터, 페이지별로 묶고 각 댓글의 기록과 함께.

![댓글](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.ko.png)

**와이어프레임**: 블록이나 자유 그리기로 화면을 스케치하고 각 부분이 무엇인지 적습니다. 에이전트가 이를 바탕으로 실제 디자인을 만듭니다.

![와이어프레임](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.ko.png)

**아키텍처**: 간단한 도형으로 시스템을 그리고 아키텍처 문서를 곁들입니다. 에이전트가 글로 읽을 수 있습니다.

![아키텍처](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.ko.png)

**문서**: 기능과 계획을 Markdown으로 쓰고 페이지에서 바로 편집하며, 안에 와이어프레임·다이어그램·실시간 페이지를 보여 줍니다.

![문서](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.ko.png)

## 스킬과 에이전트

저장소에는 에이전트에게 필요한 것이 `.agents/`([Agent Skills](https://agentskills.io) 표준의 폴더)에 들어 있습니다.

| 항목 | 에이전트에게 가르치는 내용 |
|---|---|
| `.agents/skills/design-toolkit` | 툴킷의 작동 방식: 폴더 구성, `design.json`, 컴포넌트·페이지·상태, 라이브 페이지, 텍스트, 런타임, 보드, 프레임, 편집 모드, 테마, 코멘트, 명세, 명령어 |
| `.agents/skills/design-prototyping` | 당신과 함께 디자인하는 방법: 브리프부터 승인까지의 디자인 세션, `DECISIONS.md`에 기록되는 당신의 결정, 디자인 작업마다 하나의 변경 파일, 당신이 무언가를 보기 전에 거치는 리뷰, **백로그로의 인계**(개발 작업을 정의하고 관리하는 도구에서 티켓을 생성하거나 업데이트: GitHub Issues, Jira, Linear, Notion, Trello… 에이전트가 연결된 도구), 그리고 개발 세션이 승인된 화면을 구현하는 방법 |
| `.agents/agents/design-guardian.md` | 디자인 요청이 끝날 때마다 실행되는 읽기 전용 리뷰어: 요청한 그대로인지, 모든 뷰포트와 언어에서 제대로 보이는지, 각 변경이 올바른 수준에서 이루어졌는지, 개발자가 구현할 수 있는지 |

## 설치

요구 사항: git, Node.js 26 이상, 스크린샷용 Chrome 또는 Edge(아무것도 다운로드하지 않습니다). TypeScript는 툴킷에 포함되어 있습니다.

1. 프로젝트 저장소의 루트에서 **설치합니다**:

   ```sh
   npx dezaign-toolkit init
   ```

   `design/`을 만듭니다. 안에는 여러분의 디자인만 있고, 툴킷 자체(서버, 화면, 도구)는 `node_modules`에 남습니다. 스크립트(`package.json`에 `npm run design`, `npm run design:check`… 추가; Flutter, Python, Go처럼 JavaScript가 아닌 프로젝트는 별도의 `design/package.json`을 만들어 `design/`에서 실행), `.gitignore` 줄, 에이전트 도구용 skills와 리뷰 에이전트, `AGENTS.md` / `CLAUDE.md`의 짧은 안내를 추가합니다. 아무것도 덮어쓰지 않고 커밋도 하지 않습니다. 옵션: `--empty`(예제 페이지 없음), `--yes`(질문 없음), `npx dezaign help`.

2. `design/design.json`에 **애플리케이션을 기술**합니다: 이름, 디자인 오너 `owner`(당신의 이름), 플랫폼, 언어(기본 언어를 맨 앞에), 뷰포트와 브레이크포인트. 비주얼 아이덴티티는 `design/ui/tokens/tokens.css`에 넣습니다. `target`에는 애플리케이션 프런트엔드가 어떻게 만들어지는지(예: `Flutter 3`, `Angular 20`, `SwiftUI`) 적습니다. 그러면 각 페이지와 컴포넌트가 여러분의 규칙을 덮어쓰지 않으면서 그 기술로 구현하는 방법을 설명합니다.

3. **skills와 리뷰 에이전트**는 `init`이 각 도구가 읽는 위치에 설치합니다: `.agents/skills/`(Codex와 `.agents/` 규약을 따르는 도구), `.claude/skills/`와 `.claude/agents/`(Claude Code), `.codex/agents/`(Codex, TOML 형식). 다른 도구: `npx dezaign skills --agents claude,codex`, 또는 `.agents/`에서 복사하세요. 도구는 바뀌므로 정확한 폴더는 사용하는 도구의 문서에서 확인하세요.

   **리뷰 에이전트의 모델을 지정합니다**: 툴킷이 특정 제공자에 묶이지 않도록 에이전트 파일에는 모델이 지정되어 있지 않습니다. 추론 능력이 좋은 모델을 지정하세요. 코딩은 잘하지만 앞을 내다보는 능력은 약한 모델로 돌아갈 수 있는 디자인 세션을 이끄는 역할이기 때문입니다. 작성 시점(2026년 12월) 기준 최소 사양: Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol. 다른 제공자라면 같은 수준의 모델을 고르세요. 평소 더 뛰어난 모델을 쓴다면 그것도 괜찮습니다(자세한 내용: 스킬 `design-prototyping`의 "Setting up").

4. 저장소의 지침 파일(`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…)에서 **에이전트에게 알립니다**.

   ```md
   ## Design
   디자인은 `design/`(Dezaign Toolkit)에 있습니다. 디자인 작업 전과 화면을 구현하기 전에 스킬 `design-toolkit`과 `design-prototyping`을 읽으세요.
   디자인 오너: <당신의 이름>.
   백로그: <개발 작업이 있는 도구와 프로젝트>. 디자인 티켓은 <열 또는 상태>에 <언어>로 작성합니다.
   공유 메모리: <디자인 결정을 복사하는 곳, 또는 "없음">.
   ```

5. 새 에이전트 세션을 열고(스킬과 에이전트는 보통 시작할 때 읽힙니다) 첫 화면을 디자인해 달라고 요청하세요. 자신의 페이지가 생기면 예제 페이지(`home`, `settings`)는 삭제하세요. 저장소에 이미 애플리케이션이 있다면, 설정 후 먼저 `design/`에서 그 디자인을 만들자고 제안합니다. 코드와 문서(저장소 안, 또는 에이전트가 쓰는 도구: Notion, Jira, Trello…)를 바탕으로, 시각적 버그는 그대로 옮기지 않고 고쳐서 깔끔하게 만들므로 이후의 모든 변경이 탄탄한 기반에서 시작됩니다.

**디자인을 별도 저장소에 두나요?** `design.json`에 `"delivery": { "repository": "<개발자 저장소>" }`를 설정한 뒤 `npx dezaign deliver ui`를 실행하세요(스킬 `design-toolkit`의 "Delivering the design").

**업데이트**는 `npm install --save-dev dezaign-toolkit@latest`(툴킷이 있는 `package.json`의 폴더에서 실행합니다. JavaScript가 아닌 프로젝트는 `design/`) 후 `npx dezaign migrate`(이전 버전으로 만든 디자인)와 `npx dezaign skills`(새 skills): 디자인은 건드리지 않습니다. **이미 툴킷을 `design/`에 클론했나요?** `npx dezaign-toolkit adopt`가 이 설치 방식으로 바꿉니다(디자인은 유지하고 툴킷 복사본은 제거). **툴킷은 npm으로 사용합니다**(또는 `npx dezaign-toolkit adopt`): 이 저장소의 체크아웃은 툴킷 개발용입니다. `npm ci` 후 `npm run serve`를 실행하세요(예제 디자인은 `content/`에 있습니다). **JavaScript와 JSON으로 만든 디자인은 그대로 동작합니다**(`migrate`는 텍스트를 TypeScript로 변환합니다). 프로젝트에 자체 `tsconfig.json`이 있다면 거기에서 `design/`을 제외하세요(아직 `exclude`가 없다면 `dist` 같은 출력 폴더도 함께 넣으세요). 또한 `/lib/dom.js`는 이제 툴킷의 파일이므로, 직접 만든 `design/ui/lib/dom.js`는 더 이상 제공되지 않습니다.

## 자주 쓰는 명령어

저장소 어디에서나(또는 스크립트 `npm run design`, `npm run design:check`…로):

```sh
npx dezaign serve                 # http://localhost:4300/ : board, 모든 페이지의 툴바
npx dezaign serve --port 4400     # 다른 포트(또는 -p 4400, PORT=4400)
npx dezaign check                 # 파일, 등록, 모든 언어의 텍스트, 토큰만 사용
npx dezaign shoot                 # 모든 시나리오·언어·뷰포트의 스크린샷, design/*/screenshots/에 저장
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # 담당자의 와이어프레임; <id>로 하나를 읽는 순서대로
npx dezaign diagrams              # 아키텍처 다이어그램; <id>로 하나를 글로, shapes로 도형
npx dezaign documents             # Markdown 문서와 그 안에 보이는 캔버스
npx dezaign deliver ui documents  # 영역(ui, architecture, documents 또는 all)을 보냄; pull ui로 가져옴
npx dezaign status                # 아직 backlog에 없는 변경, 열린 댓글, 옮길 결정
npx dezaign comments              # 열린 리뷰 댓글(check, anchor, clean)
npx dezaign migrate               # 이전 버전으로 만든 디자인을 최신으로
npx dezaign skills                # skills와 리뷰 에이전트를 다시 설치(업데이트 후)
```

디자인이 `design/`이 아닌 다른 폴더에 있으면 `init`이 추가한 스크립트나 `npx dezaign --content <folder> <command>`를 사용하세요.

## 폴더 구성

| 위치 | 내용 |
|---|---|
| `design/` | **여러분의 디자인**: `design.json`(레지스트리), `ui/`(`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/`, 그리고 공간들), `architecture/`(다이어그램, 도형, 문서), `documents/`, `comments.json`; `screenshots/` 폴더는 생성물이며 커밋하지 않습니다 |
| `node_modules/dezaign-toolkit/` | 툴킷: board, 편집기와 화면, 런타임(툴바, 편집·측정·댓글 모드), 도구(Node; 의존성 `playwright-core`와 `typescript`); 저장소나 애플리케이션에 복사되지 않습니다 |
| `.agents/`, `.claude/`, `.codex/` | 에이전트 도구용 skills와 리뷰 에이전트 |

**디자인 공유**는 `design/`을 복사하면 됩니다.

## 버그 신고, 개선 요청

툴킷에서 동작하지 않는 것이 있거나 필요한 기능이 없나요? [저장소](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose)에 issue를 여세요: **Bug report** 또는 **Improvement**. 먼저 이미 있는지 확인하고, 비공개 내용(고객, 기밀 화면, 토큰)은 절대 붙여 넣지 마세요. 작은 예시면 충분합니다.

에이전트도 그렇게 합니다. 여러분과 일하는 에이전트가 툴킷 업데이트로만 고칠 수 있는 문제를 발견하면, issue를 작성해 보여 주고 동의를 받은 뒤 엽니다(skill `design-toolkit`, "When the toolkit itself is at fault").

## 라이선스

[MIT](../../LICENSE) © 2026 Arnold Atse
