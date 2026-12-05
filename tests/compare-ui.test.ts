// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUB_STATE as STUB, stubApp, stubEngine } from './helpers';
import { createUI } from '../src/ui/index';
import { createDivider } from '../src/ui/compare/divider';
import { history } from '../src/ui/history';

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  document.body.innerHTML = '';
  const engine = stubEngine();
  const slot = { set: vi.fn(), get: vi.fn(() => engine.get()), setLogo: vi.fn(), setCustomFont: vi.fn(async () => {}), onReport: vi.fn(), onStatus: vi.fn(), drawFlat: vi.fn(), inkSize: vi.fn(), onChange: vi.fn() };
  (engine.compare.start as ReturnType<typeof vi.fn>).mockResolvedValue(slot);
  const ctx = createUI(document.body).mount(engine, stubApp());
  return { ctx, engine, slot };
}
afterEach(() => vi.unstubAllGlobals());

describe('compare session', () => {
  it('start routes edits to B, mode changes reach the engine, exit restores A', async () => {
    const { ctx, engine, slot } = setup();
    ctx.cmd.emit('compare', 'x');
    await tick();
    expect(engine.compare.start).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().compare).toEqual({ mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'b' });
    ctx.design().set({ capH: 9 });
    expect(slot.set).toHaveBeenCalledWith({ capH: 9 });
    expect(engine.set).not.toHaveBeenCalled();

    ctx.slots.compareStrip.querySelector<HTMLElement>('[data-value="ghost"]')!.click();
    expect(engine.compare.setMode).toHaveBeenLastCalledWith('ghost');
    expect(ctx.store.get().compare!.mode).toBe('ghost');
    expect(ctx.slots.stage.dataset.cmpMode).toBe('ghost');

    ctx.cmd.emit('compare-exit'); // B was edited: asks first
    await tick();
    document.querySelector<HTMLElement>('dialog .dsg__btn:not(.dsg__btn--primary)')!.click(); // Discard
    await new Promise((r) => setTimeout(r, 300));
    expect(engine.compare.stop).toHaveBeenCalled();
    expect(ctx.store.get().compare).toBeNull();
    ctx.design().set({ capH: 7 });
    expect(engine.set).toHaveBeenCalledWith({ capH: 7 }); // A again
    expect(ctx.slots.stage.querySelector('.cmpdiv, .cmplabs')).toBeNull();
  });

  it('label tap switches the edited side and snaps the wipe', async () => {
    const { ctx, engine, slot } = setup();
    ctx.cmd.emit('compare', 'x');
    await tick();
    ctx.slots.stage.querySelector<HTMLElement>('.cmplab--a')!.click();
    expect(ctx.store.get().compare).toMatchObject({ editing: 'a', split: 0.85 });
    expect(engine.compare.setSplit).toHaveBeenLastCalledWith(0.85);
    ctx.design().set({ capH: 5 });
    expect(slot.set).not.toHaveBeenCalled();
  });

  it('starts without 3D and draws both sides in Artwork', async () => {
    const { ctx, engine, slot } = setup();
    ctx.store.set({ scene: 'failed' });
    ctx.cmd.emit('compare', 'x');
    await tick();
    expect(engine.compare.start).toHaveBeenCalled();
    expect(ctx.store.get().compare).not.toBeNull();
    await new Promise((r) => setTimeout(r, 50)); // rAF
    expect(ctx.slots.stage.querySelector<HTMLElement>('.cmpart')!.hidden).toBe(false);
    expect(slot.drawFlat).toHaveBeenCalled();
    expect(engine.drawFlat).toHaveBeenCalled();
  });

  it('a start that throws after the UI was added is fully torn down', async () => {
    const { ctx, engine } = setup();
    (engine.compare.setSplit as ReturnType<typeof vi.fn>).mockImplementationOnce(() => { throw new Error('late'); });
    ctx.cmd.emit('compare', 'x');
    await tick();
    expect(ctx.store.get().compare).toBeNull();
    expect(ctx.slots.stage.querySelector('.cmpdiv, .cmplabs')).toBeNull();
    expect(engine.compare.stop).toHaveBeenCalled();
    ctx.design().set({ capH: 3 });
    expect(engine.set).toHaveBeenCalledWith({ capH: 3 });
  });

  it('a label tap in ghost mode shows that side', async () => {
    const { ctx, engine } = setup();
    ctx.cmd.emit('compare', 'x');
    await tick();
    ctx.slots.compareStrip.querySelector<HTMLElement>('[data-value="ghost"]')!.click();
    ctx.slots.stage.querySelector<HTMLElement>('.cmplab--a')!.click();
    expect(engine.compare.setGhost).toHaveBeenLastCalledWith(0);
    expect(ctx.store.get().compare).toMatchObject({ editing: 'a', ghost: 0 });
  });

  it('a failed start leaves A as the target', async () => {
    const { ctx, engine } = setup();
    (engine.compare.start as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('nope'));
    ctx.cmd.emit('compare', 'x');
    await tick();
    expect(ctx.store.get().compare).toBeNull();
  });
});

describe('divider', () => {
  it('is a keyboard slider with aria-valuetext', () => {
    const on = vi.fn();
    const d = createDivider({ value: 0.5, onChange: on });
    const key = (k: string) => d.knob.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true }));
    expect(d.knob.getAttribute('role')).toBe('slider');
    expect(d.knob.getAttribute('aria-valuetext')).toBe('50 percent');
    key('ArrowRight'); expect(on).toHaveBeenLastCalledWith(0.55);
    key('ArrowLeft'); key('ArrowLeft'); expect(d.knob.getAttribute('aria-valuenow')).toBe('45');
    key('End'); expect(d.knob.getAttribute('aria-valuetext')).toBe('100 percent');
    key('Enter'); expect(d.knob.getAttribute('aria-valuenow')).toBe('50');
  });
});

describe('compare decisions', () => {
  it('undo/redo follow the edited side, and Save asks which to keep', async () => {
    history.forSide('a').clear(); history.forSide('b').clear();
    const { ctx } = setup();
    ctx.cmd.emit('compare', 'x');
    await tick();
    ctx.design().set({ capH: 9 }); // B
    expect(ctx.store.get().canUndo).toBe(true);
    ctx.slots.stage.querySelector<HTMLElement>('.cmplab--a')!.click();
    expect(ctx.store.get().canUndo).toBe(false);
    expect(document.querySelector('.topbar__heading')!.textContent).toBe('Editing A');
    ctx.cmd.emit('save');
    expect(document.querySelector('dialog .sheet__title')!.textContent).toBe('Keep which design?');
  });

  it('table: rows for each failing code, the better cell is bold', async () => {
    const { feed, compareTable } = await import('../src/ui/compare/table');
    const rep = (fail: boolean) => ({ pass: !fail, inkW: 90, inkH: 12, findings: fail ? [{ level: 'FAIL' as const, code: 'too-big' as const, part: 'text' as const, msg: '' }] : [] });
    feed('a', rep(true), () => ({ ...STUB }));
    feed('b', rep(false), () => ({ ...STUB }));
    const t = compareTable();
    expect(t.querySelectorAll('tbody tr')).toHaveLength(3); // Overall, Size, too-big
    expect(t.querySelector('tbody tr:first-child td:last-child')!.hasAttribute('data-best')).toBe(true);
    expect(t.querySelector('tbody tr:first-child td')!.textContent).toBe('1 to fix');
  });
});
