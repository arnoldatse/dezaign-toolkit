# Architecture overview (example)

Example architecture document of the starter kit. Replace it with yours.

![Diagram: System overview (example)](../diagrams/overview.svg "dezaign:diagram/overview")

## Decisions

1. **One API** is the only entry point for the web and mobile apps.
2. Card data goes straight to the **payment provider**: it never reaches our servers.
3. Slow work goes through **events** to a worker.
