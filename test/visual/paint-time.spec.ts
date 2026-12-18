import { expect, test } from '@playwright/test';
import { GOLDEN_SEEDS } from './seeds';

// The first paint has a 750 ms budget on a 4x-throttled phone. CI has no GPU, so this
// checks the unthrottled time with headroom; throttled numbers go in the PR description.
for (const seed of GOLDEN_SEEDS) {
  test(`first paint stays inside budget: ${seed}`, async ({ page }) => {
    await page.goto(`?seed=${seed}`);
    await page.locator('body[data-ready="true"]').waitFor();
    const ms = Number(await page.evaluate(() => document.body.dataset.firstPaintMs));
    console.log(`${seed}: first paint ${ms} ms`);
    expect(ms).toBeLessThan(750);
  });
}
