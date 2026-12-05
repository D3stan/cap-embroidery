import { test, expect, type Page } from '@playwright/test';

const open = async (page: Page, q = '/?next') => {
  await page.goto(q);
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible();
};
const noScroll = (page: Page) =>
  page.evaluate(() => {
    const d = document.scrollingElement!;
    return d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth;
  });

test('legacy UI is unchanged without ?next', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#controls')).toBeVisible();
  await expect(page.locator('.shell')).toHaveCount(0);
});

test('shell: no document scroll, roles, tabs by keyboard, no errors', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  for (const [width, height] of [[390, 844], [360, 640], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    expect(await noScroll(page)).toBe(true);
    const box = await page.locator('.shell').boundingBox();
    expect(box).toMatchObject({ x: 0, y: 0, width, height });
  }
  await page.setViewportSize(info.project.use.viewport!);

  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(5);
  await expect(page.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Text' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Logo' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Logo' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-logo')).toHaveJSProperty('hidden', false); // empty until U9-U11 fill them
  await expect(page.locator('#panel-text')).toHaveJSProperty('hidden', true);
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Check' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-selected', 'true');

  for (const n of ['Get files', 'More']) await expect(page.getByRole('banner').getByRole('button', { name: n })).toBeVisible();
  expect(errors).toEqual([]);
});

test('compact detents: stage 55 % / 35 % of the space between the bars', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, 'compact layout only');
  await open(page);
  const space = await page.evaluate(() => {
    const q = (s: string) => document.querySelector<HTMLElement>(s)!;
    return q('.shell').clientHeight - q('.topbar').offsetHeight - q('.tabbar').offsetHeight;
  });
  const stageH = async () => Math.round((await page.locator('.stage').boundingBox())!.height);
  expect(await stageH()).toBe(Math.round(space * 0.55));
  await page.screenshot({ path: `shots/u3-compact-${test.info().project.name}.png` });
  await page.getByRole('tab', { name: 'Text' }).click(); // re-tap = toggle
  expect(await stageH()).toBe(Math.max(Math.round(space * 0.35), 200));
  await expect(page.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-expanded', 'true');
  await page.screenshot({ path: `shots/u3-expanded-${test.info().project.name}.png` });
  await page.getByRole('button', { name: 'Collapse tools' }).click();
  expect(await stageH()).toBe(Math.round(space * 0.55));
});

test('shots: shell in 4 projects', async ({ page }, info) => {
  await open(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/u3-shell-${info.project.name}.png` });
});
