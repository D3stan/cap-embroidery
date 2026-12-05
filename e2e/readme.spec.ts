import { test, expect } from '@playwright/test';

test.setTimeout(90_000);

// `npm run screenshots` regenerates the README images; normal runs skip @readme (see playwright.config.ts).
const FILES = ['phone-light', 'desktop-dark'];

test('README screenshot @readme', async ({ page }, info) => {
  const name = info.project.name;
  test.skip(!FILES.includes(name), 'only phone-light and desktop-dark are published');
  await page.goto('/');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.stage .pill[data-kind]').first()).not.toHaveAttribute('data-kind', 'checking', { timeout: 15_000 });
  await page.waitForTimeout(2000); // let the camera and model settle
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
});
