import { test, expect, type Page } from '@playwright/test';

// small Montserrat letters: x-height, thin strokes, holes, merging (4 cards), all with one-tap fixes
const FAILING = '/?next#f=montserrat&w=500&h=3.4';

const open = async (page: Page, q: string) => {
  await page.goto(q);
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible();
  await page.getByRole('tab', { name: /^Check/ }).click();
  await expect(page.locator('#panel-check')).toBeVisible();
};

test('check: failing design, fixes applied one by one and undone', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, FAILING);
  const panel = page.locator('#panel-check');
  await expect(panel.locator('.check__headline')).toHaveText("Won't stitch well yet");
  const cards = panel.locator('.fixcard');
  await expect(cards.first()).toBeVisible();
  const before = await cards.count();
  expect(before).toBeGreaterThan(0);
  await page.screenshot({ path: `test-results/check-failing-${info.project.name}.png` });

  // apply the first fix of the first card, then undo from the toast
  await page.waitForTimeout(500); // let the URL hash settle after load
  const hash0 = await page.evaluate(() => location.hash);
  await cards.first().locator('.fixcard__btn:not(.fixcard__btn--link)').first().click();
  await expect(page.locator('.toast')).toContainText(/Made|Switched|Added|Shrunk/);
  await expect.poll(() => page.evaluate(() => location.hash), { timeout: 15_000 }).not.toBe(hash0);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => page.evaluate(() => location.hash), { timeout: 15_000 }).toBe(hash0);
  await expect(panel.locator('.check__headline')).toHaveText("Won't stitch well yet");
  await expect(cards).toHaveCount(before);

  // keep fixing: always take the first fix of the first card until it passes
  for (let i = 0; i < 8 && (await panel.locator('.check__headline').textContent()) !== 'Ready to stitch'; i++) {
    const n = await cards.count();
    await cards.first().locator('.fixcard__btn:not(.fixcard__btn--link)').first().click();
    await expect.poll(async () => (await cards.count()) !== n || (await panel.locator('.check__headline').textContent()) === 'Ready to stitch', { timeout: 30_000 })
      .toBe(true);
  }
  await expect(panel.locator('.check__headline')).toHaveText('Ready to stitch');
  await expect(panel.getByRole('button', { name: 'Get files' })).toBeVisible();
  await page.screenshot({ path: `test-results/check-passing-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('check: passing design shows Get files and no badge', async ({ page }) => {
  await open(page, '/?next#h=6&f=montserrat&w=500&i=0');
  await expect(page.locator('#panel-check .check__headline')).toHaveText('Ready to stitch');
  await expect(page.locator('#panel-check .check__primary')).toBeVisible();
  await expect(page.locator('.tab__badge')).toBeHidden();
});

test('check: desktop aside shows the same card, Get files and recent designs', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'aside is wide-only');
  await open(page, FAILING);
  const aside = page.locator('.aside');
  await expect(aside.locator('.check__headline')).toHaveText("Won't stitch well yet");
  await expect(aside.getByRole('button', { name: 'Download files' })).toBeVisible();
  await aside.locator('.fixcard__btn:not(.fixcard__btn--link)').first().click();
  await expect(page.locator('.toast')).toBeVisible();
});
