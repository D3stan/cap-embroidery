import { test, expect, type Page } from '@playwright/test';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#b43a2e"/><path d="M20 70 L50 25 L80 70 Z" fill="#1f2b45"/></svg>';

test.beforeEach(() => test.setTimeout(120_000));
test.use({ actionTimeout: 30_000 });
expect.configure({ timeout: 20_000 }); // software WebGL is slow on busy machines

async function open(page: Page, tab: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?next');
  await expect(page.locator('#view canvas')).toBeVisible();
  await page.getByRole('tab', { name: tab }).click();
  await expect(page.locator(`#panel-${tab.toLowerCase()}`)).toBeVisible();
  return errors;
}
const shot = (page: Page, name: string, info: { project: { name: string } }) => page.screenshot({ path: `shots/tools-${name}-${info.project.name}.png` });

test('logo: source choice, upload, colour mode, error, No logo -> Star restores the size', async ({ page }, info) => {
  const errors = await open(page, 'Logo');
  const size = page.getByRole('slider', { name: 'Logo size' });
  await expect(page.getByRole('radio', { name: 'Star' })).toHaveAttribute('aria-checked', 'true');
  await expect(size).toHaveAttribute('aria-valuetext', 'Logo size 5 millimetres');
  await shot(page, 'logo-star', info);

  await size.focus();
  await page.keyboard.press('PageUp');
  await expect(size).toHaveAttribute('aria-valuetext', 'Logo size 10 millimetres');
  await page.getByRole('radio', { name: 'No logo' }).click();
  await expect(size).toBeDisabled();
  await page.getByRole('radio', { name: 'Star' }).click();
  await expect(size).toBeEnabled();
  await expect(size).toHaveAttribute('aria-valuetext', 'Logo size 10 millimetres');

  await page.getByRole('radio', { name: 'Your logo' }).click();
  await page.setInputFiles('input[type=file]', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  await shot(page, 'logo-error', info);

  await page.setInputFiles('input[type=file]', { name: 'club-crest.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.getByRole('button', { name: 'Replace logo' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'One thread colour' })).toBeVisible();
  await page.getByRole('radio', { name: 'Original' }).click();
  await expect(page.getByRole('radio', { name: 'Original' })).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'logo-uploaded', info);

  await page.getByRole('button', { name: 'Remove logo' }).click();
  await expect(page.getByRole('radio', { name: 'Star' })).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

test('colours: three groups, selection, contrast note, Logo thread hides with No logo', async ({ page }, info) => {
  const errors = await open(page, 'Colours');
  await expect(page.getByRole('radiogroup', { name: 'Cap colour' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Text thread' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Logo thread' })).toBeVisible();
  await shot(page, 'colours', info);

  await page.getByRole('radiogroup', { name: 'Cap colour' }).getByRole('radio', { name: 'White' }).click();
  await page.getByRole('radiogroup', { name: 'Text thread' }).getByRole('radio', { name: 'Cream' }).click();
  await expect(page.getByText('Cream on white will be hard to see.')).toBeVisible();
  await shot(page, 'colours-contrast', info);

  await page.getByRole('tab', { name: 'Logo' }).click();
  await page.getByRole('radio', { name: 'No logo' }).click();
  await page.getByRole('tab', { name: 'Colours' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Logo thread' })).toBeHidden();
  expect(errors).toEqual([]);
});

test('layout: four sliders with units, keyboard, help line', async ({ page }, info) => {
  const errors = await open(page, 'Layout');
  await expect(page.getByRole('slider')).toHaveCount(4);
  const spacing = page.getByRole('slider', { name: 'Letter spacing' });
  await expect(spacing).toHaveAttribute('aria-valuetext', 'Letter spacing 6 percent');
  await spacing.focus();
  await page.keyboard.press('ArrowRight');
  await expect(spacing).toHaveAttribute('aria-valuetext', 'Letter spacing 7 percent');
  await expect(page.getByRole('slider', { name: 'Letter height' })).toHaveAttribute('aria-valuetext', 'Letter height 8.6 millimetres');
  await expect(page.getByText('Flat')).toBeVisible();
  await expect(page.getByText('Sizes are real millimetres on the cap. The front area fits 100 × 60 mm.')).toBeAttached();
  await shot(page, 'layout', info);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});
