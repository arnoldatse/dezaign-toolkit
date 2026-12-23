# Component: button

Status: draft · Screenshots: `screenshots/components/button/`

## Purpose
The action button. One primary action per screen area; ghost for secondary actions; danger for destructive ones.

## Usage
```html
<ds-button variant="primary" label="common.save"></ds-button>
<ds-button variant="ghost" label="common.cancel" href="/pages/home/"></ds-button>
```

| Attribute | Values | Default | Meaning |
|---|---|---|---|
| `variant` | `primary`, `ghost`, `danger` | `primary` | Visual weight |
| `label` | a text key | (required) | The visible text |
| `href` | a page path | none | Renders a link that looks like a button (navigation) |

## Rendered markup (what the application reproduces)
```html
<button type="button" class="button button--primary"><span>Save</span></button>
```

## Tokens
Component tokens `--button-bg`, `--button-bg-hover`, `--button-fg`, `--button-border`; reads `--color-accent`, `--color-accent-hover`, `--color-on-accent`, `--color-danger`, `--radius-sm`, `--touch-target-min`, `--space-md`, `--duration-fast`.

## States
Hover: `--button-bg-hover`. Focus: the global focus ring. Disabled: not designed yet.

## Accessibility
Height at least `--touch-target-min`. A button that only navigates is a link (`href`).

## How the design builds it
- Variants only change four component tokens (`--button-bg`, `--button-bg-hover`, `--button-fg`, `--button-border`) set by a modifier class; the rules of `.button` never change. A new variant is four token values, nothing else.
- `inline-flex` with centred content and `min-height: var(--touch-target-min)`: the height is a minimum, so a label that wraps grows the button instead of overflowing it.
- With `href` it renders an `<a>` with the same classes: same look, link semantics.

## Implementing it
Target: web, React 19 with CSS Modules and react-i18next. Guidance, not orders: the project's own front-end rules win.
- One `Button` component with a `variant` prop mapped to a modifier class; keep the variants as token values (CSS custom properties) so a theme changes them in one place.
- `href` given: render the router's link with the same classes, not a `<button>`.
- Keep `min-height`, never a fixed `height`.

## Decisions
- (none yet)
