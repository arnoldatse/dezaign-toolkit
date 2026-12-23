[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · **中文** · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

**在应用自己的代码仓库中**设计它的界面：使用纯 HTML、CSS 和 TypeScript（或 JavaScript）页面，搭配**任意编码智能体**，并以经过优化的形式交付给开发，让能力一般的模型也能实现，同时尽量减少实现错误和与设计不一致的问题。

## 设计整个项目，而不只是界面

准备一个项目或一个功能就是设计工作，分三个层次。Dezaign Toolkit 在同一个地方覆盖这三个层次：

- **功能设计**：每个功能做什么、它的规则、未决问题和工作计划，写成 Markdown 文档（**Documents**）。
- **架构设计**：用图表画出系统，并配有解释它的架构文档（**Architecture**）。
- **UI 设计**：先画线框图，再做真实、可交互的界面，带有状态、令牌和文本（**Wireframes**、**board**）。

这些文档就是设计的文档，所以它们和设计放在一起。功能文档中实时显示它的线框图和页面；架构文档中显示它的图表。当智能体编写功能规格、计划或架构文档时，会把它们放进工具包，你可以像设计的其他部分一样阅读、评论和修改它们。如果你的项目已经把文档放在别处（`docs/` 文件夹、wiki、Notion……），智能体会遵循你的工作方式，而不是强加它们自己的方式。

## 为什么要做这个工具包

智能体厂商如今都推出了自己的设计工具：Claude 有它的设计 artifact，其他助手也各有一套。它们用起来很顺手，但**设计从此被锁在了某一家厂商那里**。哪天你想换一个模型（OpenAI 的 Codex、Google 的 Antigravity、本地模型……），你的设计要么带不走，要么只能重做。

Dezaign Toolkit 让设计和代码待在同一个地方：仓库里的一个 `design/` 文件夹，由任何智能体、任何人都能读懂的文件组成：

- **没有锁定**：纯网页，无框架、无构建（本地服务器编译 TypeScript）、无账号。任何能读写文件的智能体都能用它做设计；任何人都能在浏览器里打开它。
- **为实现而生**：每个页面都附带一份简短的规格说明（`page.md`）、标记中的区块标识、用设计 token 代替硬编码值、所有文本都通过 key 引用、每种状态、语言和视口的截图，以及标注精确间距的测量截图。开发会话只需读取几个文件和图片，就能在应用自己的框架中重建该界面，无需任何猜测，即使使用能力较弱的模型也一样。
- **修改成本低**：一种颜色就是一个 token，一段文本就是一个 key，十个页面共用的部件就是一个组件。
- **什么都不会丢**：设计负责人的每个决定都连同理由被记录下来，每一次设计变更都会作为工单进入你的 backlog。

## 什么时候用它

在小项目里，让智能体修一个布局、或者试试界面的另一个版本，很快就能完成。在大项目里就不是这样了：界面的一次修改要走完整个开发流程（规范、评审、测试），而且常常还会牵涉到后端，一直到数据库。在那里反复迭代一个界面很费时间，而在真实代码里的每一轮修改都可能引发影响深远的副作用。

Dezaign Toolkit 把这种迭代从代码里拿出来。你和你的智能体只在前端、在 `design/` 里工作，想迭代多少次都行：快，而且对应用没有风险。界面定下来后，你的智能体依据一份为尽量减少实现错误而做的设计一次性完成实现，你也能带着信心进入开发阶段。

它也适合用来验证产品想法、做原型，以及在动手开发之前展示可点击的原型。

## 你能得到什么

- **看板**（`npm run serve`，然后打开 http://localhost:4300/）：所有页面和组件实时呈现在同一张画布上。
- **线框图**：在做设计之前先勾勒想要的界面，用简单的块或手绘（看起来像矩形、直线或圆的笔画会变成结构化元素，其余保留为手绘），并在注释里说明每部分是什么。智能体以 JSON 或图片读取它，据此完成真正的设计。
- **架构**：用简单形状（服务、数据库、云、服务器、用户、队列、区域…）绘制系统图，每种形状都是一个 SVG 文件，智能体可以新增；智能体可以用文字读取一张图（`npx dezaign diagrams <id>`）。
- **文档**：项目的 Markdown 文档（功能、计划、架构）在工具包中阅读和编辑，文档内实时展示架构图、线框图和页面；任何 Markdown 阅读器都能显示其中的图片。
- **文件夹和角色**：所有内容都按文件夹整理（Web、移动端、后端…）；每个人只显示自己角色用到的部分。
- **交付**：当设计有自己的仓库时，`npx dezaign deliver` 会以 pull request 的形式把它发送到开发者的仓库，且不会覆盖对方做过的修改。
- **可交互页面**：按钮、菜单、对话框、表单、筛选和导航都基于示例数据真实可用，你体验的是交互本身，而不是一张图片。界面的每种状态（空、错误、加载中……）同时也是用于截图的固定状态。
- **外框**：把页面放进手机、平板、桌面窗口或浏览器中，可自由调整大小，断点从 375 px 一直到 4K。宽度和高度可直接输入，也可用输入框右侧的箭头或键盘调整（↑ ↓ 1 px，Shift 10 px，Page Up / Down 100 px）。
- **编辑模式**：用设计 token 修改元素的样式并保存到它的样式表中，无需求助智能体。也可以修改它的文本，覆盖设计的每种语言：每个文本都是一个键，修改会应用到所有使用该键的地方；在本页之外共用的文本会先请求确认。
- **主题**：查看、编辑和复制 token，在所有地方预览某个主题，选择应用的主题。
- **评审评论**：在任意元素上钉一条评论；智能体修复后将其标记为*已解决*（*resolved*）；只有你可以将其标记为*已完成*（*done*）。
- **测量模式**、**设计规格说明**、每个场景的**截图**，以及**检查**（`npx dezaign check`：文件、每种语言的文本、仅使用 token）。
- 工具包本身支持英语、法语、西班牙语、葡萄牙语、德语、中文、日语和韩语（在偏好设置或工具栏的“视图”菜单中选择）；默认深色，也可浅色。
- **工具栏**出现在每个页面上：页面及其状态，预览、编辑、测量、评论四种模式（按键 P、E、M、C），设备框，本页评论，“视图”菜单；可收起为一个圆形按钮，圆形按钮和工具栏（拖动其手柄）都可以拖到窗口中的任意位置。

## 效果展示

工具包处理其示例设计时的截图（由 `node scripts/readme-images.mjs` 生成）。其中的应用只是示例。

**看板**：所有页面和组件实时呈现，带状态和未处理评论；拖动移动，滚轮缩放。

![看板](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.zh.png)

**设计中的页面**与浮动工具栏：页面及其状态，预览、编辑、测量、评论四种模式，设备框，评论，“视图”菜单。

![设计中的页面与浮动工具栏](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.zh.png)

**编辑模式**：左侧图层，右侧检查器显示更改所属的 class 和文件；工具栏统计未保存的更改并保存。

![编辑模式](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.zh.png)

**测量模式**：固定元素的盒子及其数值，每个数值都标出 token。

![测量模式](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.zh.png)

**评论模式**：点击元素即可留言；右侧是本页评论。

![评论模式](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.zh.png)

**设备框**：页面放进手机、平板、窗口或浏览器，任意断点。

![设备框](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.zh.png)

**主题**：每个 token 及其值，实时预览，复制主题，选择应用主题。

![主题](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.zh.png)

**评论**：优先显示等待你确认的评论，按页面分组，附每条评论的历史。

![评论](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.zh.png)

**线框图**：用方块或手绘勾勒界面，并注明每部分是什么；智能体据此做出真实设计。

![线框图](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.zh.png)

**架构**：用简单形状画出系统，并附上架构文档；智能体可以用文字读懂它。

![架构](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.zh.png)

**文档**：用 Markdown 写功能和计划，直接在页面中编辑，其中显示线框图、图表和实时页面。

![文档](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.zh.png)

## Skills 与智能体

仓库在 `.agents/`（[Agent Skills](https://agentskills.io) 标准的文件夹）中提供了你的智能体所需的一切：

| 内容 | 它教会智能体什么 |
|---|---|
| `.agents/skills/design-toolkit` | 工具包如何运作：它的文件夹、`design.json`、组件、页面与状态、可交互页面、文本、运行时、看板、外框、编辑模式、主题、评论、规格说明和命令 |
| `.agents/skills/design-prototyping` | 如何与你一起做设计：从需求简报到验收的设计会话、记录在 `DECISIONS.md` 中的你的决定、每项设计工作一个变更文件、在你看到任何内容之前进行的评审、**移交到你的 backlog**（在定义和组织开发任务的工具中创建或更新工单：GitHub Issues、Jira、Linear、Notion、Trello……取决于你的智能体连接的是哪一个），以及开发会话如何实现一个已验收的界面 |
| `.agents/agents/design-guardian.md` | 一个只读评审者，在每次设计请求完成后启动：是否符合你的要求，在每个视口和每种语言下是否都显示正确，每处修改是否落在正确的层级，开发者能否实现它 |

## 安装

环境要求：git、Node.js 26 或更高版本，以及用于截图的 Chrome 或 Edge（不会下载任何东西）。TypeScript 随工具包一起安装。

1. 在项目仓库的根目录**安装它**：

   ```sh
   npx dezaign-toolkit init
   ```

   它创建 `design/`，里面只有你的设计：工具包本身（服务器、界面和工具）留在 `node_modules` 中。它会添加脚本（在你的 `package.json` 中添加 `npm run design`、`npm run design:check`……；对于非 JavaScript 项目，如 Flutter、Python 或 Go，则单独创建 `design/package.json`，从 `design/` 运行）、`.gitignore` 的规则、供智能体工具使用的 skills 和评审智能体，并在 `AGENTS.md` / `CLAUDE.md` 中加一段简短说明。它从不覆盖任何内容，也不做提交。选项：`--empty`（不含示例页面）、`--yes`（不提问）、`npx dezaign help`。

2. **描述你的应用**，写在 `design/design.json` 中：名称、设计负责人 `owner`（你的名字）、平台、语言（默认语言放在第一个）、视口和断点。把你的视觉识别放进 `design/ui/tokens/tokens.css`。 在 `target` 中写明应用前端所用的技术（例如 `Flutter 3`、`Angular 20`、`SwiftUI`）：每个页面和组件都会说明如何用该技术实现，而不会覆盖你自己的规则。

3. **skills 和评审智能体**由 `init` 安装到各工具读取的位置：`.agents/skills/`（Codex 以及遵循 `.agents/` 约定的工具）、`.claude/skills/` 和 `.claude/agents/`（Claude Code）、`.codex/agents/`（Codex，TOML 格式）。其他工具：`npx dezaign skills --agents claude,codex`，或从 `.agents/` 复制。工具会变化：请在你所用工具的文档中核对具体文件夹。

   **设置评审智能体的模型**：智能体文件中没有指定模型，以保持工具包不依赖任何提供商。请为它选择推理能力强的模型，因为它要指导设计会话，而这些会话可能运行在擅长写代码、但预判能力较弱的模型上。撰写时（2026 年 12 月）的最低要求：Claude Opus 5.5、Gemini 4 Neon、GPT-6.2 Sol；其他提供商请选同等级别的模型。如果你平时就使用更强的模型，也可以用它（详见 skill `design-prototyping` 的 “Setting up”）。

4. **告诉你的智能体**，写在仓库的指令文件中（`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`……）：

   ```md
   ## Design
   设计位于 `design/`（Dezaign Toolkit）：在进行任何设计工作之前、在实现任何界面之前，请先阅读 skills `design-toolkit` 和 `design-prototyping`。
   设计负责人：<你的名字>。
   Backlog：<开发任务所在的工具和项目>；设计工单放到 <列或状态>，使用 <语言> 撰写。
   共享记忆：<设计决定复制到哪里，或"无">。
   ```

5. 打开一个新的智能体会话（skills 和智能体通常在启动时读取），让它设计你的第一个界面。有了自己的页面后，删除示例页面（`home`、`settings`）。 如果你的仓库里已经有应用，安装完成后会建议先在 `design/` 中为它做设计：依据你的代码和文档（仓库中的，或你的智能体所用工具中的：Notion、Jira、Trello…），干净地重建，修正而不是照搬其中的视觉缺陷，让之后的每次改动都有可靠的基础。

**设计放在单独的仓库？** 在 `design.json` 中设置 `"delivery": { "repository": "<开发者的仓库>" }`，然后运行 `npx dezaign deliver ui`（skill `design-toolkit`，“Delivering the design”）。

**更新**：`npm install --save-dev dezaign-toolkit@latest`（在包含工具包的 `package.json` 所在文件夹中运行：非 JavaScript 项目为 `design/`），然后 `npx dezaign migrate`（用旧版本做的设计）和 `npx dezaign skills`（新的 skills）：你的设计不受影响。**已经把工具包克隆到 `design/` 了？** `npx dezaign-toolkit adopt` 会把它转成这种安装方式（保留你的设计，移除工具包副本）。**使用工具包请通过 npm**（或 `npx dezaign-toolkit adopt`）：本仓库的检出只用于开发工具包本身，先运行 `npm ci`，再运行 `npm run serve`（示例设计在 `content/` 中）。**用 JavaScript 和 JSON 做的设计照常工作**（`migrate` 会把其中的文本转为 TypeScript）。如果你的项目有自己的 `tsconfig.json`，请在其中排除 `design/`（如果还没有 `exclude`，也要列出输出目录，例如 `dist`）；另外，`/lib/dom.js` 现在属于工具包：你自己的 `design/ui/lib/dom.js` 不再被提供。

## 日常命令

在仓库中的任意位置（或使用脚本 `npm run design`、`npm run design:check`……）：

```sh
npx dezaign serve                 # http://localhost:4300/ : board，每个页面上的工具栏
npx dezaign serve --port 4400     # 换一个端口（或 -p 4400，或 PORT=4400）
npx dezaign check                 # 文件、注册、每种语言的文本、只用令牌
npx dezaign shoot                 # 每个场景、语言和视口的截图，保存在 design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # 负责人的线框图；<id> 按阅读顺序看一个
npx dezaign diagrams              # 架构图；<id> 用文字描述一个，shapes 列出形状
npx dezaign documents             # Markdown 文档及其中显示的画布
npx dezaign deliver ui documents  # 发送若干部分（ui、architecture、documents 或 all）；pull ui 取回
npx dezaign status                # 尚未进入 backlog 的变更、未关闭的评论、待转移的决定
npx dezaign comments              # 未关闭的评审评论（check、anchor、clean）
npx dezaign migrate               # 用旧版本做的设计：更新到新版本
npx dezaign skills                # 重新安装 skills 和评审智能体（更新之后）
```

如果设计不在 `design/` 而在其他文件夹，请使用 `init` 添加的脚本，或 `npx dezaign --content <folder> <command>`。

## 文件夹结构

| 位置 | 内容 |
|---|---|
| `design/` | **你的设计**：`design.json`（注册表）、`ui/`（`tokens/`、`styles/`、`components/`、`pages/`、`i18n/`、`spec/`、`DECISIONS.md`、`changes/`、`wireframes/` 以及你的空间）、`architecture/`（图表、形状、文档）、`documents/`、`comments.json`；`screenshots/` 文件夹是生成的，从不提交 |
| `node_modules/dezaign-toolkit/` | 工具包：board、编辑器和各界面、运行时（工具栏、编辑、测量和评论模式）、工具（Node；依赖 `playwright-core` 和 `typescript`）；从不复制到你的仓库或应用中 |
| `.agents/`、`.claude/`、`.codex/` | 供智能体工具使用的 skills 和评审智能体 |

**分享设计**：复制 `design/`。

## 报告问题、提出改进

工具包有地方不能用，或缺少你需要的功能？请在[仓库](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose)中提交 issue：**Bug report** 或 **Improvement**。提交前先确认没有重复，且不要粘贴私密内容（客户、保密界面、令牌）：一个小例子就够了。

智能体也会这样做：当与你协作的智能体发现只有更新工具包才能解决的问题时，它会写好 issue、给你看，并在你同意后提交（skill `design-toolkit`，“When the toolkit itself is at fault”）。

## 许可证

[MIT](../../LICENSE) © 2026 Arnold Atse
