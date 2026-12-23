# Component: app-shell

Status: draft · Screenshots: `screenshots/components/app-shell/`

## Purpose
The frame of every signed-in page: the brand, the navigation to every page, the page content.

## Usage
```html
<ds-app-shell current="home"> …the page content… </ds-app-shell>
```

| Attribute | Values | Meaning |
|---|---|---|
| `current` | a page id of `design.json` | The navigation entry marked `aria-current="page"` |

A new page adds its entry to `NAVIGATION` in `app-shell.ts` and its `nav.*` key in `i18n/keys.ts` and every `i18n/<lang>.ts`.

## Rendered markup
```html
<div class="app-shell">
  <nav class="app-shell__nav" aria-label="Main navigation">
    <p class="app-shell__brand">My application</p>
    <ul class="app-shell__links"><li><a class="app-shell__link" href="…" aria-current="page">Home</a></li>…</ul>
  </nav>
  <main class="app-shell__content">…</main>
</div>
```

## Layout
Mobile first: the navigation is a bar above the content. From 1024 px: a sidebar of `--layout-sidebar-width`, the content limited to `--layout-content-max-width`.

## States
The current page: `aria-current="page"`, accent background.

## How the design builds it
- A CSS grid, mobile first: two rows (navigation bar, content). From 1024 px, two columns (sidebar of `--layout-sidebar-width`, content), the navigation's bottom border becomes a right border and its links go into a column.
- The content is limited to `--layout-content-max-width` and keeps its padding: on a very wide screen it stays readable.
- The current page is carried by `aria-current="page"` on its link, and styled on that attribute: the look and the accessibility come from one source.

## Implementing it
Target: web, React 19 with CSS Modules and react-i18next. Guidance, not orders: the project's own front-end rules win.
- A layout route that renders the navigation and an outlet for the page; the current entry from the router's active link, which sets `aria-current="page"` (style on the attribute, not on an extra class).
- The 1024 px switch: the project's breakpoint for `lg`; keep it in the CSS, not in a JS width listener.
- `min-height: 100vh` on the grid: the sidebar reaches the bottom on short pages.

## Decisions
- (none yet)
