import { test, expect } from '@playwright/test';

test('legacy page loads, canvas present, check result shown', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))).toBe(true);
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByText(/Embroidery check: (pass|fail)/)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `shots/smoke-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
