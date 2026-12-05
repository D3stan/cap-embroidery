import { test, expect, type Page } from '@playwright/test';

type W = { __ctx: { design(): { set(p: object): void; get(): { capH: number } } } };
const capH = (page: Page) => page.evaluate(() => (window as unknown as W).__ctx.design().get().capH);

test('undo/redo: top bar buttons and keyboard', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?next');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 20_000 });
  const undo = page.getByRole('button', { name: /^Undo/ }), redo = page.getByRole('button', { name: /^Redo/ });
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  await expect(redo).toHaveAttribute('aria-disabled', 'true');

  const start = await capH(page);
  await page.evaluate(() => (window as unknown as W).__ctx.design().set({ capH: 10 }));
  await expect(undo).toHaveAttribute('aria-disabled', 'false');
  await page.screenshot({ path: `shots/history-undo-enabled-${info.project.name}.png` });

  await undo.click();
  await expect.poll(() => capH(page)).toBe(start);
  await expect(redo).toHaveAttribute('aria-disabled', 'false');
  await expect(undo).toHaveAttribute('aria-disabled', 'true');

  await page.keyboard.press('ControlOrMeta+Shift+Z');
  await expect.poll(() => capH(page)).toBe(10);
  await page.keyboard.press('ControlOrMeta+Z');
  await expect.poll(() => capH(page)).toBe(start);
  expect(errors).toEqual([]);
});
