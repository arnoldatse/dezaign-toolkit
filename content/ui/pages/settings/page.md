# Page: settings

Status: draft · Route in the app: `/settings` (to decide) · Screenshots: `screenshots/pages/settings/`

## Purpose
The user's preferences (example page of the starter kit: replace it).

## Layout (top to bottom)
| Section (marker in index.html) | Content | Components |
|---|---|---|
| `[settings.header]` | Title | none |
| `[settings.language]` | The language card, a link back home | `button` |

## States
| State | What changes |
|---|---|
| `default` | The only state |

## Interactions and navigation
- The card's button goes back to `home`.

## Texts
Keys `settings.*`.

## For the tickets
- Data: none yet.

## How the design builds it
- The page is only a title and a `card` (utility of `styles/base.css`); the button is a link styled as a button (`ds-button` with `href`), because it navigates.

## Implementing it
Target: web, React 19 with CSS Modules and react-i18next. Guidance, not orders: the project's own front-end rules win.
- The button back home: the router's link with the button's look, not a `<button>` with an `onClick` that navigates (it must open in a new tab and be announced as a link).

## Decisions
- (none yet)
