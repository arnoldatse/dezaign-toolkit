# Page: home

Status: draft · Route in the app: `/` (to decide) · Screenshots: `screenshots/pages/home/`

## Purpose
The first page after sign-in: the list of the user's items, or how to start when there is none.

## Layout (top to bottom)
| Section (marker in index.html) | Content | Components |
|---|---|---|
| `[home.header]` | Title, the "Add" primary action | `button` |
| `[home.list]` | The number of items, then one row per item | none |
| `[home.empty]` | Shown instead of the list when there is no item | `button` (link to settings) |

Inside `app-shell` (`current="home"`).

## States
| State (`?state=`) | What changes |
|---|---|
| `default` | The list of items |
| `empty` | The empty card replaces the list |

## Interactions and navigation
- "Add": opens the creation form (not designed yet). **Live** (`page.ts`, loaded as `page.js`): in the design, "Add" adds an item at the end of the list and the count follows; nothing is stored.
- The empty card's button goes to `settings`.

## Texts
Keys `home.*` and `nav.*` in `i18n/keys.ts`, their texts in `i18n/<lang>.ts`. `home.list.count` is counted (`.one` / `.other`).

## Responsive
Mobile: the header wraps, the button goes under the title. Desktop: the sidebar of `app-shell`.

## For the tickets
- Data: the list of items (name), their number.
- Rules seen in the design: an empty list shows the empty card, never an empty frame.
- Open questions: the order of the items; paging beyond 50 items.

## How the design builds it
- `[home.header]`: one flex row, title left, button right (`justify-content: space-between`), with `flex-wrap: wrap`: when both no longer fit, the button goes under the title instead of squeezing it. The title never truncates.
- `[home.list]` and `[home.empty]` are two sections of the same place, one shown per state (`data-show-in`): never both, never an empty card.
- The count above the list is a counted text (`home.list.count.one` / `.other`), not a number glued to a word.
- Rows are separated by a border under each one except the last (`:last-child`), so the card has no line at its bottom.

## Implementing it
Target: web, React 19 with CSS Modules and react-i18next. Guidance, not orders: the project's own front-end rules win.
- Header: a flex container that wraps; keep the wrap (a fixed row breaks on long titles in French).
- List or empty: one conditional render on the list's length (`items.length ? <List/> : <Empty/>`), not two independent flags that can both be true.
- Count: `t('home.list.count', { count })` with the plural keys `_one` / `_other` of i18next, mapped from `.one` / `.other`.
- Last row: `:last-child` in the CSS Module, not an `index === last` prop.

## Decisions
- (none yet)
