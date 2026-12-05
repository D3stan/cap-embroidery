import { test, expect } from '@playwright/test';

test('page loads, WebGL and canvas present, no errors', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))).toBe(true);
  await expect(page.locator('#view canvas')).toBeVisible();
  await expect(page.locator('.shell')).toBeVisible();
  await page.screenshot({ path: `shots/smoke-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
