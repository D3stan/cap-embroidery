import { test, expect, type Locator, type Page } from '@playwright/test';

test.setTimeout(180_000);

/** Reaches `target` with Tab only (fails on a trap: focus never gets there within `max` presses). */
async function tabTo(page: Page, target: Locator, max = 60, back = false): Promise<void> {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
  }
  throw new Error(`Tab never reached ${target}`);
}
const state = (page: Page) => page.evaluate(() => (window as unknown as { __capEngine: { get(): { text: string } } }).__capEngine.get());

test('keyboard only: edit text, switch tools, open and close a sheet, export', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
  const banner = page.getByRole('banner');

  // edit the text
  const field = page.getByRole('textbox', { name: 'Cap text' });
  await tabTo(page, field);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Keys');
  await expect.poll(async () => (await state(page)).text).toBe('Keys');

  // switch tools: roving tabindex, arrows move and select
  const textTab = page.getByRole('tab', { name: /^Text/ });
  await tabTo(page, textTab, 60, true);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /^Logo/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /^Colours/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(textTab).toHaveAttribute('aria-selected', 'true');

  // a sheet from the More menu: Escape closes it and focus returns to the opener
  const more = banner.getByRole('button', { name: 'More' });
  await tabTo(page, more, 60, true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown'); // About & credits (third item)
  await page.keyboard.press('Enter');
  const about = page.getByRole('dialog', { name: /About/ });
  await expect(about).toHaveAttribute('data-open', '');
  await page.keyboard.press('Tab'); // focus stays inside the dialog
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(more).toBeFocused();

  // export from Get files; the sheet's own Close button returns focus too
  const files = banner.getByRole('button', { name: 'Get files' });
  await tabTo(page, files, 60, true);
  await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog', { name: 'Get files for the shop' });
  await expect(dlg).toHaveAttribute('data-open', '');
  await expect(dlg.getByText('Getting your files ready…')).toBeHidden({ timeout: 30_000 });
  const zip = dlg.getByRole('button', { name: 'Download .zip' });
  await expect(zip).toHaveAttribute('aria-disabled', 'false');
  await tabTo(page, zip, 20);
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(d.suggestedFilename()).toMatch(/\.zip$/);
  await tabTo(page, dlg.getByRole('button', { name: 'Close' }), 20);
  await page.keyboard.press('Enter');
  await expect(dlg).toBeHidden();
  await expect(files).toBeFocused();
});
