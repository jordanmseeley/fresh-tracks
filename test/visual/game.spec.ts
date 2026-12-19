import { expect, test } from '@playwright/test';

test('ten answers reveal eight named runs, with editing and replay', async ({ page }) => {
  await page.goto('./');
  await page.locator('#start').click();
  const input = page.locator('#answer');
  const next = page.locator('#next');
  await expect(next).toBeDisabled();
  const answers = ['Sleepy', 'Knee', 'Gecko', 'Claire', 'Zap', 'Floppy', 'Running', 'Pasta', 'Whoa', '37'];
  for (const answer of answers) {
    await input.fill(answer);
    await next.click();
  }
  const map = page.locator('canvas');
  await expect(map).toBeVisible();
  await page.locator('#list').click();
  await expect(page.locator('li')).toHaveCount(8);
  for (const answer of answers) await expect(page.locator('ul')).toContainText(answer);
  await page.locator('#close').click();
  await page.locator('#edit').click();
  await page.locator('#choices button').first().click();
  await expect(input).toHaveValue('Sleepy');
  await input.fill('Fancy');
  await next.click();
  await expect(map).toHaveAccessibleName(/Fancy Gecko/);
  await page.locator('#again').click();
  await expect(input).toHaveValue('');
});
