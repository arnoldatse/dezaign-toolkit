---
id: DC-000
title: Short title of the design change
date: YYYY-MM-DD
status: in-progress
design: draft
backlog: not-synced
ticket: none
syncedOn: none
---

<!--
One file per design work (a page, a component, a redesign), named changes/DC-<nnn>-<kebab-title>.md.
Front matter, read by npm run status and npm run check:
  status   in-progress (being designed) | done (the design session is over)
  design   draft | review | validated (the owner's OK on what this change shows)
  backlog  not-synced | synced (the ticket has every detail of this file)
  ticket   none | <ticket id> (created) | <ticket id> (updated)
  syncedOn none | YYYY-MM-DD (the date of the last ticket update)
A change edited after its sync goes back to backlog: not-synced, and the ticket is updated again.
-->

## Why

What the owner wants and why, in their words (the reasons they gave during the session).

## What changed

| Item | Change | Before → after |
|---|---|---|
| `pages/<id>` | new page / new state / new section | … |
| `components/<id>` | new variant … | … |
| `tokens` | `--token-name` added | value |
| `i18n` | keys added or changed | `key`: text |

### Differences with the current application

Only when the design describes an application that already exists (skill design-prototyping, "Designing an existing application"); otherwise delete this subsection.

| Where (page, state, width) | The application today | The design | Why |
|---|---|---|---|

## Visual impact

What the user sees differently: layout, colors, typography, spacing, states, responsive behavior.

## Functional impact

What the application must do for this design: data it shows, actions, rules, states to reach (empty, error, loading), navigation. Open questions for the specification.

## Decisions

D-0xx (see `DECISIONS.md`), one line each.

## For the development session

- Design pages: `design/pages/<id>/` (spec in `page.md`), components: `design/components/<id>/`.
- Screenshots to compare with (not committed: generate them with `npm run shoot -- pages/<id>` in `design/`): `design/content/ui/screenshots/pages/<id>/<state>.<lang>.<viewport>.png`, measure shots `measure-*`.
- Spec sections: `design/spec/` `[spec.spacing]`, …
- Tokens to add to the application: …
- Texts to add or change: keys …
- Order of work, traps, what must not change.

## Ticket

The text put in the backlog (the project's language), short: the goal, the visual and functional impact, the pointers above, the acceptance criteria (the screen matches the screenshots of each state, language and viewport).
