[English](../../README.md) · **Français** · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

Concevez les écrans de votre application **dans son propre dépôt**, sous forme de simples pages HTML, CSS et TypeScript (ou JavaScript), avec **n'importe quel agent de code**, et transmettez-les au développement sous une forme optimisée pour que même un modèle modeste puisse les implémenter, en limitant au maximum les erreurs d'implémentation et les écarts avec le design.

## Designer tout le projet, pas seulement ses écrans

Préparer un projet ou une fonctionnalité, c'est du design, à trois niveaux. Dezaign Toolkit couvre les trois, au même endroit :

- **Conception fonctionnelle** : ce que fait chaque fonctionnalité, ses règles, ses questions ouvertes, le plan de travail, en documents Markdown (**Documents**).
- **Conception architecturale** : le système dessiné en diagrammes, avec les documents d'architecture qui l'expliquent (**Architecture**).
- **Design de l'UI** : d'abord les wireframes, puis les vrais écrans, vivants, avec leurs états, leurs tokens et leurs textes (**Wireframes**, le **board**).

Ces documents sont la documentation du design : ils vivent donc avec lui. Un document de fonctionnalité montre son wireframe et ses pages en direct ; un document d'architecture montre ses diagrammes. Quand des agents rédigent des spécifications de fonctionnalités, des plans ou des documents d'architecture, ils les rangent dans la boîte à outils, où vous les lisez, les commentez et les modifiez comme le reste du design. Si votre projet range déjà ses documents ailleurs (un dossier `docs/`, un wiki, Notion…), les agents suivent votre façon de travailler au lieu d'imposer la leur.

## Pourquoi cette boîte à outils existe

Les fournisseurs d'agents proposent désormais leurs propres outils de design : Claude a ses artefacts de design, les autres assistants ont les leurs. Ils sont agréables, mais **le design vit alors chez un seul fournisseur**. Le jour où vous voulez travailler avec un autre modèle (Codex d'OpenAI, Antigravity de Google, un modèle local…), votre design reste derrière vous ou doit être refait.

Dezaign Toolkit garde le design là où se trouve le code, dans un dossier `design/` du dépôt, fait de fichiers que tout agent et toute personne peuvent lire :

- **Aucun enfermement** : de simples pages web, sans framework, sans build (le serveur local compile le TypeScript), sans compte. Tout agent qui lit et écrit des fichiers peut concevoir avec ; n'importe qui peut l'ouvrir dans un navigateur.
- **Fait pour être implémenté** : chaque page est livrée avec une courte spécification (`page.md`), des marqueurs de section dans son balisage, des design tokens au lieu de valeurs brutes, chaque texte derrière une clé, des captures d'écran de chaque état, langue et viewport, et des captures de mesure avec les espacements exacts. Une session de développement lit quelques fichiers et images et reconstruit l'écran dans le framework de l'application sans rien deviner, même avec un modèle moins performant.
- **Peu coûteux à modifier** : une couleur est un token, un texte est une clé, un élément utilisé sur dix pages est un composant.
- **Rien ne se perd** : chaque décision du responsable du design est consignée avec sa raison, et chaque changement de design est reporté dans votre backlog sous forme de ticket.

## Quand l'utiliser

Demander à un agent de corriger une mise en page ou d'essayer une autre version d'un écran est rapide dans un petit projet. Dans un gros projet, non : une modification d'écran passe par tout votre flux de développement (règles, revues, tests), et elle touche souvent aussi le back-end, jusqu'à la base de données. Itérer sur un écran y prend du temps, et chaque série de corrections dans le vrai code peut provoquer des effets de bord qui vont loin.

Dezaign Toolkit sort cette itération du code. Vous travaillez avec votre agent sur le front-end seulement, dans `design/`, autant de fois qu'il le faut : vite, et sans risque pour l'application. Une fois les écrans au point, vos agents les implémentent d'un trait, à partir d'un design fait pour limiter au maximum les erreurs d'implémentation, et vous passez au développement en confiance.

Il sert aussi à tester une idée de produit, à la prototyper et à présenter des prototypes cliquables avant que quoi que ce ne soit construit.

## Ce que vous obtenez

