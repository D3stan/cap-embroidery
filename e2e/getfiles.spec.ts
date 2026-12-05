import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { test, expect } from '@playwright/test';

test('Get files: download the zip with 4-5 files', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?next');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('banner').getByRole('button', { name: 'Get files' }).click();
  const dlg = page.getByRole('dialog', { name: 'Get files for the shop' });
  await expect(dlg).toBeVisible();
  const zipBtn = dlg.getByRole('button', { name: 'Download .zip' });
  await expect(dlg.getByText('Getting your files ready…')).toBeHidden({ timeout: 30_000 });
  await expect(zipBtn).toHaveAttribute('aria-disabled', 'false');
  await expect(dlg.getByText('Main file')).toBeVisible();
  await expect(dlg.getByText('Checking…')).toBeHidden({ timeout: 30_000 }); // a late check result updates the open sheet
  await page.waitForTimeout(400); // sheet transition
  await page.screenshot({ path: `shots/getfiles-sheet-${info.project.name}.png` });

  const [d] = await Promise.all([page.waitForEvent('download'), zipBtn.click()]);
  expect(d.suggestedFilename()).toMatch(/\.zip$/);
  const z = unzipSync(new Uint8Array(readFileSync(await d.path())));
  const names = Object.keys(z);
  expect(names.length).toBeGreaterThanOrEqual(4);
  expect(names.length).toBeLessThanOrEqual(5);
  for (const s of ['-artwork.svg', '-artwork.png', '-artwork-on-black.png', '-spec.md']) expect(names.some((n) => n.endsWith(s))).toBe(true);
  expect(new TextDecoder().decode(z[names.find((n) => n.endsWith('.svg'))!])).toContain('<svg');

  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(dlg).toBeHidden();
  expect(errors).toEqual([]);
});
