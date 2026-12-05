// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULTS } from '../src/state';
import type { Assets, Ctx, DesignState } from '../src/ui/types';
import { mount as mountLogo, sourceOf } from '../src/ui/tools/logo';
import { mount as mountColours } from '../src/ui/tools/colours';
import { ROWS, fromState, toState, mount as mountLayout } from '../src/ui/tools/layout';

afterEach(() => document.body.replaceChildren());

const tick = () => new Promise((r) => setTimeout(r, 0));
const png = (): NonNullable<Assets['logo']> => ({
  asset: { kind: 'png', aspect: 1, warnings: ['Low resolution'] },
  blob: { bytes: new ArrayBuffer(4), type: 'image/png', name: 'crest.png' },
});

function fake(parse: () => Promise<NonNullable<Assets['logo']>> = async () => png()) {
  let state: DesignState = { ...DEFAULTS };
  let assets: Assets = { logo: null, font: null };
  let report = () => {};
  const sets: Partial<DesignState>[] = [];
  const panels = Object.fromEntries(['text', 'logo', 'colours', 'layout', 'check'].map((t) => [t, document.createElement('div')]));
  document.body.append(...Object.values(panels));
  const design = {
    get: () => state, set: (p: Partial<DesignState>) => { sets.push(p); state = { ...state, ...p }; },
    onReport: (cb: () => void) => { report = cb; }, drawFlat: () => {}, inkSize: () => ({ w: 0, h: 0 }),
    assets: () => assets, setAssets: async (a: Partial<Assets>) => { assets = { ...assets, ...a }; },
  };
  const ctx = { app: { parseLogo: vi.fn(parse) }, store: { subscribe: () => () => {} }, slots: { panels }, design: () => design } as unknown as Ctx;
  return { ctx, panels, sets, report: () => report(), state: () => state, assets: () => assets };
}
const radio = (root: HTMLElement, group: string, label: string) =>
  [...root.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${group}"] [role=radio]`)].find((b) => b.textContent === label || b.getAttribute('aria-label') === label)!;

describe('logo tool', () => {
  it('No logo remembers the size and Star restores it', async () => {
    const f = fake();
    f.ctx.design().set({ logoSize: 12 });
    mountLogo(f.ctx);
    radio(f.panels.logo!, 'Logo source', 'No logo').click();
    expect(f.state().logoSize).toBe(0);
    radio(f.panels.logo!, 'Logo source', 'Star').click();
    await tick();
    expect(f.state().logoSize).toBe(12);
  });
  it('uploads through parseLogo + setAssets, then Remove clears it', async () => {
    const f = fake();
    mountLogo(f.ctx);
    const input = f.panels.logo!.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'crest.png')] });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(f.assets().logo?.blob.name).toBe('crest.png');
    expect(f.state().logoOriginal).toBe(false);
    expect(f.panels.logo!.textContent).toContain('Low resolution');
    expect(f.panels.logo!.textContent).toContain('1–6 thread colours');
    expect(radio(f.panels.logo!, 'Logo colours', 'Original')).toBeTruthy();
    f.panels.logo!.querySelector<HTMLButtonElement>('button[aria-label="Remove logo"]')!.click();
    await tick();
    expect(f.assets().logo).toBeNull();
  });
  it('shows the error under the tile when the file is rejected', async () => {
    const f = fake(async () => { throw new Error('nope'); });
    mountLogo(f.ctx);
    const input = f.panels.logo!.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'bad.gif')] });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(f.panels.logo!.querySelector('[role=alert]')!.textContent).toBe('nope');
    expect(f.assets().logo).toBeNull();
  });
  it('undo removing the uploaded logo switches the panel back to Star', async () => {
    const f = fake();
    mountLogo(f.ctx);
    const input = f.panels.logo!.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'crest.png')] });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(radio(f.panels.logo!, 'Logo source', 'Your logo').getAttribute('aria-checked')).toBe('true');
    await f.ctx.design().setAssets({ logo: null });
    f.report();
    expect(radio(f.panels.logo!, 'Logo source', 'Star').getAttribute('aria-checked')).toBe('true');
  });
  it('sourceOf', () => {
    const a: Assets = { logo: null, font: null };
    expect(sourceOf({ ...DEFAULTS, logoSize: 0 }, { logo: png(), font: null })).toBe('none');
    expect(sourceOf(DEFAULTS, { logo: png(), font: null })).toBe('logo');
    expect(sourceOf(DEFAULTS, a)).toBe('star');
    expect(sourceOf(DEFAULTS, a, 'logo')).toBe('logo');
  });
});

describe('colours tool', () => {
  it('writes each thread colour and hides Logo thread without a logo', () => {
    const f = fake();
    mountColours(f.ctx);
    const logoBox = () => f.panels.colours!.querySelector<HTMLElement>('[aria-label="Logo thread"]')!.closest<HTMLElement>('.swatches')!;
    radio(f.panels.colours!, 'Cap colour', 'Black').click();
    expect(f.sets.at(-1)).toEqual({ capColor: '#111111' });
    radio(f.panels.colours!, 'Text thread', 'Red').click();
    expect(f.sets.at(-1)).toEqual({ textColor: '#c62828' });
    expect(logoBox().hidden).toBe(false);
    f.ctx.design().set({ logoSize: 0 });
    radio(f.panels.colours!, 'Cap colour', 'Navy').click();
    expect(logoBox().hidden).toBe(true);
  });
});

describe('layout tool', () => {
  it('letter spacing is shown in percent and stored in em', () => {
    const r = ROWS.find((x) => x.key === 'tracking')!;
    expect(fromState(r, { ...DEFAULTS, tracking: 0.06 }, 'tracking')).toBe(6);
    expect(toState(r, 6)).toBe(0.06);
    const f = fake();
    mountLayout(f.ctx);
    const range = f.panels.layout!.querySelector<HTMLInputElement>('input[aria-valuetext^="Letter spacing"]')!;
    expect(range.getAttribute('aria-valuetext')).toBe('Letter spacing 6 percent');
    range.value = '10'; range.dispatchEvent(new Event('input'));
    expect(f.sets.at(-1)).toEqual({ tracking: 0.1 });
    expect(f.panels.layout!.querySelectorAll('input[type=range]')).toHaveLength(4);
  });
});
