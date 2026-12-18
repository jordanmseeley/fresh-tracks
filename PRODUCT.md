# Product brief: Fresh Tracks

This file is the contract between the product owner and the agents that work on
this repo (interviewer, builder, reviewer). Keep it short and current.

## What it is
A web toy. You fill in about ten blanks without knowing what they're for
(adjectives, a body part, an animal, a friend's name...). Then a hand-painted ski
mountain appears, and every run on it is named with your words. You can reroll or
edit a name, share a link that rebuilds your exact mountain, or download it as a
poster.

## Who it's for
Someone who clicks a link, often on a phone, and gives it two or three minutes.
They should be laughing at a finished map in under 90 seconds.

## What good looks like
- It reads as a painted trail map at a glance: oblique panorama, light and shadow
  on the ridges, evergreens, snowfields above the tree line, runs coloured by
  difficulty, lifts and a base village.
- The reveal is the punchline. Names are funny because they're the visitor's words.
- Works on a phone first. Nothing to sign up for. No loading spinners worth noticing.
- The page is only the game. Pristine.

## Style: an homage, not a copy
Hand-painted trail maps are a craft tradition. We honour it without imitating any
one painter:
- Fictional mountains only. No real resorts, terrain or trail names; never trace a real map.
- Use only the genre's shared conventions: the oblique panoramic view, painted ridge
  shading, stamped evergreens, difficulty symbols, lift lines.
- Our own palette and a slightly storybook finish, not photo-realism.
- Never use a painter's name, or the name of any trademarked word game, in the
  product, its copy or its marketing.

## Content
- Built-in name templates stay clean (PG). The cheek comes from the visitor's words.
- Visitors' words are not moderated except for a blocklist of hate speech and slurs,
  which are swapped for a harmless word. Crude humour is fine; hate is not.

## Non-goals
- No accounts, backend, database, analytics, tracking or cookies.
- No footer, credits or "how this was built" on the page; that lives in the README.
- No AI image model in milestone 1. The renderer is kept separate from the model so
  one can be tried later.

## How to run and test
- `npm ci`, then `npm run dev` for a local server.
- `npm test`: type check plus unit tests (Vitest).
- `npm run visual`: golden-seed screenshots (Playwright). Baselines are Linux-only;
  regenerate them on CI's OS with `npm run visual:update` (the builder runs on Linux).

## Rules for agents
- Work only from an issue with an approved plan (the `approved` label).
- One issue per PR; stay inside the plan. Put anything extra in the PR under "Not done".
- `src/model/` is pure: no DOM, no canvas. Neither it nor `src/render/` may call
  `Math.random`; use `createRng` with a seed derived from the mountain seed.
  The same seed and words must always give the same map.
- Don't edit `test/visual/seeds.ts` or the Playwright config in a feature PR.
- Don't add runtime dependencies without saying why in the plan.
- Never push to `main`, or change workflows, secrets or branch protection.

## Autonomy
- Every plan needs owner approval (`approved` label). At most two builder PRs open at once.
- Builder PRs merge themselves when CI passes and the reviewer says "Ready to merge".
- Any PR that changes golden-seed screenshots is labeled `visual` and waits for the
  owner. The owner can add `hold` to stop any auto-merge.

## Interviews
- After milestone 1 ships, then at most once a day after the owner has played it.
- Research notes live in `research/` as `YYYY-MM-DD.md`.
- Findings become issues using the "Interview finding" template, linked to their note.
