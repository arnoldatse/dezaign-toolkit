# Design decisions

Every decision about the design, with its reason: the ones the design owner gives (in their words, their "why"), and the ones a session takes and the owner accepts. Read it before any design work; never contradict a decision without a new one that replaces it.

One entry per decision, newest first, numbered `D-001`, `D-002`… (never renumbered). Format (read by `npm run status` and `npm run check`):

```
## D-002 · Short title of the decision
- Date: YYYY-MM-DD · Given by: owner | session (accepted by the owner) · Change: DC-001
- Decision: what is decided, precisely (tokens, sizes, behavior).
- Why: the reason, in the owner's words when they gave one.
- Applies to: pages/<id>, components/<id>, spec, tokens (or "all")
- Replaces: D-00x (or none)
- Memory: not synced | synced YYYY-MM-DD | not used
```

"Memory" says whether the decision is copied into the project's shared memory (a wiki or knowledge base the project names in its agent instructions): `not synced` until a session copies it, `not used` when the project keeps no shared memory (this file is then the record).

No decision yet.
