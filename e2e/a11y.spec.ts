import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';

test.setTimeout(180_000);
test.beforeEach(({}, info) => test.skip(!['phone-light', 'desktop-dark'].includes(info.project.name), 'compact + light and wide + dark cover both layouts and themes; keeps CI short'));
const settle = (page: Page) => page.waitForTimeout(500); // sheet and tab transitions

/** 0 serious/critical violations; minor/moderate ones are logged, not failed. Colour contrast is checked too (no rules disabled). */
async function scan(page: Page, where: string): Promise<void> {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const fmt = (v: (typeof violations)[number]) => `${v.id} [${v.impact}] ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n')[1] ?? ''}`).join(' | ')}`;
  for (const v of violations.filter((v) => !bad.includes(v))) console.log(`axe (${where}) minor: ${fmt(v)}`);
  expect(bad.map(fmt), `axe: ${where}`).toEqual([]);
}

const boot = async (page: Page) => {
  await page.goto('/');
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 30_000 });
};
const banner = (page: Page) => page.getByRole('banner');

test('axe: default screen and every tool tab', async ({ page }) => {
  await boot(page);
  await scan(page, 'default');
  for (const t of ['Text', 'Logo', 'Colours', 'Layout', 'Check']) {
    await page.getByRole('tab', { name: new RegExp(`^${t}`) }).click();
    await scan(page, `tab ${t}`);
  }
});

test('axe: sheets and menus', async ({ page }) => {
  await boot(page);
  await banner(page).getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await scan(page, 'More menu');
  await page.getByRole('menuitem', { name: 'About & credits' }).click();
  await expect(page.getByRole('dialog', { name: /About/ })).toHaveAttribute('data-open', '');
  await scan(page, 'About');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await banner(page).getByRole('button', { name: /^My design/ }).first().click();
  await scan(page, 'design menu');
  await page.getByRole('menuitem', { name: 'My designs…' }).click();
  await expect(page.getByRole('dialog', { name: 'My designs' })).toHaveAttribute('data-open', '');
  await scan(page, 'My designs (empty)');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await banner(page).getByRole('button', { name: 'Get files' }).click();
  const dlg = page.getByRole('dialog', { name: 'Get files for the shop' });
  await expect(dlg.getByText('Getting your files ready…')).toBeHidden({ timeout: 30_000 });
  await expect(dlg.getByText('Checking…')).toBeHidden({ timeout: 30_000 });
  await scan(page, 'Get files');
});

test('axe: compare session and Keep sheet', async ({ page }) => {
  await boot(page);
  await banner(page).getByRole('button', { name: /^My design/ }).first().click();
  await page.getByRole('menuitem', { name: 'Compare…' }).click();
  const sheet = page.getByRole('dialog', { name: 'Compare with…' });
  await expect(sheet).toHaveAttribute('data-open', '');
  await scan(page, 'Compare picker');
  await sheet.getByRole('button', { name: 'Duplicate this design' }).click();
  const modes = page.getByRole('radiogroup', { name: 'Compare mode' });
  await expect(modes).toBeVisible();
  await page.evaluate(() => (window as unknown as { __ctx: { design(): { set(p: object): void } } }).__ctx.design().set({ capColor: '#c1121f', text: 'Copy' }));
  await scan(page, 'compare wipe');
  await modes.getByRole('radio', { name: 'Side by side' }).click();
  await scan(page, 'compare side by side');
  await modes.getByRole('radio', { name: 'Ghost' }).click();
  await scan(page, 'compare ghost');
  await modes.getByRole('radio', { name: 'Wipe' }).click();
  await page.getByRole('radiogroup', { name: 'Preview' }).getByRole('radio', { name: 'Artwork' }).click();
  await scan(page, 'compare artwork');
  await page.getByRole('tab', { name: /^Check/ }).click();
  await scan(page, 'compare check table');
  await page.getByRole('button', { name: 'Close compare' }).click();
  await page.getByRole('dialog', { name: 'Discard B?' }).getByRole('button', { name: 'Keep…' }).click();
  await expect(page.getByRole('dialog', { name: 'Keep which design?' })).toHaveAttribute('data-open', '');
  await scan(page, 'Keep sheet');
});
