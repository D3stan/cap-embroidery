import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.setTimeout(120_000); // real WebGL boot + the 9 s Undo wait
const settle = (page: Page) => page.waitForTimeout(450);
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `shots/designs-${name}-${project}.png` });

const open = async (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?next');
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible();
  return errors;
};
const menu = async (page: Page, trigger: string | RegExp, item: string) => {
  await expect(page.getByRole('menu')).toHaveCount(0); // a closing menu lingers 100 ms
  await page.getByRole('banner').getByRole('button', { name: trigger }).first().click();
  await page.getByRole('menuitem', { name: item }).click();
};
const nameIs = (page: Page, n: string) => expect(page.locator('.topbar__name-text')).toHaveText(n);
const saveAs = async (page: Page, name: string) => {
  await page.getByRole('banner').getByRole('button', { name: /^(My design|Weekend Club)/ }).click();
  await page.getByRole('menuitem', { name: /^Save(?! as)/ }).click();
  await page.getByRole('textbox', { name: 'Design name' }).fill(name);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
};
const myDesigns = async (page: Page) => {
  await menu(page, /./, 'My designs…');
  await expect(page.getByRole('dialog', { name: 'My designs' })).toHaveAttribute('data-open', '');
};

test('save, rename, duplicate, delete with undo, My designs, no overflow', async ({ page }, info) => {
  const errors = await open(page);
  const proj = info.project.name;

  // empty state
  await myDesigns(page);
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await settle(page);
  await shot(page, 'empty', proj);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);

  // first save asks for a name, prefilled from the text
  await page.getByRole('banner').getByRole('button', { name: /^My design/ }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await settle(page);
  await shot(page, 'design-menu', proj);
  await page.getByRole('menuitem', { name: /^Save(?! as)/ }).click();
  await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue('Weekend Club');
  await page.getByRole('textbox', { name: 'Design name' }).fill('N'.repeat(60));
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast__msg')).toHaveText('Saved');
  await nameIs(page, 'N'.repeat(60));
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true);

  // Ctrl/Cmd+S overwrites the same design (no dialog)
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.toast__msg')).toHaveText('Saved');
  await expect(page.locator('dialog')).toHaveCount(0);

  // save as copy: new design, same name, no confirm
  await menu(page, /^N+/, 'Save as copy');
  await expect(page.locator('.toast__msg')).toHaveText('Saved a copy');

  // rename from the menu
  await menu(page, /^N+/, 'Rename');
  await page.getByRole('textbox', { name: 'Design name' }).fill('Home Team');
  await page.keyboard.press('Enter');
  await nameIs(page, 'Home Team');

  await myDesigns(page);
  const rows = page.locator('.drow');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.drow__tag')).toHaveCount(1); // Open now
  await expect(rows.first().locator('.drow__name-text')).toHaveText('Home Team');
  await expect(rows.nth(1).locator('.drow__name-text')).toHaveText('N'.repeat(60));
  await expect(rows.first().locator('.drow__more')).toHaveAttribute('aria-label', 'More for Home Team');
  await settle(page); // the desktop dialog scales in
  for (const r of await rows.all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  expect(await page.evaluate(() => { const b = document.querySelector('.sheet__body')!; return b.scrollWidth <= b.clientWidth; })).toBe(true);
  await settle(page);
  await shot(page, 'list', proj);

  // inline rename
  await rows.first().locator('.drow__more').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await settle(page);
  await shot(page, 'row-menu', proj);
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.locator('.drow__input').fill('Home Team 2');
  await page.keyboard.press('Enter');
  await expect(rows.first().locator('.drow__name-text')).toHaveText('Home Team 2');
  await nameIs(page, 'Home Team 2'); // it is the open design, so the top bar follows

  // duplicate
  await expect(page.getByRole('menu')).toHaveCount(0);
  await rows.first().locator('.drow__more').click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(rows).toHaveCount(3);

  // delete + undo: the toast has an Undo that never times out
  await expect(page.getByRole('menu')).toHaveCount(0); // previous menu still fading
  await rows.nth(2).locator('.drow__more').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(rows).toHaveCount(2);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeVisible();
  await page.waitForTimeout(9000); // past the default 8 s action timeout
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(rows).toHaveCount(3);

  // open a design: sheet closes, name follows
  await rows.filter({ hasText: 'NNNNNN' }).locator('.drow__main').click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await nameIs(page, 'N'.repeat(60));
  expect(errors).toEqual([]);
});

test('export, import, reload keeps the open design', async ({ page }, info) => {
  const errors = await open(page);
  await saveAs(page, 'Export me');
  await expect(page.locator('.toast__msg')).toHaveText('Saved');
  await myDesigns(page);

  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => {
    await page.locator('.drow__more').click();
    await page.getByRole('menuitem', { name: 'Export file' }).click();
  })()]);
  expect(dl.suggestedFilename()).toBe('Export me.cap.json');
  const path = await dl.path();
  const json = JSON.parse(await readFile(path, 'utf8'));
  expect(json.designs).toHaveLength(1);

  // delete it, then import the file: a single design opens, sheet closes
  await expect(page.getByRole('menu')).toHaveCount(0); // the export menu is still fading
  await page.locator('.drow__more').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.locator('.drow')).toHaveCount(0);
  await page.locator('.dsg input[type=file]').setInputFiles(path);
  await expect(page.locator('dialog')).toHaveCount(0);
  await nameIs(page, 'Export me');
  await expect(page.locator('.toast__msg')).toHaveText('Imported Export me');

  // a bad file is explained, nothing breaks
  await myDesigns(page);
  await page.locator('.dsg input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(page.locator('.toast[role=alert]')).toBeVisible();
  await expect(page.locator('.drow')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // the open design survives a reload
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('#view canvas')).toBeVisible();
  await nameIs(page, 'Export me');
  expect(errors).toEqual([]);
  void info;
});

test('More menu and the menus are accessible', async ({ page }, info) => {
  await open(page);
  const more = page.getByRole('button', { name: 'More' });
  await expect(more).toHaveAttribute('aria-haspopup', 'menu');
  await more.click();
  await expect(page.getByRole('menuitem')).toHaveText(['Compare…', 'Share link', 'About & credits']);
  await settle(page);
  await shot(page, 'more-menu', info.project.name);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(more).toBeFocused();
  await page.getByRole('banner').getByRole('button', { name: /^My design/ }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(6);
  await expect(page.locator('.menu__note')).toHaveText('Saved on this device');
});

test('blocked storage: Save explains, My designs says so, app still works', async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); });
  const errors = await open(page);
  await page.getByRole('banner').getByRole('button', { name: /^My design/ }).click();
  await expect(page.locator('.menu__note')).toContainText('Not saved: storage blocked');
  await settle(page);
  await shot(page, 'blocked', info.project.name);
  await page.getByRole('menuitem', { name: /^Save(?! as)/ }).click();
  await expect(page.locator('.toast[role=alert]')).toContainText("won't keep your designs");
  await expect(page.locator('dialog')).toHaveCount(0);
  await myDesigns(page);
  await expect(page.locator('.dsg__err')).toContainText("won't keep your designs");
  await expect(page.getByRole('button', { name: 'Save this design' }).first()).toHaveAttribute('aria-disabled', 'true');
  expect(errors).toEqual([]);
});
