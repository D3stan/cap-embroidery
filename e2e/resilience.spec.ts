import { test, expect, type Page } from '@playwright/test';

test.setTimeout(180_000);
const boot = async (page: Page) => {
  await page.goto('/');
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
};
const noHScroll = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth);
/** Essential controls lie fully inside the viewport width. */
const inside = async (page: Page, sel: string) => {
  const w = page.viewportSize()!.width;
  for (const b of await page.locator(sel).all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    expect.soft(r.x, sel).toBeGreaterThanOrEqual(-0.5);
    expect.soft(r.x + r.width, sel).toBeLessThanOrEqual(w + 0.5);
  }
};

// 320 css px wide, and what a 1280 x 720 window shows at 200 % zoom, narrowed to 320 wide
for (const [name, size] of [['320 px wide', { width: 320, height: 568 }], ['200 % zoom (1280x720 window -> 640x360 -> 320 wide)', { width: 320, height: 360 }]] as const) {
  test(`${name}: no horizontal scroll, top bar and tabs fit, sheets fit`, async ({ page }) => {
    await boot(page);
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    expect(await noHScroll(page)).toBe(true);
    await inside(page, '.topbar button');
    await inside(page, '.tabbar [role=tab]');
    for (const n of ['Get files', 'More']) await expect(page.getByRole('banner').getByRole('button', { name: n })).toBeVisible();
    for (const t of ['Text', 'Logo', 'Colours', 'Layout', 'Check']) await expect(page.getByRole('tab', { name: new RegExp(`^${t}`) })).toBeVisible();
    // the stage keeps a usable height next to a reachable panel
    expect((await page.locator('.stage').boundingBox())!.height).toBeGreaterThanOrEqual(120);

    // a sheet: reachable close button, nothing wider than the viewport
    await page.getByRole('banner').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'About & credits' }).click();
    const dlg = page.getByRole('dialog', { name: /About/ });
    await expect(dlg).toHaveAttribute('data-open', '');
    await page.waitForTimeout(400);
    const r = (await dlg.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.width).toBeLessThanOrEqual(size.width + 0.5);
    await expect(dlg.getByRole('button', { name: 'Close' })).toBeInViewport();
    expect(await noHScroll(page)).toBe(true);
  });
}

test('reduced motion: transitions and animations are effectively off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  const long = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.shell, .shell *')) {
      const cs = getComputedStyle(el);
      const t = Math.max(...cs.transitionDuration.split(',').map(parseFloat)) * (cs.transitionDuration.includes('ms') ? 0.001 : 1);
      const a = Math.max(...cs.animationDuration.split(',').map(parseFloat)) * (cs.animationDuration.includes('ms') ? 0.001 : 1);
      // opacity-only cross-fades up to 100 ms are allowed (03-ux 10); infinite spinners are replaced by a pulse
      if (t > 0.1 || (a > 0.1 && cs.animationIterationCount !== 'infinite' && cs.animationName !== 'none')) out.push(`${el.className} t=${t} a=${a}`);
    }
    return out;
  });
  expect(long).toEqual([]);
  await page.getByRole('tab', { name: /^Colours/ }).click();
  await expect(page.getByRole('tab', { name: /^Colours/ })).toHaveAttribute('aria-selected', 'true');
});

test('forced colors: controls keep visible edges, focus and state', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await boot(page);
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  // the selected tab and focused controls must be distinguishable without author colours
  const tab = page.getByRole('tab', { name: /^Text/ });
  await tab.focus();
  expect(await tab.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThan(0);
  const sel = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.tabbar [role=tab]')].map((t) => {
      const cs = getComputedStyle(t), s = t.querySelector('.tab__label') ? getComputedStyle(t.querySelector('.tab__label')!) : cs;
      return [t.getAttribute('aria-selected'), cs.borderTopWidth, cs.outlineStyle, cs.textDecorationLine, s.fontWeight, cs.backgroundColor, cs.color].join('|');
    }));
  expect(new Set(sel).size, 'the selected tab differs from the others').toBeGreaterThan(1);
  for (const n of ['Get files', 'More']) {
    const b = page.getByRole('banner').getByRole('button', { name: n });
    await expect(b).toBeVisible();
  }
  expect(await noHScroll(page)).toBe(true);
});
