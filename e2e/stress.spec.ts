import { test, expect, type Page } from '@playwright/test';

// Worst-case data (break-ui style): long and non-Latin names, unbreakable text, 0 / 30 saved designs, extreme logos.
test.setTimeout(240_000);
test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-light', 'one project is enough (it checks 1440, 390 and 320 wide itself); keeps CI short'));
type W = { __ctx: { app: { saveDesign(n: string): Promise<string> }; design(): { set(p: object): void } }; __capEngine: { set(p: object): void } };
const LONG = 'The Annual Weekend Club Summer Regatta Charity Cap Design Final Version Two (Copy) '.repeat(2).trim().slice(0, 80);
const UNICODE = '東京 Ünïcødé 🧢';
const shot = (page: Page, n: string) => page.screenshot({ path: `shots/stress-${n}-${test.info().project.name}.png` });
const noHScroll = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth);

const boot = async (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
  return errors;
};
/** Visible text elements whose box sticks out of their own overflow container or the viewport. */
const stickingOut = (page: Page, root: string) =>
  page.evaluate((sel) => {
    const out: string[] = [];
    const vw = innerWidth;
    for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[hidden], .sr-only, canvas')) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.visibility === 'hidden') continue;
      let scroller = false, clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p);
        if (o.overflowX === 'visible') continue;
        if (/auto|scroll/.test(o.overflowX)) { scroller = true; break; } // sideways scrolling rows (chips, fonts) are fine
        const pr = p.getBoundingClientRect();
        clipped ||= r.right > pr.right + 1 || r.left < pr.left - 1;
      }
      if (scroller) continue;
      if (clipped || r.right > vw + 1 || r.left < -1) out.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out.slice(0, 8);
  }, root);

test('long and non-Latin design names: top bar ellipsis with title, no overflow', async ({ page }) => {
  const errors = await boot(page);
  for (const name of [LONG, UNICODE, 'W'.repeat(80)]) {
    await page.getByRole('banner').getByRole('button', { name: /./ }).first().click(); // design menu
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'Design name' }).fill(name);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('.topbar__name-text')).toHaveText(name);
    await expect(page.locator('.topbar__name')).toHaveAttribute('title', name);
    for (const w of [1440, 390, 320]) {
      await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 700 });
      expect(await noHScroll(page)).toBe(true);
      for (const n of ['Get files', 'More']) await expect(page.getByRole('banner').getByRole('button', { name: n })).toBeInViewport({ ratio: 1 });
      expect(await stickingOut(page, '.topbar')).toEqual([]);
    }
    await shot(page, `name-${name.length}`);
  }
  expect(errors).toEqual([]);
});

test('0 and 30 saved designs: My designs sheet scrolls inside, rows survive worst-case names', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('banner').getByRole('button', { name: /./ }).first().click();
  await page.getByRole('menuitem', { name: 'My designs…' }).click();
  const dlg = page.getByRole('dialog', { name: 'My designs' });
  await expect(dlg).toHaveAttribute('data-open', '');
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.evaluate(async ([long, uni]) => {
    const { app, design } = (window as unknown as W).__ctx;
    for (let i = 0; i < 30; i++) {
      design().set({ text: i % 3 === 0 ? uni! : i % 3 === 1 ? 'Club' : 'M'.repeat(40) });
      await app.saveDesign(i === 0 ? long! : i === 1 ? 'W'.repeat(80) : i === 2 ? uni! : `Design ${i}`);
    }
  }, [LONG, UNICODE]);
  await page.getByRole('banner').getByRole('button', { name: /./ }).first().click();
  await page.getByRole('menuitem', { name: 'My designs…' }).click();
  await expect(dlg).toHaveAttribute('data-open', '');
  await page.waitForTimeout(600);
  for (const w of [1440, 390, 320]) {
    await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 640 });
    await page.waitForTimeout(300);
    expect(await noHScroll(page)).toBe(true);
    const r = (await dlg.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.width).toBeLessThanOrEqual(w + 0.5);
    expect(r.height).toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
    expect(await stickingOut(page, 'dialog[open]')).toEqual([]);
    await shot(page, `designs30-${w}`);
  }
  await expect(dlg.getByRole('button', { name: 'Close' })).toBeInViewport();
  expect(errors).toEqual([]);
});

test('unbreakable 60-char and non-Latin text: Text tool, Check tab and table stay inside', async ({ page }) => {
  const errors = await boot(page);
  for (const text of ['M'.repeat(60), 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', UNICODE]) {
    await page.evaluate((t) => (window as unknown as W).__capEngine.set({ text: t }), text);
    for (const tab of ['Text', 'Check']) {
      await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
      await page.waitForTimeout(700);
      for (const w of [1440, 390, 320]) {
        await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 700 });
        expect(await noHScroll(page), `${tab} ${w}`).toBe(true);
        expect(await stickingOut(page, '.panel'), `${tab} ${w} ${text}`).toEqual([]);
        if (w === 1440) expect(await stickingOut(page, '.aside'), `aside ${text}`).toEqual([]);
      }
      await shot(page, `text-${tab}-${text.length}`);
    }
  }
  expect(errors).toEqual([]);
});

test('very tall and very wide logo SVGs: upload, panel, check stay inside', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('tab', { name: /^Logo/ }).click();
  await page.getByRole('radio', { name: 'Your logo' }).click();
  for (const [name, w, h] of [['tall-logo-' + 'x'.repeat(70) + '.svg', 10, 2000], ['wide-logo.svg', 2000, 10]] as const) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#c1121f"/></svg>`;
    await page.setInputFiles('input[type=file]', { name, mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await page.waitForTimeout(1500);
    for (const vw of [1440, 390, 320]) {
      await page.setViewportSize({ width: vw, height: vw === 1440 ? 900 : 700 });
      expect(await noHScroll(page), `${name} ${vw}`).toBe(true);
      expect(await stickingOut(page, '.panel'), `${name} ${vw}`).toEqual([]);
    }
    await shot(page, `logo-${w}x${h}`);
    await page.getByRole('tab', { name: /^Check/ }).click();
    await page.waitForTimeout(700);
    expect(await noHScroll(page)).toBe(true);
    expect(await stickingOut(page, '.panel')).toEqual([]);
    await shot(page, `logo-check-${w}x${h}`);
    await page.getByRole('tab', { name: /^Logo/ }).click();
  }
  expect(errors).toEqual([]);
});
