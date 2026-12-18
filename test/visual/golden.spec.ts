import { expect, test } from '@playwright/test';
import { GOLDEN_SEEDS } from './seeds';

for (const seed of GOLDEN_SEEDS) {
  test(`golden seed: ${seed}`, async ({ page }) => {
    await page.goto(`?seed=${seed}`);
    await page.locator('body[data-ready="true"]').waitFor();
    await expect(page).toHaveScreenshot(`${seed}.png`);
  });
}