- **Le tableau** (`npm run serve`, puis http://localhost:4300/) : toutes les pages et tous les composants, en direct, sur un seul canevas.
- **Wireframes** : esquissez l'écran voulu avant tout design, avec des blocs simples ou à main levée (un trait qui ressemble à un rectangle, une ligne ou un rond devient un élément structuré, le reste reste un dessin), et dites ce qu'est chaque partie dans une note. Un agent le lit en JSON ou en image et en fait le vrai design.
- **Architecture** : des diagrammes du système avec des formes simples (services, bases de données, clouds, serveurs, utilisateurs, files, zones…), chaque forme un fichier SVG qu'un agent peut compléter ; les agents lisent un diagramme en mots (`npx dezaign diagrams <id>`).
- **Documents** : les documents Markdown du projet (fonctionnalités, plans, architecture), lus et modifiés dans la boîte à outils, avec diagrammes, wireframes et pages affichés en direct dedans ; tout lecteur Markdown en affiche les images.
- **Dossiers et rôles** : tout se range en dossiers (web, mobile, back-end…) ; chacun n'affiche que les parties qu'utilise son rôle.
- **Livraison** : quand le design a son propre dépôt, `npx dezaign deliver` l'envoie au dépôt des développeurs sous forme de pull request, sans écraser une modification faite de leur côté.
- **Des pages vivantes** : boutons, menus, dialogues, formulaires, filtres et navigation fonctionnent sur des données d'exemple ; vous essayez donc l'expérience, pas une image de celle-ci. Chaque état d'un écran (vide, erreur, chargement…) est aussi un état figé pour les captures d'écran.
- **Le cadre** : une page dans un téléphone, une tablette, une fenêtre de bureau ou un navigateur, redimensionnable, avec des points de rupture de 375 px jusqu'à la 4K. La largeur et la hauteur se saisissent, ou s'ajustent avec les flèches de leur champ ou le clavier (↑ ↓ 1 px, Maj 10 px, Page préc. / suiv. 100 px).
- **Le mode édition** : modifiez le style d'un élément avec les design tokens et enregistrez-le dans sa feuille de style, sans demander à un agent. Ses textes aussi, dans chaque langue du design : chaque texte est une clé, donc la modification s'applique partout où la clé est utilisée, et un texte partagé au-delà de la page demande d'abord confirmation.
- **Les thèmes** : voir, modifier et copier les tokens, prévisualiser un thème partout, choisir le thème de l'application.
- **Les commentaires de revue** : épinglez un commentaire sur n'importe quel élément ; un agent le corrige et le marque *résolu* (*resolved*) ; vous seul le marquez *terminé* (*done*).
- **Le mode mesure**, **la spécification du design**, **des captures d'écran** de chaque scénario, et des **vérifications** (`npx dezaign check` : fichiers, textes dans chaque langue, tokens uniquement).
- La boîte à outils elle-même parle anglais, français, espagnol, portugais, allemand, chinois, japonais et coréen (ses préférences, ou le menu Affichage de la barre d'outils) ; sombre par défaut, ou clair.
- **La barre d'outils** sur chaque page : la page et son état, les modes Aperçu, Modifier, Mesurer et Commenter (touches P, E, M, C), le cadre, les commentaires de la page, un menu Affichage ; elle se replie en un bouton rond, que vous pouvez faire glisser n'importe où dans la fenêtre, comme la barre par sa poignée.

## Aperçu

Captures de la boîte à outils au travail sur son design d'exemple (faites par `node scripts/readme-images.mjs`). L'application à l'intérieur est un exemple.

**Le tableau** : chaque page et chaque composant, vivants, avec leur statut et leurs commentaires ouverts ; glissez pour vous déplacer, molette pour zoomer.

![Le tableau](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.fr.png)

**Une page du design** avec la barre d'outils flottante : la page et son état, les modes Aperçu, Modifier, Mesurer, Commenter, le cadre, les commentaires, le menu Affichage.

![Une page du design avec la barre d'outils flottante](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.fr.png)

**Le mode Modifier** : les calques à gauche, l'inspecteur à droite avec la classe et le fichier où va la modification ; la barre compte les modifications non enregistrées et les enregistre.

![Le mode Modifier](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.fr.png)

**Le mode Mesurer** : les boîtes de l'élément épinglé et ses valeurs, chacune avec son token.

![Le mode Mesurer](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.fr.png)

**Le mode Commenter** : cliquez un élément, écrivez ; les commentaires de la page à droite.

![Le mode Commenter](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.fr.png)

**Le cadre** : la page dans un téléphone, une tablette, une fenêtre ou un navigateur, à n'importe quel point de rupture.

![Le cadre](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.fr.png)

**Les thèmes** : chaque token avec sa valeur, un aperçu vivant, copier un thème, choisir celui de l'application.

![Les thèmes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.fr.png)

**Les commentaires** : d'abord ceux qui attendent votre vérification, groupés par page, avec l'historique de chacun.

![Les commentaires](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.fr.png)

**Wireframes** : esquissez un écran en blocs ou à main levée, et notez ce qu'est chaque partie ; un agent en tire le vrai design.

![Wireframes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.fr.png)

**Architecture** : le système en diagramme de formes simples, avec ses documents d'architecture ; un agent le lit en mots.

![Architecture](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.fr.png)

**Documents** : fonctionnalités et plans en Markdown, modifiés dans la page elle-même, avec wireframes, diagrammes et pages vivantes à l'intérieur.

![Documents](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.fr.png)

## Les skills et l'agent

Le dépôt contient ce dont votre agent a besoin, dans `.agents/` (le dossier du standard [Agent Skills](https://agentskills.io)) :

| Élément | Ce qu'il apprend à l'agent |
|---|---|
| `.agents/skills/design-toolkit` | le fonctionnement de la boîte à outils : ses dossiers, `design.json`, les composants, pages et états, les pages vivantes, les textes, le runtime, le tableau, le cadre, le mode édition, les thèmes, les commentaires, la spécification et les commandes |
| `.agents/skills/design-prototyping` | comment concevoir avec vous : la session de design, du brief à la validation, vos décisions dans `DECISIONS.md`, un fichier de changement par travail de design, la revue avant que vous ne voyiez quoi que ce soit, **la remise à votre backlog** (un ticket créé ou mis à jour dans l'outil où vos tâches de développement sont définies et organisées : GitHub Issues, Jira, Linear, Notion, Trello… celui auquel vos agents sont connectés), et la façon dont une session de développement implémente un écran validé |
| `.agents/agents/design-guardian.md` | un relecteur en lecture seule lancé après chaque demande de design : est-ce bien ce que vous avez demandé, le rendu est-il juste dans chaque viewport et chaque langue, chaque changement est-il fait au bon niveau, un développeur peut-il l'implémenter |

## Installation

Prérequis : git, Node.js 26 ou ultérieur, et Chrome ou Edge pour les captures d'écran (rien n'est téléchargé). TypeScript est fourni avec la boîte à outils.

1. **Installez-le** à la racine du dépôt de votre projet :

   ```sh
   npx dezaign-toolkit init
   ```

   Il crée `design/`, votre design et rien d'autre : la boîte à outils elle-même (son serveur, ses écrans, ses outils) reste dans `node_modules`. Il ajoute les scripts (`npm run design`, `npm run design:check`… dans votre `package.json` ; pour un projet qui n'est pas en JavaScript, comme Flutter, Python ou Go, un `design/package.json` à part, lancé depuis `design/`), les lignes du `.gitignore`, les skills et l'agent de revue pour vos outils d'agent, et une courte note dans `AGENTS.md` / `CLAUDE.md`. Il n'écrase jamais rien et ne commite rien. Options : `--empty` (sans pages d'exemple), `--yes` (sans question), `npx dezaign help`.

2. **Décrivez votre application** dans `design/design.json` : son nom, le responsable du design `owner` (votre nom), sa plateforme, ses langues (celle par défaut en premier), ses viewports et ses points de rupture. Placez votre identité visuelle dans `design/ui/tokens/tokens.css`. Indiquez dans `target` comment le front-end de votre application est fait (par exemple `Flutter 3`, `Angular 20`, `SwiftUI`) : chaque page et composant explique alors comment le construire dans cette technologie, sans écraser vos propres règles.

3. **Les skills et l'agent de revue** sont installés par `init`, là où chaque outil les lit : `.agents/skills/` (Codex et les outils de la convention `.agents/`), `.claude/skills/` et `.claude/agents/` (Claude Code), `.codex/agents/` (Codex, dans son format TOML). Autres outils : `npx dezaign skills --agents claude,codex`, ou copiez-les depuis `.agents/`. Les outils évoluent : vérifiez les dossiers exacts dans la documentation du vôtre.

   **Choisissez le modèle de l'agent de revue** : le fichier de l'agent n'en nomme aucun, pour que le toolkit reste indépendant de tout fournisseur. Donnez-lui un modèle au bon raisonnement, car il guide des sessions de design qui peuvent tourner sur des modèles bons en code mais qui anticipent moins. Minimum au moment de l'écriture (décembre 2026) : Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol ; pour un autre fournisseur, son modèle du même niveau. Un modèle plus performant convient aussi si c'est celui que vous utilisez d'habitude (détails : skill `design-prototyping`, « Setting up »).

4. **Prévenez vos agents** dans le fichier d'instructions du dépôt (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…) :

   ```md
   ## Design
   Le design est dans `design/` (Dezaign Toolkit) : lisez les skills `design-toolkit` et `design-prototyping`
   avant tout travail de design et avant d'implémenter un écran. Responsable du design : <votre nom>.
   Backlog : <l'outil et le projet où vivent les tâches de développement> ; les tickets de design vont dans <colonne ou statut>, rédigés en <langue>.
   Mémoire partagée : <où les décisions de design sont copiées, ou « aucune »>.
   ```

5. Ouvrez une nouvelle session d'agent (les skills et les agents sont en général lus au démarrage) et demandez-lui de concevoir votre premier écran. Supprimez les pages d'exemple (`home`, `settings`) une fois que vous avez les vôtres. Si votre dépôt contient déjà une application, le setup propose d'abord d'en faire le design dans `design/` : à partir de votre code et de vos documents (dans le dépôt ou dans les outils que vos agents utilisent : Notion, Jira, Trello…), proprement, avec ses bugs visuels corrigés plutôt que recopiés, pour que chaque évolution parte de bonnes bases.

**Le design dans son propre dépôt ?** Indiquez `"delivery": { "repository": "<le dépôt des développeurs>" }` dans `design.json`, puis `npx dezaign deliver ui` (skill `design-toolkit`, « Delivering the design »).

**Mettez à jour** avec `npm install --save-dev dezaign-toolkit@latest` (dans le dossier du `package.json` qui porte la boîte à outils : `design/` pour un projet qui n’est pas en JavaScript), puis `npx dezaign migrate` (un design fait avec une version plus ancienne) et `npx dezaign skills` (les nouvelles skills) : votre design reste intact. **Vous avez déjà cloné la boîte à outils dans `design/` ?** `npx dezaign-toolkit adopt` la passe à cette installation (il garde votre design et retire la copie de la boîte à outils). **La boîte à outils s'utilise par npm** (ou `npx dezaign-toolkit adopt`) : un clone de ce dépôt ne sert qu'à développer la boîte à outils, avec `npm ci`, puis `npm run serve` (son design d'exemple est dans `content/`). **Un design en JavaScript et JSON continue de fonctionner** (`migrate` convertit ses textes en TypeScript). Si votre projet a son propre `tsconfig.json`, excluez-y `design/` (ainsi que son dossier de sortie, comme `dist`, s'il n'a pas encore d'`exclude`) ; et `/lib/dom.js` appartient désormais à la boîte à outils : un `design/ui/lib/dom.js` à vous n'est plus servi.

## Commandes du quotidien

Depuis n'importe où dans le dépôt (ou par les scripts `npm run design`, `npm run design:check`…) :

```sh
npx dezaign serve                 # http://localhost:4300/ : le board, la barre d'outils sur chaque page
npx dezaign serve --port 4400     # un autre port (ou -p 4400, ou PORT=4400)
npx dezaign check                 # fichiers, enregistrements, textes dans chaque langue, tokens uniquement
npx dezaign shoot                 # captures de chaque scénario, langue et viewport, dans design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # les wireframes du responsable ; <id> un seul, dans l'ordre de lecture
npx dezaign diagrams              # les diagrammes d'architecture ; <id> un seul en mots, shapes les formes
npx dezaign documents             # les documents Markdown, avec les canevas qu'ils montrent
npx dezaign deliver ui documents  # envoie des parties (ui, architecture, documents, ou all) ; pull ui les récupère
npx dezaign status                # changements pas encore dans le backlog, commentaires ouverts, décisions à reporter
npx dezaign comments              # les commentaires de revue ouverts (check, anchor, clean)
npx dezaign migrate               # un design fait avec une version plus ancienne : le met à jour
npx dezaign skills                # les skills et l'agent de revue, de nouveau (après une mise à jour)
```

Pour un design dans un autre dossier que `design/`, utilisez les scripts ajoutés par `init` ou `npx dezaign --content <folder> <command>`.

## Le dossier

| Où | Quoi |
|---|---|
| `design/` | **votre design** : `design.json` (le registre), `ui/` (`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/`, et vos espaces), `architecture/` (diagrammes, formes, documents), `documents/`, `comments.json` ; les dossiers `screenshots/` sont générés, jamais commités |
| `node_modules/dezaign-toolkit/` | la boîte à outils : le board, les éditeurs et les écrans, le runtime (barre d'outils, modes Édition, Mesure et Commentaire), les outils (Node ; dépendances `playwright-core` et `typescript`) ; jamais copiée dans votre dépôt ni dans l'application |
| `.agents/`, `.claude/`, `.codex/` | les skills et l'agent de revue, pour vos outils d'agent |

**Partagez un design** en copiant `design/`.

## Signaler un bug, demander une amélioration

Quelque chose ne marche pas dans la boîte à outils, ou il vous manque quelque chose ? Ouvrez une issue sur le [dépôt](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose) : **Bug report** ou **Improvement**. Vérifiez d'abord qu'elle n'existe pas déjà, et n'y collez jamais de contenu privé (un client, un écran confidentiel, un token) : un petit exemple suffit.

Les agents le font aussi : quand un agent qui travaille avec vous trouve un problème que seule une mise à jour de la boîte à outils peut corriger, il rédige l'issue, vous la montre et l'ouvre une fois que vous êtes d'accord (skill `design-toolkit`, « When the toolkit itself is at fault »).

## Licence

[MIT](../../LICENSE) © 2026 Arnold Atse
