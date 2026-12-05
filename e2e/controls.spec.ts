import { test, expect, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

// The gallery lives in dev/ and is not part of the production build, so serve it with a throwaway Vite dev server.
let server: ViteDevServer, base = '';
test.beforeAll(async () => {
  server = await createServer({ logLevel: 'silent', server: { port: 0, host: '127.0.0.1' }, configFile: false });
  await server.listen();
  base = server.resolvedUrls!.local[0]!;
});
test.afterAll(async () => { await server.close(); });

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}dev/controls.html`);
  await expect(page.locator('.slider').first()).toBeVisible();
  return errors;
}
const log = (page: Page) => page.locator('#log');

test('every interactive box is at least 44 x 44 and the page does not scroll sideways', async ({ page }, info) => {
  const errors = await open(page);
  await page.screenshot({ path: `shots/controls-default-${info.project.name}.png`, fullPage: true });
  const small = await page.evaluate(() => {
    const sel = 'button, [role=radio], input[type=range], label.upload__tile, input.slider__input';
    return [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null && !e.closest('[hidden]'))
      .map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width < 43.5 || r.height < 43.5)
      .map(({ e, r }) => `${e.className || e.tagName} ${r.width}x${r.height}`);
  });
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `shots/controls-default-${info.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('slider: native range, aria-valuetext with units, keyboard, steppers, typed value', async ({ page }, info) => {
  await open(page);
  const range = page.getByRole('slider', { name: 'Letter height' });
  await expect(range).toHaveAttribute('aria-valuetext', 'Letter height 7.8 millimetres');
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await expect(range).toHaveAttribute('aria-valuetext', 'Letter height 7.9 millimetres');
  await expect(log(page)).toHaveText('commit 7.9');
  await page.keyboard.press('PageUp');
  await expect(range).toHaveAttribute('aria-valuetext', 'Letter height 8.9 millimetres');
  await page.screenshot({ path: `shots/controls-slider-focus-${info.project.name}.png` });

  await page.getByRole('button', { name: 'Decrease letter height' }).click();
  await expect(range).toHaveAttribute('aria-valuetext', 'Letter height 8.8 millimetres');

  await page.getByRole('button', { name: /^Letter height 8\.8 mm, edit$/ }).click();
  const field = page.locator('.slider__input');
  await expect(field).toBeFocused();
  expect(await field.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16); // no iOS zoom
  await page.screenshot({ path: `shots/controls-slider-edit-${info.project.name}.png` });
  await field.fill('99');
  await page.keyboard.press('Enter');
  await expect(range).toHaveAttribute('aria-valuetext', 'Letter height 12.0 millimetres');
  await expect(page.getByRole('button', { name: 'Increase letter height' })).toHaveAttribute('aria-disabled', 'true');
});

test('slider: dragging the thumb fires input then one commit', async ({ page }) => {
  await open(page);
  const range = page.getByRole('slider', { name: 'Letter height' });
  const box = (await range.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 6 });
  await expect(log(page)).toContainText('input');
  await page.mouse.up();
  await expect(log(page)).toContainText('commit');
  expect(+(await range.inputValue())).toBeGreaterThan(9);
});

test('segmented: radiogroup, arrows select, chips and swatches pick', async ({ page }, info) => {
  await open(page);
  const star = page.getByRole('radio', { name: 'Star' });
  await star.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Your logo' })).toBeChecked();
  await expect(log(page)).toHaveText('seg logo');
  await page.getByRole('radio', { name: 'Artwork' }).click();
  await expect(log(page)).toHaveText('glass artwork');

  await page.getByRole('radio', { name: 'Est. 2026' }).click();
  await expect(page.getByRole('radio', { name: 'Est. 2026' })).toBeChecked();

  const group = page.getByRole('radiogroup', { name: 'Thread colour' });
  await expect(group.getByRole('radio')).toHaveCount(25);
  await group.getByRole('radio', { name: 'Navy' }).click();
  await expect(log(page)).toHaveText('thread #1B2A4E');
  await expect(page.locator('.swatches__note').first()).toBeHidden();
  await page.screenshot({ path: `shots/controls-picked-${info.project.name}.png`, fullPage: true });
});

test('swatches: low contrast against the cap shows the warning', async ({ page }) => {
  await open(page);
  await page.getByRole('radiogroup', { name: 'Cap colour' }).getByRole('radio', { name: 'Cream' }).click();
  await expect(page.locator('.swatches__note:visible')).toHaveText('Cream on cream will be hard to see.');
});

test('upload: states, drop target and error alert', async ({ page }, info) => {
  await open(page);
  const tile = page.locator('.upload').first();
  await expect(tile.locator('input[type=file]')).toHaveAttribute('accept', /svg/);
  await page.getByRole('button', { name: 'Busy' }).click();
  await expect(tile).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(tile.getByRole('button', { name: 'Replace logo' })).toBeVisible();
  await tile.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `shots/controls-upload-done-${info.project.name}.png` });
  await page.getByRole('button', { name: 'Error' }).click();
  await expect(tile.getByRole('alert')).toHaveText('Use an SVG or a PNG under 10 MB');
  await page.screenshot({ path: `shots/controls-upload-error-${info.project.name}.png` });
  await tile.getByRole('button', { name: 'Remove' }).count(); // none in error state
  await tile.locator('input[type=file]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect(log(page)).toHaveText('file logo.svg');
  await expect(tile).toHaveAttribute('aria-busy', 'true');
});
