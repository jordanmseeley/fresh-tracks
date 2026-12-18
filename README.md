# Fresh Tracks

Fill in the blanks. Get a hand-painted ski mountain with every run named after
your words.

**Play it:** https://jordanmseeley.github.io/fresh-tracks/

## How this was built

I write almost none of the code. This repo runs as a small product loop with AI
agents:

1. **Interview.** After I play it, an agent interviews me about what worked and what
   didn't, and writes a research note in [`research/`](research/).
2. **Issue and plan.** Findings become GitHub issues with a written plan. Nothing is
   built until I add the `approved` label.
3. **Builder.** A Claude agent picks up the approved issue, writes the code and tests,
   and opens a pull request.
4. **Reviewer.** A separate Claude agent reviews the PR against the plan and the rules
   in [`PRODUCT.md`](PRODUCT.md).
5. **Merge.** If the tests pass and the reviewer is satisfied, the PR merges itself
   and the site redeploys. The one exception is the art: six fixed "golden"
   mountains are screenshotted on every PR, and if any pixel changes, the PR waits
   for me to look at the before and after.

The [closed pull requests](https://github.com/jordanmseeley/fresh-tracks/pulls?q=is%3Apr+is%3Aclosed) are the build log.

## The style

Fresh Tracks is a love letter to the hand-painted ski trail maps that hang in
every base lodge, a craft tradition built by a handful of painters over decades.
The mountains here are fictional and procedurally generated. They borrow the
genre's conventions, not any painter's work.

## Running it locally

```sh
npm ci
npm run dev      # local server
npm test         # type check + unit tests
npm run visual   # golden-seed screenshots (baselines are generated on Linux)
```

MIT licensed.
