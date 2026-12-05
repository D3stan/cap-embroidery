import { test, expect, type Page } from '@playwright/test';

test.setTimeout(120_000); // real WebGL boot + two stitch pipelines
const settle = (page: Page) => page.waitForTimeout(600);
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `shots/compare-${name}-${project}.png` });

test('compare: wipe, side by side, ghost, divider keyboard, exit', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?next');
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible();
  const proj = info.project.name;

  await page.getByRole('banner').getByRole('button', { name: /^(My design|Weekend Club)/ }).click();
  await page.getByRole('menuitem', { name: 'Compare…' }).click();
  const sheet = page.getByRole('dialog', { name: 'Compare with…' });
  await expect(sheet).toHaveAttribute('data-open', '');
  await sheet.getByRole('button', { name: 'Duplicate this design' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);

  const modes = page.getByRole('radiogroup', { name: 'Compare mode' });
  await expect(modes).toBeVisible();
  await expect(page.locator('.cmplab--a')).toBeVisible();
  await expect(page.locator('.cmplab--b')).toHaveAttribute('aria-pressed', 'true'); // editing B by default
  // make B differ from A, through the same path the tools use
  await page.evaluate(() => (window as unknown as { __ctx: { design(): { set(p: object): void } } }).__ctx.design().set({ capColor: '#c1121f', text: 'Copy' }));

  // wipe + keyboard on the divider
  const knob = page.getByRole('slider', { name: 'Comparison divider' });
  await expect(knob).toHaveAttribute('aria-valuetext', '50 percent');
  expect((await knob.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await knob.focus();
  await page.keyboard.press('ArrowRight');
  await expect(knob).toHaveAttribute('aria-valuetext', '55 percent');
  await page.keyboard.press('Home');
  await expect(knob).toHaveAttribute('aria-valuetext', '0 percent');
  await page.keyboard.press('Enter');
  await expect(knob).toHaveAttribute('aria-valuetext', '50 percent');
  await settle(page);
  await shot(page, 'wipe', proj);

  // side by side
  await modes.getByRole('radio', { name: 'Side by side' }).click();
  await expect(knob).toBeHidden();
  await settle(page);
  await shot(page, 'side', proj);

  // ghost + opacity slider
  await modes.getByRole('radio', { name: 'Ghost' }).click();
  await expect(page.getByText("B's design on A's cap")).toBeVisible();
  await expect(page.getByRole('slider', { name: 'B over A' })).toBeVisible();
  await settle(page);
  await shot(page, 'ghost', proj);

  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true);

  // Artwork compare (wipe), then the check table
  await modes.getByRole('radio', { name: 'Wipe' }).click();
  await page.getByRole('radiogroup', { name: 'Preview' }).getByRole('radio', { name: 'Artwork' }).click();
  await expect(page.locator('.cmpart')).toBeVisible();
  await settle(page);
  await shot(page, 'artwork', proj);
  await page.getByRole('tab', { name: /^Check/ }).click();
  await expect(page.locator('#panel-check .cmptbl')).toBeVisible();
  await settle(page);
  await shot(page, 'table', proj);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true);

  // B was edited: close asks, "Keep…" opens the Keep sheet, Keep B makes B current
  await page.getByRole('button', { name: 'Close compare' }).click();
  const confirm = page.getByRole('dialog', { name: 'Discard B?' });
  await expect(confirm).toHaveAttribute('data-open', '');
  await confirm.getByRole('button', { name: 'Keep…' }).click();
  const keep = page.getByRole('dialog', { name: 'Keep which design?' });
  await expect(keep).toHaveAttribute('data-open', '');
  await settle(page);
  await shot(page, 'keep', proj);
  await keep.getByRole('button', { name: /^Keep B/ }).click();
  await expect(modes).toBeHidden();
  await expect(page.locator('.cmplabs')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __ctx: { engine: { get(): { text: string } } } }).__ctx.engine.get().text)).toBe('Copy');
  expect(errors).toEqual([]);
});
