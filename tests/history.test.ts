// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../src/ui/store';
import { createStack, history, mount } from '../src/ui/history';
import type { Assets, Cmd, Ctx, DesignState, DesignTarget } from '../src/ui/types';

const snap = (n: number) => ({ state: { n } as unknown as DesignState, assets: { logo: null, font: null } as Assets });

describe('stack', () => {
  it('coalesces the same key within 1 s, not across keys or gaps', () => {
    let t = 0;
    const s = createStack(50, () => t);
    s.record(snap(0), 'text'); t = 300; s.record(snap(1), 'text'); t = 600; s.record(snap(2), 'text');
    t = 700; s.record(snap(3), 'capH');
    t = 2000; s.record(snap(4), 'capH');
    expect([1, 2, 3].map(() => s.undo(snap(9))?.state)).toEqual([{ n: 4 }, { n: 3 }, { n: 0 }]);
    expect(s.undo(snap(9))).toBeUndefined();
  });
  it('caps at 50 and clears redo on a new change', () => {
    const s = createStack();
    for (let i = 0; i < 60; i++) s.record(snap(i), '');
    let n = 0;
    while (s.undo(snap(0))) n++;
    expect(n).toBe(50);
    expect(s.canRedo()).toBe(true);
    s.record(snap(1), '');
    expect(s.canRedo()).toBe(false);
  });
});

function setup() {
  const a = { capH: 0 } as Record<string, unknown>;
  let assets: Assets = { logo: null, font: null };
  const target = {
    get: () => ({ ...a }) as unknown as DesignState,
    set: (p: Record<string, unknown>) => void Object.assign(a, p),
    assets: () => ({ logo: assets.logo && { ...assets.logo }, font: assets.font && { ...assets.font } }),
    setAssets: async (p: Partial<Assets>) => void (assets = { ...assets, ...p }),
  } as unknown as DesignTarget;
  const store = createStore();
  const on = new Map<Cmd, (x?: unknown) => void>();
  const ctx = { store, design: () => target, cmd: { on: (c: Cmd, f: () => void) => on.set(c, f), emit: (c: Cmd) => on.get(c)?.() } } as unknown as Ctx;
  history.forSide('a').clear(); history.forSide('b').clear();
  mount(ctx);
  return { ctx, a, store, getAssets: () => assets };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('mount', () => {
  it('undo/redo via cmd and Ctrl/Cmd+Z, sets store flags', async () => {
    const { ctx, a, store } = setup();
    ctx.design().set({ capH: 1 });
    expect(store.get().canUndo).toBe(true);
    ctx.cmd.emit('undo'); await tick();
    expect(a.capH).toBe(0);
    expect(store.get()).toMatchObject({ canUndo: false, canRedo: true });
    dispatchEvent(new KeyboardEvent('keydown', { key: 'z', shiftKey: true, ctrlKey: true }));
    await tick();
    expect(a.capH).toBe(1);
    dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true }));
    await tick();
    expect(a.capH).toBe(0);
  });
  it('ignores the shortcut in text inputs', async () => {
    const { ctx, a } = setup();
    ctx.design().set({ capH: 1 });
    const input = document.createElement('input'); input.type = 'text'; document.body.append(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    await tick();
    expect(a.capH).toBe(1);
  });
  it('restores assets', async () => {
    const { ctx, getAssets } = setup();
    const logo = { asset: {}, blob: {} } as unknown as NonNullable<Assets['logo']>;
    await ctx.design().setAssets({ logo });
    expect(getAssets().logo?.asset).toBe(logo.asset);
    ctx.cmd.emit('undo'); await tick();
    expect(getAssets().logo).toBeNull();
    ctx.cmd.emit('redo'); await tick();
    expect(getAssets().logo?.asset).toBe(logo.asset);
  });
  it('does not re-apply unchanged assets on undo', async () => {
    const { ctx } = setup();
    const spy = vi.spyOn(ctx.design(), 'setAssets');
    ctx.design().set({ capH: 1 });
    ctx.cmd.emit('undo'); await tick();
    expect(spy).not.toHaveBeenCalled();
  });
  it('merges set() calls during an upload into the asset step', async () => {
    const { ctx, a } = setup();
    const logo = { asset: {}, blob: {} } as unknown as NonNullable<Assets['logo']>;
    await ctx.design().setAssets({ logo });
    ctx.design().set({ capH: 5 }); // same microtask window as the upload's resolution
    await tick();
    ctx.design().set({ capH: 6 });
    ctx.cmd.emit('undo'); await tick();
    expect(a.capH).toBe(5);
    ctx.cmd.emit('undo'); await tick();
    ctx.cmd.emit('undo'); await tick();
    expect(history.forSide('a').canUndo()).toBe(false);
  });
  it('skips no-op sets', () => {
    const { ctx, store } = setup();
    ctx.design().set({ capH: 0 });
    expect(store.get().canUndo).toBe(false);
  });
  it('does not record while restoring', async () => {
    const { ctx, a } = setup();
    const logo = { asset: {}, blob: {} } as unknown as NonNullable<Assets['logo']>;
    await ctx.design().setAssets({ logo });
    await tick();
    ctx.cmd.emit('undo'); // async restore in flight
    ctx.design().set({ capH: 9 });
    await tick();
    expect(history.forSide('a').canUndo()).toBe(false);
  });
  it('breakBurst splits a burst; Ctrl+Y and KeyZ code work', async () => {
    const { ctx, a } = setup();
    ctx.design().set({ capH: 1 });
    history.breakBurst();
    ctx.design().set({ capH: 2 });
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'я', ctrlKey: true }));
    await tick();
    expect(a.capH).toBe(1);
    dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
    await tick();
    expect(a.capH).toBe(2);
  });
  it('keeps one history per side', () => {
    const { ctx, store } = setup();
    ctx.design().set({ capH: 1 });
    store.set({ compare: { mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'b' } });
    expect(store.get().canUndo).toBe(false);
    expect(history.forSide('a').canUndo()).toBe(true);
    store.set({ compare: { mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'a' } });
    expect(store.get().canUndo).toBe(true);
    store.set({ compare: null });
    expect(history.forSide('b').canUndo()).toBe(false);
  });
});
