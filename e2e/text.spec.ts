import { test, expect, type Page } from '@playwright/test';

const FONT = 'public/fonts/pacifico/pacifico-latin-400-normal.woff';
const shot = (page: Page, name: string) => page.screenshot({ path: `shots/u9-${name}-${test.info().project.name}.png` });
const state = (page: Page) => page.evaluate(() => (window as any).__capEngine.get() as { text: string; fontId: string; weight: number; italic: boolean });
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 768;

const chooseFont = async (page: Page, file: Parameters<import('@playwright/test').FileChooser['setFiles']>[0]) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.fp__upload').click()]);
  await chooser.setFiles(file);
};

test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000); // cold swiftshader start-up is slow
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // a controllable visualViewport so the software keyboard can be simulated in Chromium
  await page.addInitScript(() => {
    let h: number | null = null; // null = follow the real viewport until a test sets the keyboard height
    const vv = new EventTarget();
    Object.defineProperties(vv, {
      height: { get: () => h ?? innerHeight, set: (v: number) => void (h = v) }, width: { get: () => innerWidth },
      offsetTop: { value: 0 }, offsetLeft: { value: 0 }, pageTop: { value: 0 }, pageLeft: { value: 0 }, scale: { value: 1 },
    });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    (window as any).__vv = vv;
  });
  await page.exposeFunction('__errors', () => errors);
  await page.goto('/');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
});
test.afterEach(async ({ page }) => expect(await page.evaluate(() => (window as any).__errors())).toEqual([]));

test('field, quick picks and fonts drive the design', async ({ page }) => {
  const field = page.getByRole('textbox', { name: 'Cap text' });
  await expect(field).toHaveValue('Weekend Club');
  for (const [k, v] of [['enterkeyhint', 'done'], ['autocapitalize', 'words'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['maxlength', '40']]) await expect(field).toHaveAttribute(k!, v!);
  expect(await field.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);

  // (the 30-char counter is covered in unit tests: a long string makes the software-GL check minutes slow)
  await field.fill('Club');
  expect((await state(page)).text).toBe('Club');
  await page.getByRole('radio', { name: 'Good Vibes' }).click();
  await expect(field).toHaveValue('Good Vibes');
  expect((await state(page)).text).toBe('Good Vibes');
  await expect(page.locator('.tt__count')).toBeHidden();

  // previews are drawn in each font once faces have loaded
  await expect.poll(() => page.evaluate(() => document.fonts.check('22px ce-pacifico') && document.fonts.check('22px ce-slab'))).toBe(true);
  const fam = await page.locator('.fp__prev').first().evaluate((e) => getComputedStyle(e).fontFamily);
  expect(fam).toContain('ce-charis');
  await expect(page.getByRole('radio', { name: /^Charis/ })).toHaveAttribute('aria-checked', 'true');

  // arrow keys move + select
  await page.getByRole('radio', { name: /^Charis/ }).focus();
  await page.keyboard.press('ArrowRight');
  expect((await state(page)).fontId).toBe('montserrat');
  await page.getByRole('radio', { name: /^Pacifico/ }).click();
  expect(await state(page)).toMatchObject({ fontId: 'pacifico', weight: 400, italic: false });
  await expect(page.locator('.toast')).toContainText("Bold isn't available in Pacifico; using Regular");
  await expect(page.getByRole('radio', { name: 'Regular' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Bold' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Italic' })).toBeHidden();

  await page.getByRole('radio', { name: /^Montserrat/ }).click();
  await page.getByRole('radio', { name: 'Black' }).click();
  await page.getByRole('button', { name: 'Italic' }).click();
  expect(await state(page)).toMatchObject({ fontId: 'montserrat', weight: 900, italic: true });
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= innerHeight)).toBe(true);
});

test('shots: compact, expanded and wide', async ({ page }) => {
  await page.waitForTimeout(600);
  await shot(page, 'compact');
  if (!wide(page)) {
    await page.getByRole('tab', { name: 'Text' }).click();
    await page.waitForTimeout(400);
    await expect(page.getByRole('radiogroup', { name: 'Weight' })).toBeInViewport();
    await shot(page, 'expanded');
  }
});

test('keyboard open: only field + quick picks, pinned to the bottom, stage on Artwork, restored on blur', async ({ page }) => {
  test.skip(wide(page), 'hardware keyboard on wide layouts');
  const field = page.getByRole('textbox', { name: 'Cap text' });
  const kbH = 291, full = page.viewportSize()!.height;
  await field.focus();
  await page.evaluate((h) => { const v = (window as any).__vv; v.height = h; v.dispatchEvent(new Event('resize')); }, full - kbH);
  await expect(page.locator('.shell')).toHaveAttribute('data-kb', 'open');
  await expect(page.locator('.tabbar')).toBeHidden();
  await expect(page.locator('.fp')).toBeHidden();
  await expect(page.getByRole('radiogroup', { name: 'Suggestions' })).toBeVisible();
  const panel = (await page.locator('.panel').boundingBox())!;
  expect(Math.round(panel.y + panel.height)).toBe(full - kbH);
  expect(panel.height).toBeLessThan(150);
  const stage = (await page.locator('.stage').boundingBox())!;
  expect(stage.height).toBeGreaterThanOrEqual(120);
  expect(Math.round(stage.y + stage.height)).toBe(Math.round(panel.y));
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'artwork');
  await page.waitForTimeout(500);
  await shot(page, 'keyboard');

  await page.getByRole('radio', { name: 'Est. 2026' }).click(); // keeps the field focused
  await expect(field).toBeFocused();
  expect((await state(page)).text).toBe('Est. 2026');

  await field.press('Enter'); // Done
  await page.evaluate((h) => { const v = (window as any).__vv; v.height = h; v.dispatchEvent(new Event('resize')); }, full);
  await expect(page.locator('.shell')).not.toHaveAttribute('data-kb', 'open');
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect(page.locator('.fp')).toBeVisible();
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', '3d');
});

test('custom font: upload, shows first, weights replaced by a note, remove with undo', async ({ page }) => {
  await chooseFont(page, FONT);
  // CI's software GL can stall the page ~8 s after an upload; the font is applied, the poll just waits longer
  await expect.poll(async () => (await state(page)).fontId, { timeout: 30_000 }).toBe('custom');
  const card = page.getByRole('radio', { name: /^Pacifico Regular/ });
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.fp__item').first().getByRole('radio')).toHaveAttribute('aria-label', /^Pacifico Regular/);
  await expect(page.getByText('Weights come from your font file.')).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, 'custom-font');

  await page.getByRole('button', { name: /Font file options/ }).click();
  await page.getByRole('menuitem', { name: 'Remove font' }).click();
  expect((await state(page)).fontId).toBe('charis');
  await expect(page.getByRole('radio', { name: /^Pacifico Regular/ })).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await state(page)).fontId, { timeout: 30_000 }).toBe('custom');
});

test('a file that is not a font shows an error toast', async ({ page }) => {
  await chooseFont(page, { name: 'x.ttf', mimeType: 'font/ttf', buffer: Buffer.from('nope') });
  await expect(page.locator('.toast')).toBeVisible();
  expect((await state(page)).fontId).toBe('charis');
});
