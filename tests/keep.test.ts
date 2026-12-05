// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { EngineX } from '../src/engine/controller';
import type { CustomFont, DesignState, LogoAsset } from '../src/engine/types';
import { clamp, DEFAULTS } from '../src/state';
import { closeStorage } from '../src/storage';
import { confirmDiscard, openKeep } from '../src/ui/compare/keep';
import { history } from '../src/ui/history';
import { session } from '../src/ui/menus';
import { createStore } from '../src/ui/store';
import type { Ctx, DesignTarget } from '../src/ui/types';

function fakeEngine(text: string) {
  let state: DesignState = { ...DEFAULTS, text };
  let logo: LogoAsset | null = null, font: CustomFont | null = null;
  return {
    get: () => ({ ...state }), set: (p: Partial<DesignState>) => { state = clamp({ ...state, ...p }); },
    setLogo: (a: LogoAsset | null) => { logo = a; }, setCustomFont: async (f: CustomFont | null) => { font = f; },
    onChange: () => {}, onReport: () => {}, onStatus: () => {}, reportError: vi.fn(), getAssets: () => ({ logo, font }),
    exports: { thumbnail: async () => new Blob(['t'], { type: 'image/png' }) },
  } as unknown as EngineX;
}
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms)); // the sheet closes after 200 ms

async function setup() {
  document.body.innerHTML = '';
  await closeStorage();
  globalThis.indexedDB = new IDBFactory();
  const engine = fakeEngine('AAA'), app = createApp(engine);
  const ctx = { engine, app, store: createStore() } as unknown as Ctx;
  const b: DesignTarget = { get: () => ({ ...DEFAULTS, text: 'BBB' }), assets: () => ({ logo: null, font: null }) } as unknown as DesignTarget;
  const leave = vi.fn();
  Object.assign(session, { id: null, name: 'My design' });
  return { ctx, engine, app, b, leave };
}
const click = (name: RegExp) => [...document.querySelectorAll<HTMLElement>('dialog button')].find((x) => name.test(x.textContent ?? ''))!.click();

beforeEach(() => { history.forSide('a').clear(); history.forSide('b').clear(); });

describe('Keep sheet', () => {
  it('Keep B makes B current and moves unsaved A to "Unsaved work"', async () => {
    const { ctx, engine, app, b, leave } = await setup();
    ctx.store.set({ canUndo: true });
    history.forSide('a').record({ state: engine.get(), assets: { logo: null, font: null } }, 'x');
    openKeep(ctx, { a: 'My design', b: 'Copy', bTarget: b, bId: null, leave }, document.body);
    click(/^Keep B/);
    await vi.waitFor(() => expect(session.name).toBe('Copy'), { timeout: 3000 }); // last step of the flow
    expect(engine.get().text).toBe('BBB');
    expect(leave).toHaveBeenCalledTimes(1);
    const saved = await app.listDesigns();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toMatch(/^Unsaved work /);
    expect((await app.readDesign(saved[0]!.id)).state.text).toBe('AAA');
    expect(session).toMatchObject({ id: null, name: 'Copy' });
    expect(history.forSide('a').canUndo()).toBe(false);
    expect(ctx.store.get().canUndo).toBe(false);
  });

  it('Keep A leaves B behind and saves nothing', async () => {
    const { ctx, engine, app, b, leave } = await setup();
    openKeep(ctx, { a: 'My design', b: 'Copy', bTarget: b, bId: null, leave }, document.body);
    click(/^Keep A/);
    await wait();
    expect(engine.get().text).toBe('AAA');
    expect(leave).toHaveBeenCalledTimes(1);
    expect(await app.listDesigns()).toHaveLength(0);
  });

  it('Cancel does nothing', async () => {
    const { ctx, engine, b, leave } = await setup();
    openKeep(ctx, { a: 'My design', b: 'Copy', bTarget: b, bId: null, leave }, document.body);
    click(/^Cancel/);
    await wait();
    expect(leave).not.toHaveBeenCalled();
    expect(engine.get().text).toBe('AAA');
  });
});

describe('Keep B failures and re-entry', () => {
  it('a failing restoreAssets keeps B intact, A unchanged, and the comparison open', async () => {
    const { ctx, engine, app, b, leave } = await setup();
    vi.spyOn(app, 'restoreAssets').mockRejectedValueOnce(new Error('bad logo'));
    openKeep(ctx, { a: 'My design', b: 'Copy', bTarget: b, bId: null, leave }, document.body);
    click(/^Keep B/);
    await vi.waitFor(() => expect(document.querySelector('.toast[role=alert]')).not.toBeNull(), { timeout: 3000 });
    expect(leave).not.toHaveBeenCalled();
    expect(engine.get().text).toBe('AAA');
    expect(session.name).toBe('My design');
  });

  it('a second Keep B while one runs saves "Unsaved work" once', async () => {
    const { ctx, app, b, leave } = await setup();
    for (let i = 0; i < 2; i++) openKeep(ctx, { a: 'My design', b: 'Copy', bTarget: b, bId: null, leave }, document.body);
    document.querySelectorAll('dialog').forEach((d) => [...d.querySelectorAll<HTMLElement>('button')].find((x) => /^Keep B/.test(x.textContent ?? ''))!.click());
    await vi.waitFor(() => expect(leave).toHaveBeenCalled(), { timeout: 3000 });
    await wait();
    expect(leave).toHaveBeenCalledTimes(1);
    expect(await app.listDesigns()).toHaveLength(1);
  });
});

describe('Discard B? confirm', () => {
  it('resolves with the button pressed and focuses the title on open', async () => {
    const p = confirmDiscard(document.body);
    expect(document.querySelector('dialog')!.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Discard B?');
    click(/^Keep…/);
    expect(await p).toBe('keep');
    const q = confirmDiscard(document.body);
    click(/^Discard$/);
    expect(await q).toBe('discard');
  });
});
