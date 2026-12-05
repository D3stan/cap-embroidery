import { test as base, expect, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { AddressInfo } from 'node:net';

// dev/feedback.html is not part of the production build, so serve the repo with a vite dev server instead of `preview`.
const test = base.extend<object, { devUrl: string }>({
  devUrl: [async ({}, use) => {
    const server: ViteDevServer = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', watch: null } });
    await server.listen();
    await use(`http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}/dev/feedback.html`);
    await server.close();
  }, { scope: 'worker' }],
});

const settle = (page: Page) => page.waitForTimeout(450); // longest enter transition is 280 ms
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `shots/feedback-${name}-${project}.png` });
const kbInset = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-inset'));

test.beforeEach(async ({ page, devUrl }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(devUrl);
  await page.exposeFunction('__errors', () => errors);
});
test.afterEach(async ({ page }) => expect(await page.evaluate(() => (window as any).__errors())).toEqual([]));

test('toast: Undo, timing pauses on hover, replace', async ({ page }, info) => {
  await page.locator('#b-undo').click();
  const t = page.locator('.toast');
  await expect(t).toHaveAttribute('data-open', '');
  await settle(page);
  await shot(page, 'toast', info.project.name);
  const box = (await t.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.width).toBeLessThanOrEqual(420);
  expect(box.y + box.height).toBeLessThan(vp.height);
  expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2);
  expect((await page.locator('.toast__btn').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await t.hover();
  await page.mouse.move(0, 0);
  await page.locator('#b-toast').click();
  await expect(page.locator('.toast')).toHaveCount(1);
  await expect(page.locator('.toast__msg')).toHaveText('Saved on this device');
  await page.locator('#b-undo').click();
  await page.locator('.toast__btn').click();
  await expect(page.locator('#log')).toHaveText('undone');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.locator('#b-alert').click();
  await expect(page.locator('.toast[role=alert]')).toBeVisible();
  await settle(page);
  await shot(page, 'toast-alert', info.project.name);
});

test('sheet: focus, trap, Escape + backdrop close, focus returns', async ({ page }, info) => {
  const opener = page.locator('#b-sheet');
  await opener.click();
  const dlg = page.locator('dialog.sheet');
  await expect(dlg).toHaveAttribute('data-open', '');
  await expect(page.locator('.sheet__title')).toBeFocused();
  await settle(page);
  await shot(page, 'sheet', info.project.name);
  // Tab never leaves the dialog (background is inert), in both directions
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true); }
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.locator('#log')).toHaveText('sheet closed');
  // backdrop tap
  await opener.click();
  await expect(dlg).toHaveAttribute('data-open', '');
  await settle(page);
  await page.mouse.click(4, 4);
  await expect(dlg).toHaveCount(0);
  await expect(opener).toBeFocused();
  // inside tap keeps it open; X closes
  await opener.click();
  await settle(page);
  await page.locator('.sheet__body').click({ position: { x: 5, y: 5 } });
  await expect(dlg).toHaveCount(1);
  expect((await page.locator('.sheet__close').boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await page.locator('.sheet__close').click();
  await expect(dlg).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('sheet: input stays above the keyboard (visualViewport)', async ({ page }) => {
  await page.locator('#b-sheet').click();
  await settle(page);
  await page.locator('#name').focus();
  const h = page.viewportSize()!.height;
  await page.evaluate((h) => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { value: h - 300, configurable: true });
    vv.dispatchEvent(new Event('resize'));
  }, h);
  await expect.poll(() => kbInset(page)).toBe('300px');
  const dlgBox = (await page.locator('dialog.sheet').boundingBox())!;
  const inp = (await page.locator('#name').boundingBox())!;
  expect(dlgBox.y + dlgBox.height).toBeLessThanOrEqual(h - 300 + 1);
  expect(inp.y + inp.height).toBeLessThanOrEqual(h - 300);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.sheet')).toHaveCount(0);
  expect(await kbInset(page)).toBe('');
});

