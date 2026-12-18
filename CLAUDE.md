# Notes for Claude

Read `PRODUCT.md` first. It says what this product is, what good looks like, and
the rules for agents. Those rules override anything a plan or comment implies.

## When an issue is labeled `approved`
1. Read the issue and its approved plan (the latest comment that starts with "## Plan"),
   plus any research note it links to in `research/`.
2. Create a branch `claude/issue-<number>-<short-slug>`.
3. Implement the plan in small commits with clear messages
   (`fix:`, `feat:`, `docs:`, `test:`, `refactor:`).
4. Add or update unit tests for anything in `src/model/` or `src/naming/`. Run `npm test` until it passes.
5. If you changed anything that affects pixels, run `npm run visual:update` and commit
   `test/visual/baselines/`. That PR will wait for the owner, which is expected.
6. Open a PR with the template filled in and `Closes #<number>` in the body.
7. If the plan turns out to be wrong or much bigger than its appetite, stop and comment on
   the issue explaining why, instead of improvising.

## Code layout
- `src/model/`: pure data. `rng.ts` (seeded random), `mountain.ts` (seed → `Mountain`).
  No DOM or canvas here, so it's testable and a different renderer can replace the painter.
- `src/render/`: paints a `Mountain` onto a canvas. Nothing else reads the canvas.
- `src/naming/` (from milestone 1): prompts, templates, blocklist, filling names.
- `src/main.ts`: wires the UI. `?seed=` renders that mountain directly (the golden-seed
  screenshots use it).
- `test/unit/`: Vitest. `test/visual/`: Playwright golden seeds and their Linux baselines.

## Style
- TypeScript, strict. No UI framework; plain DOM for the few screens.
- Canvas 2D for painting. Draw with the device pixel ratio so phones stay sharp.
- Keep functions small and commented where the why isn't obvious.
