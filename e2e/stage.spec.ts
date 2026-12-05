import { test, expect, type Page, type TestInfo } from '@playwright/test';

test.setTimeout(90_000); // software GL + glass blur make the first 3D frame slow

// SHOTS=<dir> saves the screenshots reviewed against 04-ui-reference.html.
const shot = async (page: Page, info: TestInfo, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${info.project.name}.png` });
};
const wide = (info: TestInfo) => info.project.name.startsWith('desktop');
const ready = async (page: Page) => {
  await page.goto('/?next');
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 }); // three.js chunk + model, slow on a busy machine
  await expect(page.locator('.stage .pill[data-kind]').first()).not.toHaveAttribute('data-kind', 'checking', { timeout: 15_000 });
};

test('ready: status pill, 3D | Artwork toggle, canvas label', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await expect(page.locator('.stage .pill').first()).toContainText(/Ready|to fix/);
  await expect(page.locator('#view')).toHaveAttribute('role', 'img');
  await expect(page.locator('#view')).toHaveAttribute('aria-label', /cap with .* view$/);
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', '3d');
  await shot(page, info, 'ready');

  await page.getByRole('radio', { name: 'Artwork' }).click();
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'artwork');
  await expect(page.locator('.art__canvas')).toBeVisible();
  await expect(page.locator('.art__ruler')).toContainText('100 mm');
  await expect(page.locator('#view')).toBeHidden();
  const box = await page.locator('.art__canvas').boundingBox();
  expect(box!.width / box!.height).toBeCloseTo(100 / 60, 1);
  const st = await page.locator('.stage').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(st!.x + 23);
  expect(box!.x + box!.width).toBeLessThanOrEqual(st!.x + st!.width - 23);
  await shot(page, info, 'artwork');

  await page.getByRole('radio', { name: '3D' }).click();
  await expect(page.locator('#view')).toBeVisible();
  expect(errors).toEqual([]);
});

test('empty design: dashed box, disabled pill', async ({ page }, info) => {
  await ready(page);
  await page.getByRole('radio', { name: 'Artwork' }).click();
  await page.evaluate(`(() => { window.__capEngine.set({ text: '' }); window.__capEngine.setLogo(null); return new Promise(r => setTimeout(r, 200)); })()`);
  await page.evaluate(`window.__capEngine.set({ logoSize: 0 })`);
  await expect(page.locator('.art__empty')).toBeVisible();
  await expect(page.locator('.stage .pill').first()).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.stage .pill').first()).toHaveText('Add text or a logo');
  await shot(page, info, 'empty');
});

test('View: popover on compact, inline segmented on wide', async ({ page }, info) => {
  await ready(page);
  if (wide(info)) {
    const group = page.getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    await group.getByRole('radio', { name: 'Right' }).click();
    await expect(group.getByRole('radio', { name: 'Right' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: /^View:/ })).toBeHidden();
  } else {
    const btn = page.getByRole('button', { name: 'View: Left' });
    await expect(btn).toHaveAttribute('aria-haspopup', 'menu');
    await btn.click();
    await expect(page.getByRole('menuitemradio', { name: 'Left' })).toHaveAttribute('aria-checked', 'true');
    await shot(page, info, 'view-menu');
    await page.getByRole('menuitemradio', { name: 'Close-up' }).click();
    await expect(page.getByRole('button', { name: 'View: Close-up' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Camera view' })).toBeHidden();
  }
  expect(await page.evaluate(`window.__capEngine.getView()`)).toBe(wide(info) ? 'right' : 'close');
});

test('pill tap opens the Check tool (compact)', async ({ page }, info) => {
  test.skip(wide(info), 'the aside shows Check on wide screens');
  await ready(page);
  await page.locator('.stage .pill').first().click();
  await expect(page.getByRole('tab', { name: 'Check' })).toHaveAttribute('aria-selected', 'true');
});

test('loading: skeleton with Artwork on it, controls usable', async ({ page }, info) => {
  await page.route('**/models/cap.glb', () => {}); // never answers
  await page.goto('/?next');
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'skel');
  await expect(page.locator('.stage__skel')).toBeVisible();
  await expect(page.locator('.art__canvas')).toBeVisible();
  await expect(page.locator('#view')).toHaveCSS('opacity', '0');
  await shot(page, info, 'loading');
});

test('no WebGL: Artwork full size, note, no 3D toggle or View', async ({ page }, info) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) {
      return /webgl/.test(t) ? null : (get as (...x: unknown[]) => unknown).call(this, t, ...a);
    } as typeof get;
  });
  await page.goto('/?next');
  await expect(page.locator('.stage')).toHaveAttribute('data-scene', 'failed', { timeout: 15_000 });
  await expect(page.locator('.stage')).toHaveAttribute('data-mode', 'artwork');
  await expect(page.locator('.stage__note')).toHaveText("3D preview isn't available in this browser. Everything else works.");
  await expect(page.getByRole('radiogroup', { name: 'Preview' })).toBeHidden();
  await expect(page.getByRole('button', { name: /^View:/ })).toBeHidden();
  await expect(page.getByRole('radiogroup', { name: 'Camera view' })).toBeHidden();
  await expect(page.locator('.art__canvas')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  await expect(page.getByRole('banner').getByRole('button', { name: 'Get files' })).toBeVisible(); // everything else works
  await shot(page, info, 'no-webgl');
});
