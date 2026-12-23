[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · **Português** · [Deutsch](README.de.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

Projete as telas da sua aplicação **no próprio repositório dela**, como páginas simples de HTML, CSS e TypeScript (ou JavaScript), com **qualquer agente de programação**, e entregue-as ao desenvolvimento numa forma otimizada para que até um modelo modesto possa implementá-las, reduzindo ao máximo os erros de implementação e as diferenças em relação ao design.

## Projetar o projeto inteiro, não só as telas

Preparar um projeto ou uma funcionalidade é trabalho de design, em três níveis. O Dezaign Toolkit cobre os três, num só lugar:

- **Design funcional**: o que cada funcionalidade faz, suas regras, suas questões em aberto, o plano de trabalho, em documentos Markdown (**Documents**).
- **Design de arquitetura**: o sistema desenhado em diagramas, com os documentos de arquitetura que o explicam (**Architecture**).
- **Design da UI**: primeiro os wireframes, depois as telas reais, vivas, com seus estados, tokens e textos (**Wireframes**, o **board**).

Esses documentos são a documentação do design, então vivem com ele. Um documento de funcionalidade mostra seu wireframe e suas páginas ao vivo; um documento de arquitetura mostra seus diagramas. Quando os agentes escrevem especificações de funcionalidades, planos ou documentos de arquitetura, eles os guardam no toolkit, onde você os lê, comenta e edita como qualquer outra parte do design. Se o seu projeto já guarda os documentos em outro lugar (uma pasta `docs/`, uma wiki, o Notion…), os agentes seguem a sua forma de trabalhar em vez de impor a deles.

## Por que este toolkit existe

Os fornecedores de agentes agora oferecem as suas próprias ferramentas de design: o Claude tem os seus artefatos de design, outros assistentes têm os deles. São agradáveis, mas **o design passa a viver dentro de um único fornecedor**. No dia em que você quiser trabalhar com outro modelo (o Codex da OpenAI, o Antigravity do Google, um modelo local…), o seu design fica para trás ou precisa ser refeito.

O Dezaign Toolkit mantém o design onde está o código, numa pasta `design/` do repositório, feita de arquivos que qualquer agente e qualquer pessoa conseguem ler:

- **Sem aprisionamento**: páginas web simples, sem framework, sem build (o servidor local compila o TypeScript), sem conta. Qualquer agente que leia e escreva arquivos pode projetar com ele; qualquer pessoa pode abri-lo num navegador.
- **Feito para ser implementado**: cada página vem com uma especificação curta (`page.md`), marcadores de seção na sua marcação, design tokens em vez de valores avulsos, cada texto atrás de uma chave, capturas de tela de cada estado, idioma e viewport, e capturas de medidas com os espaçamentos exatos. Uma sessão de desenvolvimento lê alguns arquivos e imagens e reconstrói a tela no framework da própria aplicação sem adivinhar nada, mesmo com um modelo menos capaz.
- **Barato de alterar**: uma cor é um token, um texto é uma chave, uma peça usada em dez páginas é um componente.
- **Nada se perde**: cada decisão do responsável pelo design é registrada com o seu motivo, e cada mudança de design é levada para o seu backlog como um ticket.

## Quando usar

Pedir a um agente que corrija um layout ou experimente outra versão de uma tela é rápido num projeto pequeno. Num projeto grande, não: uma mudança de tela passa por todo o seu fluxo de desenvolvimento (regras, revisões, testes) e muitas vezes chega também ao back-end e ao banco de dados. Iterar sobre uma tela ali é lento, e cada rodada de correções no código real pode causar efeitos colaterais que vão longe.

O Dezaign Toolkit tira essa iteração do código. Você trabalha com o seu agente só no front-end, em `design/`, quantas vezes precisar: rápido e sem risco para a aplicação. Quando as telas estão certas, os seus agentes as implementam de uma vez, a partir de um design feito para reduzir ao máximo os erros de implementação, e você entra no desenvolvimento com confiança.

Também serve para testar uma ideia de produto, prototipá-la e apresentar protótipos clicáveis antes de construir qualquer coisa.

## O que você recebe

- **O quadro** (`npm run serve`, depois http://localhost:4300/): todas as páginas e componentes, ao vivo, numa única tela.
- **Wireframes**: esboce a tela que quer antes de qualquer design, com blocos simples ou à mão livre (um traço que parece um retângulo, uma linha ou um círculo vira um elemento estruturado, o resto fica como desenho), e diga o que é cada parte numa nota. Um agente lê-o em JSON ou como imagem e faz o design real.
- **Arquitetura**: diagramas do sistema com formas simples (serviços, bancos de dados, nuvens, servidores, usuários, filas, zonas…), cada forma um arquivo SVG que um agente pode ampliar; os agentes leem um diagrama em palavras (`npx dezaign diagrams <id>`).
- **Documentos**: os documentos Markdown do projeto (funcionalidades, planos, arquitetura) lidos e editados no toolkit, com diagramas, wireframes e páginas mostrados ao vivo dentro deles; qualquer leitor Markdown mostra as suas imagens.
- **Pastas e papéis**: tudo se organiza em pastas (web, mobile, back-end…); cada pessoa só vê as partes que o seu papel usa.
- **Entrega**: quando o design tem o seu próprio repositório, `npx dezaign deliver` envia-o ao repositório dos desenvolvedores como pull request, sem sobrescrever uma alteração feita do lado deles.
- **Páginas vivas**: botões, menus, diálogos, formulários, filtros e navegação funcionam com dados de exemplo, então você experimenta a experiência, não uma imagem dela. Cada estado de uma tela (vazio, erro, carregando…) também é um estado fixo para as capturas de tela.
- **A moldura**: uma página dentro de um celular, um tablet, uma janela de desktop ou um navegador, redimensionável, com breakpoints de 375 px até 4K. A largura e a altura digitam-se, ou ajustam-se com as setas do campo ou o teclado (↑ ↓ 1 px, Shift 10 px, Page Up / Down 100 px).
- **Modo de edição**: altere o estilo de um elemento com os design tokens e salve-o na folha de estilos dele, sem pedir a um agente. Também os seus textos, em cada idioma do design: cada texto é uma chave, então a alteração vale em todos os lugares que usam a chave, e um texto partilhado além da página pede confirmação antes.
- **Temas**: veja, edite e copie os tokens, pré-visualize um tema em todo lugar, escolha o tema da aplicação.
- **Comentários de revisão**: fixe um comentário em qualquer elemento; um agente o corrige e o marca como *resolvido* (*resolved*); só você o marca como *concluído* (*done*).
- **Modo de medição**, **a especificação do design**, **capturas de tela** de cada cenário e **verificações** (`npx dezaign check`: arquivos, textos em todos os idiomas, apenas tokens).
- O próprio toolkit fala inglês, francês, espanhol, português, alemão, chinês, japonês e coreano (as suas preferências, ou o menu Exibição da barra de ferramentas); escuro por padrão, ou claro.
- **A barra de ferramentas** em cada página: a página e o seu estado, os modos Pré-visualizar, Editar, Medir e Comentar (teclas P, E, M, C), a moldura, os comentários da página, um menu Exibição; recolhe-se num botão redondo que pode arrastar para qualquer lugar da janela, como a barra pela sua alça.

## Veja

Capturas do toolkit trabalhando no seu design de exemplo (feitas com `node scripts/readme-images.mts`). A aplicação dentro é um exemplo.

**O quadro**: cada página e componente, ao vivo, com o seu status e comentários abertos; arraste para mover, roda para ampliar.

![O quadro](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.pt.png)

**Uma página do design** com a barra de ferramentas flutuante: a página e o seu estado, os modos Pré-visualizar, Editar, Medir, Comentar, a moldura, os comentários, o menu Exibição.

![Uma página do design com a barra de ferramentas flutuante](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.pt.png)

**O modo Editar**: as camadas à esquerda, o inspetor à direita com a classe e o arquivo onde vai a alteração; a barra conta as alterações não salvas e salva-as.

![O modo Editar](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.pt.png)

**O modo Medir**: as caixas do elemento fixado e os seus valores, cada um com o seu token.

![O modo Medir](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.pt.png)

**O modo Comentar**: clique num elemento e escreva; os comentários da página à direita.

![O modo Comentar](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.pt.png)

**A moldura**: a página num telefone, tablet, janela ou navegador, em qualquer breakpoint.

![A moldura](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.pt.png)

**Os temas**: cada token com o seu valor, uma pré-visualização ao vivo, copiar um tema, escolher o da aplicação.

![Os temas](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.pt.png)

**Os comentários**: primeiro os que aguardam a sua verificação, agrupados por página, com o histórico de cada um.

![Os comentários](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.pt.png)

**Wireframes**: esboce uma tela com blocos ou à mão livre e anote o que é cada parte; um agente constrói o design real a partir dela.

![Wireframes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.pt.png)

**Arquitetura**: o sistema como diagrama de formas simples, com os seus documentos de arquitetura; um agente o lê em palavras.

![Arquitetura](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.pt.png)

**Documentos**: funcionalidades e planos em Markdown, editados na própria página, com wireframes, diagramas e páginas vivas dentro.

![Documentos](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.pt.png)

## As skills e o agente

O repositório traz o que o seu agente precisa, em `.agents/` (a pasta do padrão [Agent Skills](https://agentskills.io)):

| Item | O que ensina ao agente |
|---|---|
| `.agents/skills/design-toolkit` | como o toolkit funciona: as suas pastas, `design.json`, componentes, páginas e estados, páginas vivas, textos, o runtime, o quadro, a moldura, o modo de edição, os temas, os comentários, a especificação e os comandos |
| `.agents/skills/design-prototyping` | como projetar com você: a sessão de design do briefing à validação, as suas decisões em `DECISIONS.md`, um arquivo de mudança por trabalho de design, a revisão antes de você ver qualquer coisa, **a entrega ao seu backlog** (um ticket criado ou atualizado na ferramenta onde as suas tarefas de desenvolvimento são definidas e organizadas: GitHub Issues, Jira, Linear, Notion, Trello… aquela a que os seus agentes estão conectados) e como uma sessão de desenvolvimento implementa uma tela validada |
| `.agents/agents/design-guardian.md` | um revisor somente leitura lançado após cada pedido de design: é o que você pediu, fica bem em cada viewport e idioma, cada mudança foi feita no nível certo, um desenvolvedor consegue implementá-la |

## Instalação

Requisitos: git, Node.js 26 ou mais recente, e Chrome ou Edge para as capturas de tela (nada é baixado). O TypeScript vem com o toolkit.

1. **Instale-o** na raiz do repositório do seu projeto:

   ```sh
   npx dezaign-toolkit init
   ```

   Ele cria `design/`, o seu design e nada mais: o toolkit em si (servidor, telas e ferramentas) fica em `node_modules`. Adiciona os scripts (`npm run design`, `npm run design:check`… no seu `package.json`; para um projeto que não é JavaScript, como Flutter, Python ou Go, um `design/package.json` próprio, executado a partir de `design/`), as linhas do `.gitignore`, as skills e o agente de revisão para as suas ferramentas de agentes, e uma nota curta em `AGENTS.md` / `CLAUDE.md`. Nunca sobrescreve nada e não faz commit. Opções: `--empty` (sem páginas de exemplo), `--yes` (sem perguntas), `npx dezaign help`.

2. **Descreva a sua aplicação** em `design/design.json`: o nome, o responsável pelo design `owner` (o seu nome), a plataforma, os idiomas (o padrão primeiro), os viewports e os breakpoints. Coloque a sua identidade visual em `design/ui/tokens/tokens.css`. Indique em `target` como o front-end da sua aplicação é feito (por exemplo `Flutter 3`, `Angular 20`, `SwiftUI`): cada página e componente explica então como construí-lo nessa tecnologia, sem se sobrepor às suas próprias regras.

3. **As skills e o agente de revisão** são instalados pelo `init`, onde cada ferramenta os lê: `.agents/skills/` (Codex e as ferramentas da convenção `.agents/`), `.claude/skills/` e `.claude/agents/` (Claude Code), `.codex/agents/` (Codex, no formato TOML). Outras ferramentas: `npx dezaign skills --agents claude,codex`, ou copie-os de `.agents/`. As ferramentas mudam: confira as pastas exatas na documentação da sua.

   **Escolha o modelo do agente de revisão**: o arquivo do agente não nomeia nenhum, para que o toolkit não dependa de nenhum fornecedor. Dê a ele um modelo com bom raciocínio, pois ele orienta sessões de design que podem usar modelos bons em código, mas que antecipam menos. Mínimo no momento em que isto foi escrito (dezembro de 2026): Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol; para outro fornecedor, o modelo dele do mesmo nível. Um modelo mais capaz também serve se for o que você usa normalmente (detalhes: skill `design-prototyping`, "Setting up").

4. **Avise os seus agentes** no arquivo de instruções do repositório (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…):

   ```md
   ## Design
   O design está em `design/` (Dezaign Toolkit): leia as skills `design-toolkit` e `design-prototyping`
   antes de qualquer trabalho de design e antes de implementar uma tela. Responsável pelo design: <seu nome>.
   Backlog: <a ferramenta e o projeto onde ficam as tarefas de desenvolvimento>; os tickets de design vão para <coluna ou status>, escritos em <idioma>.
   Memória compartilhada: <onde as decisões de design são copiadas, ou "nenhuma">.
   ```

5. Abra uma nova sessão de agente (skills e agentes costumam ser lidos no início) e peça a ele que projete a sua primeira tela. Apague as páginas de exemplo (`home`, `settings`) quando tiver as suas. Se o seu repositório já tem uma aplicação, o setup propõe primeiro fazer o design dela em `design/`: a partir do seu código e dos seus documentos (no repositório ou nas ferramentas que os seus agentes usam: Notion, Jira, Trello…), de forma limpa, com os bugs visuais corrigidos em vez de copiados, para que cada mudança seguinte parta de uma base sólida.

**O design no seu próprio repositório?** Defina `"delivery": { "repository": "<o repositório dos desenvolvedores>" }` no `design.json` e depois `npx dezaign deliver ui` (skill `design-toolkit`, "Delivering the design").

**Atualize** com `npm install --save-dev dezaign-toolkit@latest` (na pasta do `package.json` que contém o toolkit: `design/` num projeto que não é JavaScript), depois `npx dezaign migrate` (um design feito com uma versão anterior) e `npx dezaign skills` (as novas skills): o seu design não é tocado. **Já clonou o toolkit em `design/`?** `npx dezaign-toolkit adopt` o converte nesta instalação (mantém o seu design e remove a cópia do toolkit). **O toolkit é usado pelo npm** (ou `npx dezaign-toolkit adopt`): um checkout deste repositório serve apenas para desenvolver o toolkit, com `npm ci` e depois `npm run serve` (o design de exemplo está em `content/`). **Um design em JavaScript e JSON continua funcionando** (o `migrate` converte os textos dele para TypeScript). Se o seu projeto tem o próprio `tsconfig.json`, exclua `design/` nele (e a pasta de saída, como `dist`, se ainda não houver `exclude`); e `/lib/dom.js` agora é do toolkit: um `design/ui/lib/dom.js` seu não é mais servido.

## Comandos do dia a dia

De qualquer lugar do repositório (ou pelos scripts `npm run design`, `npm run design:check`…):

```sh
npx dezaign serve                 # http://localhost:4300/ : o board, a barra de ferramentas em cada página
npx dezaign serve --port 4400     # outra porta (ou -p 4400, ou PORT=4400)
npx dezaign check                 # arquivos, registros, textos em cada idioma, só tokens
npx dezaign shoot                 # capturas de cada cenário, idioma e viewport, em design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # os wireframes do responsável; <id> um em ordem de leitura
npx dezaign diagrams              # os diagramas de arquitetura; <id> um em palavras, shapes as formas
npx dezaign documents             # os documentos Markdown, com as telas que mostram
npx dezaign deliver ui documents  # envia partes (ui, architecture, documents, ou all); pull ui as traz
npx dezaign status                # mudanças ainda fora do backlog, comentários abertos, decisões a levar
npx dezaign comments              # os comentários de revisão abertos (check, anchor, clean)
npx dezaign migrate               # um design feito com uma versão anterior: atualiza-o
npx dezaign skills                # as skills e o agente de revisão, de novo (após uma atualização)
```

Para um design em outra pasta que não `design/`, use os scripts que o `init` adicionou ou `npx dezaign --content <folder> <command>`.

## A pasta

| Onde | O quê |
|---|---|
| `design/` | **o seu design**: `design.json` (o registro), `ui/` (`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/`, e os seus espaços), `architecture/` (diagramas, formas, documentos), `documents/`, `comments.json`; as pastas `screenshots/` são geradas, nunca commitadas |
| `node_modules/dezaign-toolkit/` | o toolkit: o board, os editores e telas, o runtime (barra de ferramentas, modos Edição, Medida e Comentário), as ferramentas (Node; dependências `playwright-core` e `typescript`); nunca copiado para o seu repositório nem para a aplicação |
| `.agents/`, `.claude/`, `.codex/` | as skills e o agente de revisão, para as suas ferramentas de agentes |

**Compartilhe um design** copiando `design/`.

## Relatar um bug, pedir uma melhoria

Algo no toolkit não funciona, ou falta algo? Abra uma issue no [repositório](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose): **Bug report** ou **Improvement**. Verifique antes se ela já não existe, e nunca cole conteúdo privado (um cliente, uma tela confidencial, um token): um pequeno exemplo basta.

Os agentes também fazem isso: quando um agente que trabalha com você encontra um problema que só uma atualização do toolkit pode resolver, ele redige a issue, mostra para você e a abre quando você concorda (skill `design-toolkit`, "When the toolkit itself is at fault").

## Licença

[MIT](../../LICENSE) © 2026 Arnold Atse
