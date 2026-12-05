import { test, expect } from '@playwright/test';

test('legacy page loads, canvas present, check result shown', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByText(/Embroidery check: (pass|fail)/)).toBeVisible();
  await page.screenshot({ path: `shots/smoke-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
