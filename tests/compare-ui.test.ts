// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubApp, stubEngine } from './helpers';
import { createUI } from '../src/ui/index';
import { createDivider } from '../src/ui/compare/divider';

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

    ctx.cmd.emit('compare-exit');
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

  it('stays out of compare when 3D failed', async () => {
    const { ctx, engine } = setup();
    ctx.store.set({ scene: 'failed' });
    ctx.cmd.emit('compare', 'x');
    await tick();
    expect(engine.compare.start).not.toHaveBeenCalled();
    expect(ctx.store.get().compare).toBeNull();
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
