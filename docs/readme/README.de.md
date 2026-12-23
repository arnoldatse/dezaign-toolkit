[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · **Deutsch** · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

Gestalte die Screens deiner Anwendung **in ihrem eigenen Repository**, als schlichte HTML-, CSS- und TypeScript- (oder JavaScript-)Seiten, mit **jedem beliebigen Coding-Agenten**, und übergib sie der Entwicklung in einer Form, die darauf optimiert ist, dass selbst ein bescheidenes Modell sie umsetzen kann, mit so wenig Implementierungsfehlern und Abweichungen vom Design wie möglich.

## Das ganze Projekt entwerfen, nicht nur seine Bildschirme

Ein Projekt oder eine Funktion vorzubereiten ist Designarbeit, auf drei Ebenen. Dezaign Toolkit deckt alle drei an einem Ort ab:

- **Funktionales Design**: was jede Funktion tut, ihre Regeln, ihre offenen Fragen, der Arbeitsplan, als Markdown-Dokumente (**Documents**).
- **Architekturdesign**: das System als Diagramme, mit den Architekturdokumenten, die es erklären (**Architecture**).
- **UI-Design**: zuerst die Wireframes, dann die echten Bildschirme, lebendig, mit ihren Zuständen, Tokens und Texten (**Wireframes**, das **Board**).

Diese Dokumente sind die Dokumentation des Designs, also leben sie mit ihm. Ein Funktionsdokument zeigt sein Wireframe und seine Seiten live; ein Architekturdokument zeigt seine Diagramme. Wenn Agenten Funktionsspezifikationen, Pläne oder Architekturdokumente schreiben, legen sie sie im Toolkit ab, wo Sie sie lesen, kommentieren und bearbeiten wie jeden anderen Teil des Designs. Bewahrt Ihr Projekt seine Dokumente schon anderswo auf (ein Ordner `docs/`, ein Wiki, Notion…), folgen die Agenten Ihrer Arbeitsweise, statt ihre eigene durchzusetzen.

## Warum es dieses Toolkit gibt

Agent-Anbieter liefern inzwischen ihre eigenen Design-Werkzeuge: Claude hat seine Design-Artefakte, andere Assistenten haben ihre. Sie sind angenehm, aber **das Design lebt dann bei einem einzigen Anbieter**. An dem Tag, an dem du mit einem anderen Modell arbeiten willst (Codex von OpenAI, Antigravity von Google, ein lokales Modell…), bleibt dein Design zurück oder muss neu gebaut werden.

Dezaign Toolkit hält das Design dort, wo der Code ist, in einem Ordner `design/` des Repositorys, bestehend aus Dateien, die jeder Agent und jeder Mensch lesen kann:

- **Kein Lock-in**: schlichte Webseiten, kein Framework, kein Build (der lokale Server kompiliert das TypeScript), kein Konto. Jeder Agent, der Dateien lesen und schreiben kann, kann damit gestalten; jeder kann es im Browser öffnen.
- **Gemacht, um umgesetzt zu werden**: Zu jeder Seite gehören eine kurze Spezifikation (`page.md`), Abschnittsmarker im Markup, Design-Tokens statt roher Werte, jeder Text hinter einem Schlüssel, Screenshots jedes Zustands, jeder Sprache und jedes Viewports sowie Mess-Screenshots mit den exakten Abständen. Eine Entwicklungssitzung liest ein paar Dateien und Bilder und baut den Screen im Framework der Anwendung nach, ohne zu raten, auch mit einem weniger leistungsfähigen Modell.
- **Günstig zu ändern**: Eine Farbe ist ein Token, ein Text ist ein Schlüssel, ein Baustein auf zehn Seiten ist eine Komponente.
- **Nichts geht verloren**: Jede Entscheidung der Design-Verantwortlichen wird mit ihrer Begründung festgehalten, und jede Design-Änderung landet als Ticket in deinem Backlog.

## Wann es sich lohnt

Einen Agenten ein Layout korrigieren oder eine andere Version eines Screens ausprobieren zu lassen, geht in einem kleinen Projekt schnell. In einem großen nicht: Eine Änderung an einem Screen durchläuft deinen ganzen Entwicklungsablauf (Regeln, Reviews, Tests) und reicht oft auch ins Backend bis zur Datenbank. Dort an einem Screen zu iterieren dauert, und jede Runde von Korrekturen im echten Code kann Nebenwirkungen auslösen, die weit reichen.

Dezaign Toolkit holt diese Iteration aus dem Code heraus. Du arbeitest mit deinem Agenten nur am Frontend, in `design/`, so oft wie nötig: schnell und ohne Risiko für die Anwendung. Wenn die Screens stimmen, setzen deine Agenten sie in einem Zug um, aus einem Design, das Umsetzungsfehler so gering wie möglich hält, und du gehst mit Zuversicht in die Entwicklung.

Es eignet sich auch, um eine Produktidee zu testen, sie zu prototypen und klickbare Prototypen zu zeigen, bevor irgendetwas gebaut ist.

## Was du bekommst

- **Das Board** (`npm run serve`, dann http://localhost:4300/): alle Seiten und Komponenten, live, auf einer einzigen Fläche.
- **Wireframes**: Skizziere den gewünschten Screen vor jedem Design, mit einfachen Blöcken oder freihändig (ein Strich, der wie ein Rechteck, eine Linie oder ein Kreis aussieht, wird zu einem strukturierten Element, der Rest bleibt Zeichnung), und sag in einer Notiz, was jeder Teil ist. Ein Agent liest es als JSON oder als Bild und baut daraus das echte Design.
- **Architektur**: Diagramme des Systems mit einfachen Formen (Dienste, Datenbanken, Clouds, Server, Nutzer, Queues, Zonen…), jede Form eine SVG-Datei, die ein Agent ergänzen kann; Agenten lesen ein Diagramm in Worten (`npx dezaign diagrams <id>`).
- **Dokumente**: die Markdown-Dokumente des Projekts (Features, Pläne, Architektur), im Toolkit gelesen und bearbeitet, mit Diagrammen, Wireframes und Seiten live darin; jeder Markdown-Reader zeigt ihre Bilder.
- **Ordner und Rollen**: alles in Ordnern abgelegt (Web, Mobile, Backend…); jede Person sieht nur die Bereiche, die ihre Rolle nutzt.
- **Auslieferung**: Hat das Design ein eigenes Repository, schickt `npx dezaign deliver` es als Pull Request ins Repository der Entwickler, ohne eine Änderung auf ihrer Seite zu überschreiben.
- **Lebendige Seiten**: Buttons, Menüs, Dialoge, Formulare, Filter und Navigation funktionieren mit Beispieldaten, du probierst also das Erlebnis aus, nicht ein Bild davon. Jeder Zustand eines Screens (leer, Fehler, Laden…) ist zugleich ein fester Zustand für die Screenshots.
- **Der Rahmen**: eine Seite in einem Smartphone, einem Tablet, einem Desktop-Fenster oder einem Browser, in der Größe veränderbar, mit Breakpoints von 375 px bis 4K. Breite und Höhe werden eingetippt oder mit den Pfeilen ihres Felds bzw. der Tastatur verstellt (↑ ↓ 1 px, Umschalt 10 px, Bild↑ / Bild↓ 100 px).
- **Bearbeitungsmodus**: Ändere den Stil eines Elements mit den Design-Tokens und speichere ihn in seinem Stylesheet, ohne einen Agenten zu fragen. Auch seine Texte, in jeder Sprache des Designs: Jeder Text ist ein Schlüssel, eine Änderung gilt also überall, wo der Schlüssel verwendet wird, und ein über die Seite hinaus geteilter Text fragt vorher nach.
- **Themes**: Tokens ansehen, bearbeiten und kopieren, ein Theme überall in der Vorschau sehen, das Theme der Anwendung wählen.
- **Review-Kommentare**: Hefte einen Kommentar an ein beliebiges Element; ein Agent behebt ihn und markiert ihn als *gelöst* (*resolved*); nur du markierst ihn als *erledigt* (*done*).
- **Messmodus**, **die Design-Spezifikation**, **Screenshots** jedes Szenarios und **Prüfungen** (`npx dezaign check`: Dateien, Texte in jeder Sprache, nur Tokens).
- Das Toolkit selbst spricht Englisch, Französisch, Spanisch, Portugiesisch, Deutsch, Chinesisch, Japanisch und Koreanisch (seine Einstellungen oder das Ansicht-Menü der Werkzeugleiste); standardmäßig dunkel, oder hell.
- **Die Werkzeugleiste** auf jeder Seite: die Seite und ihr Zustand, die Modi Vorschau, Bearbeiten, Messen und Kommentieren (Tasten P, E, M, C), der Rahmen, die Kommentare der Seite, ein Ansicht-Menü; sie lässt sich zu einem runden Knopf einklappen, den du überallhin im Fenster ziehen kannst, wie die Leiste an ihrem Griff.

## So sieht es aus

Screenshots des Toolkits bei der Arbeit an seinem Beispieldesign (erstellt mit `node scripts/readme-images.mts`). Die Anwendung darin ist ein Beispiel.

**Das Board**: jede Seite und Komponente, live, mit Status und offenen Kommentaren; ziehen zum Verschieben, Mausrad zum Zoomen.

![Das Board](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.de.png)

**Eine Seite des Designs** mit der schwebenden Werkzeugleiste: die Seite und ihr Zustand, die Modi Vorschau, Bearbeiten, Messen, Kommentieren, der Rahmen, die Kommentare, das Ansicht-Menü.

![Eine Seite des Designs mit der schwebenden Werkzeugleiste](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.de.png)

**Der Bearbeiten-Modus**: links die Ebenen, rechts der Inspektor mit der Klasse und der Datei, in die die Änderung geht; die Leiste zählt die ungespeicherten Änderungen und speichert sie.

![Der Bearbeiten-Modus](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.de.png)

**Der Messen-Modus**: die Boxen des angehefteten Elements und seine Werte, jeweils mit Token.

![Der Messen-Modus](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.de.png)

**Der Kommentieren-Modus**: ein Element anklicken, schreiben; rechts die Kommentare der Seite.

![Der Kommentieren-Modus](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.de.png)

**Der Rahmen**: die Seite in einem Telefon, Tablet, Fenster oder Browser, bei jedem Breakpoint.

![Der Rahmen](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.de.png)

**Themes**: jedes Token mit seinem Wert, eine Live-Vorschau, ein Theme kopieren, das der Anwendung wählen.

![Themes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.de.png)

**Kommentare**: zuerst die, die auf Ihre Prüfung warten, nach Seite gruppiert, mit dem Verlauf jedes Kommentars.

![Kommentare](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.de.png)

**Wireframes**: skizzieren Sie einen Bildschirm mit Blöcken oder freihand und notieren Sie, was jeder Teil ist; ein Agent baut daraus das echte Design.

![Wireframes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.de.png)

**Architektur**: das System als Diagramm einfacher Formen, mit seinen Architekturdokumenten; ein Agent liest es in Worten.

![Architektur](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.de.png)

**Dokumente**: Funktionen und Pläne in Markdown, direkt auf der Seite bearbeitet, mit Wireframes, Diagrammen und lebendigen Seiten darin.

![Dokumente](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.de.png)

## Die Skills und der Agent

Das Repository bringt mit, was dein Agent braucht, in `.agents/` (dem Ordner des [Agent Skills](https://agentskills.io)-Standards):

| Element | Was es dem Agenten beibringt |
|---|---|
| `.agents/skills/design-toolkit` | wie das Toolkit funktioniert: seine Ordner, `design.json`, Komponenten, Seiten und Zustände, lebendige Seiten, Texte, die Runtime, das Board, der Rahmen, der Bearbeitungsmodus, Themes, Kommentare, die Spezifikation und die Befehle |
| `.agents/skills/design-prototyping` | wie man mit dir gestaltet: die Design-Sitzung vom Briefing bis zur Abnahme, deine Entscheidungen in `DECISIONS.md`, eine Änderungsdatei pro Design-Arbeit, das Review, bevor du etwas siehst, **die Übergabe an dein Backlog** (ein Ticket, angelegt oder aktualisiert in dem Tool, in dem deine Entwicklungsaufgaben definiert und organisiert werden: GitHub Issues, Jira, Linear, Notion, Trello… je nachdem, womit deine Agenten verbunden sind) und wie eine Entwicklungssitzung einen abgenommenen Screen umsetzt |
| `.agents/agents/design-guardian.md` | ein Reviewer mit reinem Lesezugriff, der nach jeder Design-Anfrage gestartet wird: Ist es das, was du verlangt hast, sieht es in jedem Viewport und jeder Sprache richtig aus, ist jede Änderung auf der richtigen Ebene gemacht, kann ein Entwickler es umsetzen |

## Installation

Voraussetzungen: git, Node.js 26 oder neuer sowie Chrome oder Edge für die Screenshots (es wird nichts heruntergeladen). TypeScript wird mit dem Toolkit geliefert.

1. **Installieren Sie es** im Wurzelverzeichnis Ihres Projekt-Repositorys:

   ```sh
   npx dezaign-toolkit init
   ```

   Es legt `design/` an, Ihr Design und sonst nichts: das Toolkit selbst (Server, Bildschirme, Werkzeuge) bleibt in `node_modules`. Es fügt die Skripte hinzu (`npm run design`, `npm run design:check`… in Ihrer `package.json`; für ein Projekt, das nicht JavaScript ist, etwa Flutter, Python oder Go, eine eigene `design/package.json`, aus `design/` gestartet), die `.gitignore`-Zeilen, die Skills und den Review-Agenten für Ihre Agenten-Werkzeuge sowie eine kurze Notiz in `AGENTS.md` / `CLAUDE.md`. Es überschreibt nie etwas und committet nichts. Optionen: `--empty` (ohne Beispielseiten), `--yes` (ohne Fragen), `npx dezaign help`.

2. **Beschreibe deine Anwendung** in `design/design.json`: ihren Namen, die Design-Verantwortliche bzw. den Design-Verantwortlichen `owner` (deinen Namen), ihre Plattform, ihre Sprachen (die Standardsprache zuerst), ihre Viewports und Breakpoints. Lege deine visuelle Identität in `design/ui/tokens/tokens.css` ab. Trage in `target` ein, womit das Frontend deiner Anwendung gebaut ist (zum Beispiel `Flutter 3`, `Angular 20`, `SwiftUI`): Jede Seite und jede Komponente erklärt dann, wie sie in dieser Technologie umgesetzt wird, ohne deine eigenen Regeln zu überschreiben.

3. **Die Skills und der Review-Agent** werden von `init` dort installiert, wo jedes Werkzeug sie liest: `.agents/skills/` (Codex und die Werkzeuge der `.agents/`-Konvention), `.claude/skills/` und `.claude/agents/` (Claude Code), `.codex/agents/` (Codex, in seinem TOML-Format). Andere Werkzeuge: `npx dezaign skills --agents claude,codex`, oder kopieren Sie sie aus `.agents/`. Werkzeuge ändern sich: prüfen Sie die genauen Ordner in der Dokumentation Ihres Werkzeugs.

   **Lege das Modell des Review-Agenten fest**: Die Agentendatei nennt keines, damit das Toolkit von keinem Anbieter abhängt. Gib ihm ein Modell mit starkem Reasoning, denn es leitet Design-Sessions an, die auf Modellen laufen können, die gut programmieren, aber weniger vorausdenken. Minimum zum Zeitpunkt des Schreibens (Dezember 2026): Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol; bei einem anderen Anbieter dessen Modell derselben Stufe. Ein leistungsfähigeres Modell geht auch, wenn du es gewohnt bist (Details: Skill `design-prototyping`, "Setting up").

4. **Informiere deine Agenten** in der Anweisungsdatei des Repositorys (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…):

   ```md
   ## Design
   Das Design liegt in `design/` (Dezaign Toolkit): Lies die Skills `design-toolkit` und `design-prototyping`
   vor jeder Design-Arbeit und bevor du einen Screen umsetzt. Design-Verantwortliche(r): <dein Name>.
   Backlog: <das Tool und das Projekt, in dem die Entwicklungsaufgaben liegen>; Design-Tickets kommen in <Spalte oder Status>, verfasst auf <Sprache>.
   Gemeinsames Gedächtnis: <wohin Design-Entscheidungen kopiert werden, oder "keines">.
   ```

5. Öffne eine neue Agent-Sitzung (Skills und Agenten werden meist beim Start gelesen) und bitte sie, deinen ersten Screen zu gestalten. Lösche die Beispielseiten (`home`, `settings`), sobald du eigene hast. Enthält dein Repository bereits eine Anwendung, bietet das Setup an, sie zuerst in `design/` zu gestalten: aus deinem Code und deinen Dokumenten (im Repository oder in den Tools, die deine Agenten nutzen: Notion, Jira, Trello…), sauber, mit behobenen statt kopierten visuellen Fehlern, damit jede spätere Änderung auf einer soliden Grundlage aufbaut.

**Das Design in einem eigenen Repository?** Setze `"delivery": { "repository": "<das Repository der Entwickler>" }` in `design.json`, dann `npx dezaign deliver ui` (Skill `design-toolkit`, "Delivering the design").

**Aktualisieren** mit `npm install --save-dev dezaign-toolkit@latest` (im Ordner der `package.json`, die das Toolkit enthält: `design/` bei einem Projekt, das nicht in JavaScript ist), dann `npx dezaign migrate` (ein Design aus einer älteren Version) und `npx dezaign skills` (die neuen Skills): Ihr Design bleibt unberührt. **Das Toolkit schon in `design/` geklont?** `npx dezaign-toolkit adopt` stellt es auf diese Installation um (es behält Ihr Design und entfernt die Kopie des Toolkits). **Das Toolkit verwenden Sie über npm** (oder `npx dezaign-toolkit adopt`): ein Checkout dieses Repositorys dient nur der Entwicklung des Toolkits, mit `npm ci` und dann `npm run serve` (sein Beispieldesign liegt in `content/`). **Ein Design in JavaScript und JSON funktioniert weiter** (`migrate` wandelt seine Texte in TypeScript um). Hat Ihr Projekt eine eigene `tsconfig.json`, schließen Sie dort `design/` aus (und, falls es noch kein `exclude` gibt, auch den Ausgabeordner, etwa `dist`); und `/lib/dom.js` gehört jetzt dem Toolkit: eine eigene `design/ui/lib/dom.js` wird nicht mehr ausgeliefert.

## Befehle für den Alltag

Von überall im Repository (oder mit den Skripten `npm run design`, `npm run design:check`…):

```sh
npx dezaign serve                 # http://localhost:4300/ : das Board, die Werkzeugleiste auf jeder Seite
npx dezaign serve --port 4400     # ein anderer Port (oder -p 4400, oder PORT=4400)
npx dezaign check                 # Dateien, Registrierungen, Texte in jeder Sprache, nur Tokens
npx dezaign shoot                 # Screenshots jedes Szenarios, jeder Sprache und jedes Viewports, in design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # die Wireframes des Verantwortlichen; <id> eines in Lesereihenfolge
npx dezaign diagrams              # die Architekturdiagramme; <id> eines in Worten, shapes die Formen
npx dezaign documents             # die Markdown-Dokumente, mit den gezeigten Zeichenflächen
npx dezaign deliver ui documents  # schickt Bereiche (ui, architecture, documents oder all); pull ui holt sie zurück
npx dezaign status                # Änderungen noch nicht im Backlog, offene Kommentare, zu übertragende Entscheidungen
npx dezaign comments              # die offenen Review-Kommentare (check, anchor, clean)
npx dezaign migrate               # ein Design aus einer älteren Version: bringt es auf den neuesten Stand
npx dezaign skills                # die Skills und der Review-Agent, erneut (nach einem Update)
```

Liegt das Design in einem anderen Ordner als `design/`, verwenden Sie die von `init` hinzugefügten Skripte oder `npx dezaign --content <folder> <command>`.

## Der Ordner

| Wo | Was |
|---|---|
| `design/` | **Ihr Design**: `design.json` (das Register), `ui/` (`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/` und Ihre Bereiche), `architecture/` (Diagramme, Formen, Dokumente), `documents/`, `comments.json`; die Ordner `screenshots/` werden erzeugt, nie committet |
| `node_modules/dezaign-toolkit/` | das Toolkit: das Board, die Editoren und Bildschirme, die Laufzeit (Werkzeugleiste, Modi Bearbeiten, Messen und Kommentieren), die Werkzeuge (Node; Abhängigkeiten `playwright-core` und `typescript`); nie in Ihr Repository oder die Anwendung kopiert |
| `.agents/`, `.claude/`, `.codex/` | die Skills und der Review-Agent, für Ihre Agenten-Werkzeuge |

**Teilen Sie ein Design**, indem Sie `design/` kopieren.

## Einen Fehler melden, eine Verbesserung wünschen

Funktioniert etwas im Toolkit nicht, oder fehlt Ihnen etwas? Öffnen Sie ein Issue im [Repository](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose): **Bug report** oder **Improvement**. Prüfen Sie zuerst, ob es schon existiert, und fügen Sie nie private Inhalte ein (einen Kunden, einen vertraulichen Bildschirm, einen Token): ein kleines Beispiel genügt.

Agenten tun das auch: Findet ein Agent, der mit Ihnen arbeitet, ein Problem, das nur ein Update des Toolkits beheben kann, schreibt er das Issue, zeigt es Ihnen und öffnet es, sobald Sie zustimmen (Skill `design-toolkit`, „When the toolkit itself is at fault").

## Lizenz

[MIT](../../LICENSE) © 2026 Arnold Atse
