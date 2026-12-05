// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppApi, Engine } from '../src/engine/types';
import { createUI } from '../src/ui/index';
import { createShell } from '../src/ui/shell';
import { createStore } from '../src/ui/store';
import { mount as mountTabs } from '../src/ui/tabs';
import { mount as mountTopbar, setDesignName, setGetFiles } from '../src/ui/topbar';
import { initViewport, onKeyboard } from '../src/ui/viewport';
import type { Cmd, Ctx } from '../src/ui/types';

const media = (compact: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width') ? compact : false, addEventListener() {} }));

function setup(compact = true, bars?: { shell: number; top: number; tabs: number }) {
  media(compact);
  document.body.innerHTML = '';
  const sh = createShell(document.body);
  if (bars) {
    const def = (e: HTMLElement, k: string, v: number) => Object.defineProperty(e, k, { value: v });
    def(sh.el, 'clientHeight', bars.shell); def(sh.topbar, 'offsetHeight', bars.top); def(sh.tabs, 'offsetHeight', bars.tabs);
  }
  const store = createStore();
  const on = new Map<Cmd, (a?: unknown) => void>();
  const emit = vi.fn((c: Cmd, a?: unknown) => on.get(c)?.(a));
  const ctx = { store, cmd: { on: (c: Cmd, f: (a?: unknown) => void) => void on.set(c, f), emit }, slots: { topbar: sh.topbar } } as unknown as Ctx;
  mountTopbar(ctx);
  mountTabs(ctx, sh);
  return { sh, store, emit };
}

describe('shell + tabs + topbar', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows one tabpanel at a time with roving tabindex', () => {
    const { sh, store } = setup();
    const tabs = [...sh.tabs.querySelectorAll<HTMLElement>('[role=tab]')];
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    store.set({ tool: 'colours' });
    expect(sh.panels.colours.hidden).toBe(false);
    expect(sh.panels.text.hidden).toBe(true);
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(tabs[2].getAttribute('aria-controls')).toBe('panel-colours');
  });
  it('arrow keys move and select; re-tapping the active tab toggles the detent', () => {
    const { sh, store } = setup();
    const tab = (t: string) => sh.tabs.querySelector<HTMLElement>(`#tab-${t}`)!;
    tab('text').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(store.get().tool).toBe('check'); // wraps
    tab('check').click();
    expect(store.get().detent).toBe('expanded');
    expect(tab('check').getAttribute('aria-expanded')).toBe('true');
  });
  it('re-tapping the selected tab does nothing at >= 768 px', () => {
    const { sh, store } = setup(false);
    const tab = sh.tabs.querySelector<HTMLElement>('#tab-text')!;
    tab.click();
    expect(store.get().detent).toBe('compact');
    expect(tab.hasAttribute('aria-expanded')).toBe(false);
  });
  it('detents: 99 + 90 px bars on 844 px give stage 360 / 229', () => {
    const { sh, store } = setup(true, { shell: 844, top: 99, tabs: 90 });
    expect(sh.el.style.getPropertyValue('--stage-h')).toBe('360px');
    store.set({ detent: 'expanded' });
    expect(sh.el.style.getPropertyValue('--stage-h')).toBe('229px');
  });
  it('tab bar is a labelled tablist; empty tabpanels are focusable', () => {
    const { sh } = setup();
    expect(sh.tabs.tagName).toBe('DIV');
    expect(sh.tabs.getAttribute('role')).toBe('tablist');
    expect(sh.panels.text.getAttribute('tabindex')).toBe('0');
  });
  it('setDesignName and setGetFiles update the top bar', () => {
    const { sh, emit } = setup();
    setDesignName('Weekend Club');
    expect(sh.topbar.querySelector('.topbar__name')!.textContent).toContain('Weekend Club');
    setGetFiles({ disabled: true, reason: 'Add text or a logo' });
    const b = sh.topbar.querySelector<HTMLElement>('.topbar__btn--primary')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.title).toBe('Add text or a logo');
    b.click();
    expect(emit).not.toHaveBeenCalled();
  });
  it('badge shows the fail count with an accessible name', () => {
    const { sh, store } = setup();
    store.set({ fails: 2 });
    expect(sh.tabs.querySelector('#tab-check')!.getAttribute('aria-label')).toBe('Check, 2 things to fix');
    expect(sh.tabs.querySelector<HTMLElement>('.tab__badge')!.hidden).toBe(false);
  });
  it('top bar emits cmds, honours aria-disabled, swaps to the compare variant', () => {
    const { sh, store, emit } = setup();
    const btn = (n: string) => sh.topbar.querySelector<HTMLElement>(`[aria-label^="${n}"]`)!;
    btn('Undo').click();
    expect(emit).not.toHaveBeenCalled(); // history empty
    store.set({ canUndo: true });
    btn('Undo').click();
    expect(emit).toHaveBeenCalledWith('undo', undefined);
    sh.topbar.querySelector<HTMLElement>('.topbar__name')!.click();
    expect(emit.mock.calls.at(-1)![0]).toBe('design-menu');
    expect(emit.mock.calls.at(-1)![1]).toBeInstanceOf(HTMLElement);
    store.set({ compare: { mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'a' } });
    const rows = sh.topbar.querySelectorAll<HTMLElement>('.topbar__row');
    expect([rows[0].hidden, rows[1].hidden]).toEqual([true, false]);
  });
});

describe('viewport', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('a visualViewport resize while a field is focused sets --vvh and data-kb', () => {
    const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal('visualViewport', vv);
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    document.body.innerHTML = '';
    const shell = document.createElement('div');
    const input = document.createElement('input');
    shell.append(input);
    document.body.append(shell);
    const seen: boolean[] = [];
    onKeyboard((o) => seen.push(o));
    const off = initViewport(shell);
    input.focus();
    vv.height = 553;
    vv.dispatchEvent(new Event('resize'));
    expect(shell.style.getPropertyValue('--vvh')).toBe('553px');
    expect(shell.dataset.kb).toBe('open');
    input.blur();
    off();
    expect(shell.style.getPropertyValue('--vvh')).toBe('');
    expect(shell.dataset.kb).toBeUndefined();
    expect(seen).toEqual([true, false]);
  });
  it('onKeyboard unsubscribes; fields inside a dialog are ignored', () => {
    const vv = Object.assign(new EventTarget(), { height: 500, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    document.body.innerHTML = '<div id="s"></div><dialog><input id="d"></dialog>';
    const shell = document.getElementById('s')!;
    const cb = vi.fn();
    const off = onKeyboard(cb);
    off();
    const stop = initViewport(shell);
    document.getElementById('d')!.focus();
    vv.dispatchEvent(new Event('resize'));
    expect(cb).not.toHaveBeenCalled();
    expect(shell.style.getPropertyValue('--vvh')).toBe('');
    stop();
  });
  it('the composition root mirrors the keyboard into store.kb', () => {
    media(true);
    const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    document.body.innerHTML = '';
    const engine = { onStatus() {}, onReport() {}, onError() {}, onChange() {}, drawFlat() {}, inkSize: () => ({ w: 0, h: 0 }), getView: () => 'front', get: () => ({ text: '', capColor: '#000000', textColor: '#ffffff' }) } as unknown as Engine; // the stage subscribes at mount
    const ctx = createUI(document.body).mount(engine, {} as AppApi);
    const input = document.createElement('input');
    ctx.slots.panels.text.append(input);
    input.focus();
    vv.height = 500;
    vv.dispatchEvent(new Event('resize'));
    expect(ctx.store.get().kb).toBe(true);
  });
});
