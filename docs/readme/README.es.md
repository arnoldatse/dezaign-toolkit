[English](../../README.md) · [Français](README.fr.md) · **Español** · [Português](README.pt.md) · [Deutsch](README.de.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

Diseña las pantallas de tu aplicación **en su propio repositorio**, como páginas sencillas de HTML, CSS y TypeScript (o JavaScript), con **cualquier agente de programación**, y entrégalas a desarrollo en una forma optimizada para que incluso un modelo modesto pueda implementarlas, reduciendo al mínimo los errores de implementación y las diferencias con el diseño.

## Diseñar todo el proyecto, no solo sus pantallas

Preparar un proyecto o una funcionalidad es trabajo de diseño, en tres niveles. Dezaign Toolkit cubre los tres, en un solo lugar:

- **Diseño funcional**: qué hace cada funcionalidad, sus reglas, sus preguntas abiertas, el plan de trabajo, en documentos Markdown (**Documents**).
- **Diseño de arquitectura**: el sistema dibujado en diagramas, con los documentos de arquitectura que lo explican (**Architecture**).
- **Diseño de la UI**: primero los wireframes, luego las pantallas reales, vivas, con sus estados, tokens y textos (**Wireframes**, el **board**).

Estos documentos son la documentación del diseño, así que viven con él. Un documento de funcionalidad muestra su wireframe y sus páginas en vivo; un documento de arquitectura muestra sus diagramas. Cuando los agentes escriben especificaciones de funcionalidades, planes o documentos de arquitectura, los guardan en el toolkit, donde usted los lee, los comenta y los edita como cualquier otra parte del diseño. Si su proyecto ya guarda sus documentos en otro sitio (una carpeta `docs/`, una wiki, Notion…), los agentes siguen su forma de trabajar en lugar de imponer la suya.

## Por qué existe este toolkit

Los proveedores de agentes ya ofrecen sus propias herramientas de diseño: Claude tiene sus artefactos de diseño y otros asistentes tienen los suyos. Son agradables, pero **el diseño queda entonces dentro de un único proveedor**. El día que quieras trabajar con otro modelo (Codex de OpenAI, Antigravity de Google, un modelo local…), tu diseño se queda atrás o hay que rehacerlo.

Dezaign Toolkit mantiene el diseño donde está el código, en una carpeta `design/` del repositorio, hecha de archivos que cualquier agente y cualquier persona pueden leer:

- **Sin dependencia de proveedor**: páginas web sencillas, sin framework, sin build (el servidor local compila el TypeScript), sin cuenta. Cualquier agente que lea y escriba archivos puede diseñar con él; cualquiera puede abrirlo en un navegador.
- **Pensado para implementarse**: cada página incluye una especificación breve (`page.md`), marcadores de sección en su marcado, design tokens en lugar de valores sueltos, cada texto detrás de una clave, capturas de pantalla de cada estado, idioma y viewport, y capturas de medidas con los espaciados exactos. Una sesión de desarrollo lee unos pocos archivos e imágenes y reconstruye la pantalla en el framework de la aplicación sin adivinar nada, incluso con un modelo menos capaz.
- **Barato de cambiar**: un color es un token, un texto es una clave, una pieza usada en diez páginas es un componente.
- **No se pierde nada**: cada decisión del responsable del diseño queda escrita con su motivo, y cada cambio de diseño se lleva a tu backlog como un ticket.

## Cuándo usarlo

Pedirle a un agente que corrija una maquetación o pruebe otra versión de una pantalla es rápido en un proyecto pequeño. En uno grande no: un cambio de pantalla pasa por todo tu flujo de desarrollo (reglas, revisiones, pruebas) y a menudo llega también al back-end y a la base de datos. Iterar sobre una pantalla ahí es lento, y cada ronda de correcciones en el código real puede provocar efectos secundarios que llegan lejos.

Dezaign Toolkit saca esa iteración del código. Trabajas con tu agente solo en el front-end, en `design/`, tantas veces como haga falta: rápido y sin riesgo para la aplicación. Cuando las pantallas están bien, tus agentes las implementan de una vez, a partir de un diseño hecho para reducir al mínimo los errores de implementación, y pasas al desarrollo con confianza.

También sirve para probar una idea de producto, prototiparla y presentar prototipos clicables antes de construir nada.

## Qué obtienes

- **El tablero** (`npm run serve`, luego http://localhost:4300/): todas las páginas y componentes, en vivo, en un único lienzo.
- **Wireframes**: esboza la pantalla que quieres antes de cualquier diseño, con bloques simples o a mano alzada (un trazo que parece un rectángulo, una línea o un círculo pasa a ser un elemento estructurado, el resto queda como dibujo), y di qué es cada parte en una nota. Un agente lo lee en JSON o como imagen y hace el diseño real.
- **Arquitectura**: diagramas del sistema con formas simples (servicios, bases de datos, nubes, servidores, usuarios, colas, zonas…), cada forma un archivo SVG que un agente puede ampliar; los agentes leen un diagrama en palabras (`npx dezaign diagrams <id>`).
- **Documentos**: los documentos Markdown del proyecto (funcionalidades, planes, arquitectura) leídos y editados en el toolkit, con diagramas, wireframes y páginas mostrados en vivo dentro; cualquier lector Markdown muestra sus imágenes.
- **Carpetas y roles**: todo se ordena en carpetas (web, móvil, back-end…); cada persona solo ve las partes que usa su rol.
- **Entrega**: cuando el diseño tiene su propio repositorio, `npx dezaign deliver` lo envía al repositorio de los desarrolladores como pull request, sin sobrescribir un cambio hecho de su lado.
- **Páginas vivas**: botones, menús, diálogos, formularios, filtros y navegación funcionan con datos de ejemplo, así que pruebas la experiencia, no una imagen de ella. Cada estado de una pantalla (vacío, error, cargando…) es también un estado fijo para las capturas.
- **El marco**: una página dentro de un teléfono, una tableta, una ventana de escritorio o un navegador, redimensionable, con puntos de corte desde 375 px hasta 4K. El ancho y el alto se escriben, o se ajustan con las flechas de su campo o el teclado (↑ ↓ 1 px, Mayús 10 px, Re Pág / Av Pág 100 px).
- **Modo edición**: cambia el estilo de un elemento con los design tokens y guárdalo en su hoja de estilos, sin pedírselo a un agente. También sus textos, en cada idioma del diseño: cada texto es una clave, así que el cambio llega a todos los lugares que usan la clave, y un texto compartido fuera de la página pide confirmación antes.
- **Temas**: ver, editar y copiar los tokens, previsualizar un tema en todas partes, elegir el tema de la aplicación.
- **Comentarios de revisión**: fija un comentario en cualquier elemento; un agente lo corrige y lo marca como *resuelto* (*resolved*); solo tú lo marcas como *hecho* (*done*).
- **Modo medida**, **la especificación del diseño**, **capturas de pantalla** de cada escenario y **comprobaciones** (`npx dezaign check`: archivos, textos en todos los idiomas, solo tokens).
- El propio toolkit habla inglés, francés, español, portugués, alemán, chino, japonés y coreano (sus preferencias, o el menú Vista de la barra de herramientas); oscuro por defecto, o claro.
- **La barra de herramientas** en cada página: la página y su estado, los modos Vista previa, Editar, Medir y Comentar (teclas P, E, M, C), el marco, los comentarios de la página, un menú Vista; se pliega en un botón redondo que puedes arrastrar a cualquier lugar de la ventana, como la barra por su asa.

## Véalo

Capturas del toolkit trabajando sobre su diseño de ejemplo (hechas con `node scripts/readme-images.mts`). La aplicación de dentro es un ejemplo.

**El tablero**: cada página y componente, en vivo, con su estado y sus comentarios abiertos; arrastre para moverse, rueda para hacer zoom.

![El tablero](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.es.png)

**Una página del diseño** con la barra de herramientas flotante: la página y su estado, los modos Vista previa, Editar, Medir, Comentar, el marco, los comentarios, el menú Vista.

![Una página del diseño con la barra de herramientas flotante](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.es.png)

**El modo Editar**: las capas a la izquierda, el inspector a la derecha con la clase y el archivo donde va el cambio; la barra cuenta los cambios sin guardar y los guarda.

![El modo Editar](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.es.png)

**El modo Medir**: las cajas del elemento fijado y sus valores, cada uno con su token.

![El modo Medir](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.es.png)

**El modo Comentar**: haga clic en un elemento y escriba; los comentarios de la página a la derecha.

![El modo Comentar](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.es.png)

**El marco**: la página en un teléfono, una tableta, una ventana o un navegador, en cualquier punto de corte.

![El marco](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.es.png)

**Los temas**: cada token con su valor, una vista previa en vivo, copiar un tema, elegir el de la aplicación.

![Los temas](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.es.png)

**Los comentarios**: primero los que esperan su revisión, agrupados por página, con el historial de cada uno.

![Los comentarios](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.es.png)

**Wireframes**: esboce una pantalla con bloques o a mano alzada y anote qué es cada parte; un agente construye a partir de ella el diseño real.

![Wireframes](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.es.png)

**Arquitectura**: el sistema como diagrama de formas simples, con sus documentos de arquitectura; un agente lo lee en palabras.

![Arquitectura](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.es.png)

**Documentos**: funcionalidades y planes en Markdown, editados en la propia página, con wireframes, diagramas y páginas vivas dentro.

![Documentos](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.es.png)

## Las skills y el agente

El repositorio incluye lo que tu agente necesita, en `.agents/` (la carpeta del estándar [Agent Skills](https://agentskills.io)):

| Elemento | Qué le enseña al agente |
|---|---|
| `.agents/skills/design-toolkit` | cómo funciona el toolkit: sus carpetas, `design.json`, componentes, páginas y estados, páginas vivas, textos, el runtime, el tablero, el marco, el modo edición, los temas, los comentarios, la especificación y los comandos |
| `.agents/skills/design-prototyping` | cómo diseñar contigo: la sesión de diseño desde el brief hasta la validación, tus decisiones en `DECISIONS.md`, un archivo de cambios por cada trabajo de diseño, la revisión antes de que veas nada, **la entrega a tu backlog** (un ticket creado o actualizado en la herramienta donde se definen y organizan tus tareas de desarrollo: GitHub Issues, Jira, Linear, Notion, Trello… la que tengan conectada tus agentes) y cómo una sesión de desarrollo implementa una pantalla validada |
| `.agents/agents/design-guardian.md` | un revisor de solo lectura que se lanza después de cada petición de diseño: ¿es lo que pediste?, ¿se ve bien en cada viewport e idioma?, ¿cada cambio está hecho en el nivel adecuado?, ¿puede implementarlo un desarrollador? |

## Instalación

Requisitos: git, Node.js 26 o posterior, y Chrome o Edge para las capturas de pantalla (no se descarga nada). TypeScript viene con el toolkit.

1. **Instálelo** en la raíz del repositorio de su proyecto:

   ```sh
   npx dezaign-toolkit init
   ```

   Crea `design/`, su diseño y nada más: el toolkit en sí (su servidor, pantallas y herramientas) queda en `node_modules`. Añade los scripts (`npm run design`, `npm run design:check`… en su `package.json`; para un proyecto que no es JavaScript, como Flutter, Python o Go, un `design/package.json` propio, ejecutado desde `design/`), las líneas del `.gitignore`, las skills y el agente de revisión para sus herramientas de agentes, y una breve nota en `AGENTS.md` / `CLAUDE.md`. Nunca sobrescribe nada y no hace commit. Opciones: `--empty` (sin páginas de ejemplo), `--yes` (sin preguntas), `npx dezaign help`.

2. **Describe tu aplicación** en `design/design.json`: su nombre, el responsable del diseño `owner` (tu nombre), su plataforma, sus idiomas (primero el predeterminado), sus viewports y puntos de corte. Pon tu identidad visual en `design/ui/tokens/tokens.css`. Indica en `target` cómo está hecho el front-end de tu aplicación (por ejemplo `Flutter 3`, `Angular 20`, `SwiftUI`): cada página y componente explica entonces cómo construirlo en esa tecnología, sin imponerse a tus propias reglas.

3. **Las skills y el agente de revisión** los instala `init`, donde cada herramienta los lee: `.agents/skills/` (Codex y las herramientas de la convención `.agents/`), `.claude/skills/` y `.claude/agents/` (Claude Code), `.codex/agents/` (Codex, en su formato TOML). Otras herramientas: `npx dezaign skills --agents claude,codex`, o cópielos desde `.agents/`. Las herramientas cambian: compruebe las carpetas exactas en la documentación de la suya.

   **Elige el modelo del agente de revisión**: el archivo del agente no nombra ninguno, para que el toolkit no dependa de ningún proveedor. Dale un modelo con buen razonamiento, porque guía sesiones de diseño que pueden usar modelos buenos programando pero que anticipan menos. Mínimo en el momento de escribir esto (diciembre de 2026): Claude Opus 5.5, Gemini 4 Neon, GPT-6.2 Sol; con otro proveedor, su modelo del mismo nivel. Un modelo más capaz también sirve si es el que usas habitualmente (detalles: skill `design-prototyping`, "Setting up").

4. **Avisa a tus agentes** en el archivo de instrucciones del repositorio (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`…):

   ```md
   ## Design
   El diseño está en `design/` (Dezaign Toolkit): lee las skills `design-toolkit` y `design-prototyping`
   antes de cualquier trabajo de diseño y antes de implementar una pantalla. Responsable del diseño: <tu nombre>.
   Backlog: <la herramienta y el proyecto donde viven las tareas de desarrollo>; los tickets de diseño van a <columna o estado>, escritos en <idioma>.
   Memoria compartida: <dónde se copian las decisiones de diseño, o "ninguna">.
   ```

5. Abre una nueva sesión de agente (las skills y los agentes suelen leerse al inicio) y pídele que diseñe tu primera pantalla. Borra las páginas de ejemplo (`home`, `settings`) cuando tengas las tuyas. Si tu repositorio ya tiene una aplicación, el setup propone diseñarla primero en `design/`: a partir de tu código y tus documentos (en el repositorio o en las herramientas que usan tus agentes: Notion, Jira, Trello…), de forma limpia, con sus errores visuales corregidos en lugar de copiados, para que cada cambio posterior parta de una base sólida.

**¿El diseño en su propio repositorio?** Pon `"delivery": { "repository": "<el repositorio de los desarrolladores>" }` en `design.json` y luego `npx dezaign deliver ui` (skill `design-toolkit`, "Delivering the design").

**Actualice** con `npm install --save-dev dezaign-toolkit@latest` (en la carpeta del `package.json` que tiene el toolkit: `design/` en un proyecto que no es JavaScript), luego `npx dezaign migrate` (un diseño hecho con una versión anterior) y `npx dezaign skills` (las nuevas skills): su diseño no se toca. **¿Ya clonó el toolkit en `design/`?** `npx dezaign-toolkit adopt` lo convierte en esta instalación (conserva su diseño y quita la copia del toolkit). **El toolkit se usa con npm** (o `npx dezaign-toolkit adopt`): una copia de este repositorio solo sirve para desarrollar el toolkit, con `npm ci` y después `npm run serve` (su diseño de ejemplo está en `content/`). **Un diseño en JavaScript y JSON sigue funcionando** (`migrate` convierte sus textos a TypeScript). Si su proyecto tiene su propio `tsconfig.json`, excluya `design/` en él (y su carpeta de salida, como `dist`, si aún no tiene `exclude`); y `/lib/dom.js` es ahora del toolkit: un `design/ui/lib/dom.js` suyo ya no se sirve.

## Comandos del día a día

Desde cualquier lugar del repositorio (o con los scripts `npm run design`, `npm run design:check`…):

```sh
npx dezaign serve                 # http://localhost:4300/ : el board, la barra de herramientas en cada página
npx dezaign serve --port 4400     # otro puerto (o -p 4400, o PORT=4400)
npx dezaign check                 # archivos, registros, textos en cada idioma, solo tokens
npx dezaign shoot                 # capturas de cada escenario, idioma y viewport, en design/*/screenshots/
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # los wireframes del responsable; <id> uno en orden de lectura
npx dezaign diagrams              # los diagramas de arquitectura; <id> uno en palabras, shapes las formas
npx dezaign documents             # los documentos Markdown, con los lienzos que muestran
npx dezaign deliver ui documents  # envía partes (ui, architecture, documents, o all); pull ui las trae
npx dezaign status                # cambios aún no en el backlog, comentarios abiertos, decisiones por llevar
npx dezaign comments              # los comentarios de revisión abiertos (check, anchor, clean)
npx dezaign migrate               # un diseño hecho con una versión anterior: lo actualiza
npx dezaign skills                # las skills y el agente de revisión, de nuevo (tras una actualización)
```

Si el diseño está en otra carpeta que `design/`, use los scripts que añadió `init` o `npx dezaign --content <folder> <command>`.

## La carpeta

| Dónde | Qué |
|---|---|
| `design/` | **su diseño**: `design.json` (el registro), `ui/` (`tokens/`, `styles/`, `components/`, `pages/`, `i18n/`, `spec/`, `DECISIONS.md`, `changes/`, `wireframes/`, y sus espacios), `architecture/` (diagramas, formas, documentos), `documents/`, `comments.json`; las carpetas `screenshots/` se generan, nunca se suben |
| `node_modules/dezaign-toolkit/` | el toolkit: el board, los editores y pantallas, el runtime (barra de herramientas, modos Edición, Medida y Comentario), las herramientas (Node; dependencias `playwright-core` y `typescript`); nunca se copia en su repositorio ni en la aplicación |
| `.agents/`, `.claude/`, `.codex/` | las skills y el agente de revisión, para sus herramientas de agentes |

**Comparta un diseño** copiando `design/`.

## Informar de un error, pedir una mejora

¿Algo del toolkit no funciona, o le falta algo? Abra una issue en el [repositorio](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose): **Bug report** o **Improvement**. Compruebe antes que no exista ya, y nunca pegue contenido privado (un cliente, una pantalla confidencial, un token): basta con un pequeño ejemplo.

Los agentes también lo hacen: cuando un agente que trabaja con usted encuentra un problema que solo una actualización del toolkit puede resolver, redacta la issue, se la muestra y la abre cuando usted está de acuerdo (skill `design-toolkit`, «When the toolkit itself is at fault»).

## Licencia

[MIT](../../LICENSE) © 2026 Arnold Atse