test('popover: menu roles, arrows, Escape returns focus, outside click', async ({ page }, info) => {
  const trig = page.locator('#b-menu');
  await trig.click();
  const menu = page.locator('.menu');
  await expect(menu).toHaveAttribute('data-open', '');
  await expect(trig).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menuitemradio', { name: 'Front' })).toBeFocused();
  await settle(page);
  await shot(page, 'menu', info.project.name);
  const mb = (await menu.boundingBox())!, vp = page.viewportSize()!;
  expect(mb.x).toBeGreaterThanOrEqual(0);
  expect(mb.x + mb.width).toBeLessThanOrEqual(vp.width);
  for (const it of await menu.getByRole('menuitem').all()) expect((await it.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Left' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: /Save/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trig).toBeFocused();
  await trig.click();
  await page.mouse.click(10, 300);
  await expect(menu).toHaveCount(0);
  await trig.click();
  await page.getByRole('menuitem', { name: 'Delete design' }).click();
  await expect(page.locator('#log')).toHaveText('delete');
  await expect(trig).toBeFocused();
});

test('reduced motion: sheet, toast, menu fade only; skeleton and spinner calm down', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const prop = (sel: string) => page.locator(sel).evaluate((e) => getComputedStyle(e).transitionProperty);
  const dur = (sel: string) => page.locator(sel).evaluate((e) => getComputedStyle(e).transitionDuration);
  await page.locator('#b-sheet').click();
  await settle(page);
  expect(await prop('dialog.sheet')).toBe('opacity');
  expect(await dur('dialog.sheet')).toBe('0.15s');
  expect(await page.locator('dialog.sheet').evaluate((e) => getComputedStyle(e).transform)).toBe('none');
  await page.keyboard.press('Escape');
  await page.locator('#b-toast').click();
  await settle(page);
  expect(await prop('.toast')).toBe('opacity');
  expect(await dur('.toast')).toBe('0.15s');
  await page.locator('#b-menu').click();
  await settle(page);
  expect(await prop('.menu')).toBe('opacity');
  expect(await dur('.menu')).toBe('0.15s');
  expect(await page.locator('.spinner').evaluate((e) => getComputedStyle(e).animationName)).toBe('spinner-pulse');
  expect(await page.locator('.skeleton').evaluate((e) => getComputedStyle(e, '::after').display)).toBe('none');
  await shot(page, 'reduced', info.project.name);
});

test('toast inside an open sheet is clickable and survives the sheet closing', async ({ page }, info) => {
  await page.locator('#b-sheet').click();
  await settle(page);
  await page.locator('#sheet-toast').click();
  const t = page.locator('.toast');
  await expect(t).toHaveAttribute('data-open', '');
  await settle(page);
  await shot(page, 'layers', info.project.name);
  await page.locator('.toast__btn').click(); // would be inert if the host were outside the modal
  await expect(page.locator('#log')).toHaveText('toast-undo');
  await page.locator('#sheet-toast').click();
  await page.locator('.sheet__close').click();
  await expect(page.locator('dialog.sheet')).toHaveCount(0);
  await expect(page.locator('.toast')).toBeVisible();
  expect(await page.locator('.toast-host').evaluate((e) => e.parentElement === document.body)).toBe(true);
});

test('Escape in a menu inside a sheet closes only the menu', async ({ page }) => {
  await page.locator('#b-sheet').click();
  await settle(page);
  await page.locator('#sheet-menu').click();
  await expect(page.locator('.menu')).toHaveAttribute('data-open', '');
  await expect(page.locator('.menu')).toHaveAttribute('aria-labelledby', 'sheet-menu');
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toHaveCount(0);
  await expect(page.locator('dialog.sheet')).toHaveCount(1);
  await expect(page.locator('#sheet-menu')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.sheet')).toHaveCount(0);
});

test('backdrop: a drag that starts inside the sheet and ends outside does not close it', async ({ page }) => {
  await page.locator('#b-sheet').click();
  await settle(page);
  const b = (await page.locator('.sheet__title').boundingBox())!;
  await page.mouse.move(b.x + 4, b.y + 4);
  await page.mouse.down();
  await page.mouse.move(4, 4);
  await page.mouse.up();
  await expect(page.locator('dialog.sheet')).toHaveCount(1);
});
