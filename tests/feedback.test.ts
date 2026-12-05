// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../src/ui/components/toast';
import { openSheet } from '../src/ui/components/sheet';
import { openPopover } from '../src/ui/components/popover';
import { announce } from '../src/ui/announce';

const key = (el: Element, k: string, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
const opener = () => { const b = document.createElement('button'); b.textContent = 'open'; document.body.append(b); b.focus(); return b; };
const setHidden = (v: boolean) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { document.querySelectorAll('dialog').forEach((d) => key(d, 'Escape')); toast.dismiss(); vi.runAllTimers(); vi.useRealTimers(); setHidden(false); document.body.innerHTML = ''; });

describe('announce', () => {
  it('fills one hidden polite live region, again for a repeated message', () => {
    announce('Made letters bigger');
    vi.advanceTimersByTime(60);
    const r = document.querySelector('[aria-live="polite"].sr-only')!;
    expect(r.textContent).toBe('Made letters bigger');
    announce('Made letters bigger');
    expect(r.textContent).toBe('');
    vi.advanceTimersByTime(60);
    expect(r.textContent).toBe('Made letters bigger');
    expect(document.querySelectorAll('.sr-only')).toHaveLength(1);
  });
});

describe('toast', () => {
  const live = () => document.querySelector('.toast');
  it('lasts 6 s, 8 s with an action, and a new one replaces the old', () => {
    toast.show({ msg: 'a' });
    vi.advanceTimersByTime(5900);
    expect(live()).not.toBeNull();
    vi.advanceTimersByTime(100 + 150);
    expect(live()).toBeNull();
    const run = vi.fn();
    toast.show({ msg: 'b', action: { label: 'Undo', run } });
    toast.show({ msg: 'c', action: { label: 'Undo', run } });
    expect(document.querySelectorAll('.toast')).toHaveLength(1);
    vi.advanceTimersByTime(7900);
    expect(live()).not.toBeNull();
    vi.advanceTimersByTime(100 + 150);
    expect(live()).toBeNull();
  });
  it('Undo runs the action and dismisses; alert uses role=alert', () => {
    const run = vi.fn();
    toast.show({ msg: 'x', action: { label: 'Undo', run } });
    (document.querySelector('.toast__btn') as HTMLButtonElement).click();
    expect(run).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(200);
    expect(live()).toBeNull();
    toast.show({ msg: 'boom', alert: true });
    expect(live()!.getAttribute('role')).toBe('alert');
  });
  it('pauses on hover, focus and hidden tab without resetting the remaining time', () => {
    toast.show({ msg: 'a' });
    vi.advanceTimersByTime(4000);
    live()!.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(60_000);
    expect(live()).not.toBeNull();
    live()!.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(1900);
    expect(live()).not.toBeNull();
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(live()).not.toBeNull();
    setHidden(false);
    live()!.dispatchEvent(new Event('focusin'));
    vi.advanceTimersByTime(60_000);
    expect(live()).not.toBeNull();
    live()!.dispatchEvent(new Event('focusout'));
    vi.advanceTimersByTime(100 + 150);
    expect(live()).toBeNull();
  });
  it('ms: 0 stays until dismissed', () => {
    toast.show({ msg: 'stuck', ms: 0 });
    vi.advanceTimersByTime(600_000);
    (document.querySelector('.toast__x') as HTMLButtonElement).click();
    vi.advanceTimersByTime(200);
    expect(live()).toBeNull();
  });
});

describe('sheet', () => {
  const mk = (onClose?: () => void) => {
    const o = opener();
    const body = document.createElement('div');
    body.innerHTML = '<button id="a">A</button><button id="b">B</button>';
    const s = openSheet({ title: 'Get files', body, opener: o, onClose });
    return { o, s, dlg: document.querySelector('dialog')! };
  };
  it('opens modal, labelled by its title, focus on the title', () => {
    const { dlg } = mk();
    expect(dlg.open).toBe(true);
    const t = document.querySelector('.sheet__title')!;
    expect(dlg.getAttribute('aria-labelledby')).toBe(t.id);
    expect(document.activeElement).toBe(t);
    expect(dlg.hasAttribute('data-open')).toBe(true);
  });
  it('Escape closes and returns focus to the opener; onClose fires once', () => {
    const onClose = vi.fn();
    const { o, dlg } = mk(onClose);
    key(dlg, 'Escape');
    key(dlg, 'Escape');
    expect(dlg.hasAttribute('data-open')).toBe(false);
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(o);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('backdrop click closes, inside click does not; X closes', () => {
    const a = mk();
    a.dlg.querySelector('#a')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).not.toBeNull();
    a.dlg.dispatchEvent(new MouseEvent('click', { bubbles: true })); // no pointerdown on the backdrop: a drag ending here
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).not.toBeNull();
    a.dlg.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    a.dlg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(a.o);
    const b = mk();
    (b.dlg.querySelector('.sheet__close') as HTMLButtonElement).click();
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).toBeNull();
  });
  it('traps Tab and Shift+Tab inside the dialog', () => {
    const { dlg } = mk();
    const close = dlg.querySelector<HTMLElement>('.sheet__close')!, last = dlg.querySelector<HTMLElement>('#b')!;
    last.focus();
    const fwd = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    last.dispatchEvent(fwd);
    expect(fwd.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    close.dispatchEvent(back);
    expect(document.activeElement).toBe(last);
    // title (tabindex -1): Shift+Tab wraps to the end, plain Tab is left to the browser
    (dlg.querySelector('.sheet__title') as HTMLElement).focus();
    const mid = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(mid);
    expect(mid.defaultPrevented).toBe(false);
  });
  it('sets --kb-inset from visualViewport while open and clears it after', () => {
    const l: Record<string, () => void> = {};
    const vv = { height: 500, offsetTop: 0, addEventListener: (n: string, f: () => void) => { l[n] = f; }, removeEventListener: () => {} };
    vi.stubGlobal('visualViewport', vv);
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const { dlg } = mk();
    expect(document.documentElement.style.getPropertyValue('--kb-inset')).toBe('300px');
    vv.height = 800; l.resize!();
    expect(document.documentElement.style.getPropertyValue('--kb-inset')).toBe('0px');
    key(dlg, 'Escape');
    vi.advanceTimersByTime(250);
    expect(document.documentElement.style.getPropertyValue('--kb-inset')).toBe('');
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
  });
});

describe('review fixes', () => {
  it('Escape in a menu inside a sheet closes only the menu', () => {
    const { dlg } = (() => { const o = opener(); openSheet({ title: 'S', body: document.createElement('div'), opener: o }); return { dlg: document.querySelector('dialog')! }; })();
    openPopover(dlg.querySelector<HTMLElement>('.sheet__close')!, [{ label: 'A', run() {} }]);
    key(dlg.querySelector('.menu')!, 'Escape');
    vi.advanceTimersByTime(300);
    expect(document.querySelector('.menu')).toBeNull();
    expect(document.querySelector('dialog')).not.toBeNull();
  });
  it('native close of the dialog cleans up and returns focus', () => {
    const o = opener(); const onClose = vi.fn();
    openSheet({ title: 'S', body: document.createElement('div'), opener: o, onClose });
    document.querySelector('dialog')!.dispatchEvent(new Event('close'));
    vi.advanceTimersByTime(250);
    expect(document.querySelector('dialog')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(o);
  });
  it('toast host moves into the open modal and back to body when it closes', () => {
    const o = opener(); openSheet({ title: 'S', body: document.createElement('div'), opener: o });
    toast.show({ msg: 'x' });
    expect(document.querySelector('dialog .toast-host')).not.toBeNull();
    key(document.querySelector('dialog')!, 'Escape');
    vi.advanceTimersByTime(250);
    expect(document.querySelector('.toast-host')!.parentElement).toBe(document.body);
    expect(document.querySelector('.toast')).not.toBeNull();
  });
  it('dismissing a focused toast returns focus to what had it', () => {
    const o = opener();
    toast.show({ msg: 'x', action: { label: 'Undo', run() {} } });
    const b = document.querySelector<HTMLElement>('.toast__btn')!;
    b.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: o }));
    b.focus();
    toast.dismiss();
    expect(document.activeElement).toBe(o);
  });
});

describe('popover', () => {
  const items = () => { const run = vi.fn(); return { run, list: [{ label: 'One', run }, { label: 'Two', checked: true, run: vi.fn() }, { label: 'Del', danger: true, run: vi.fn() }] }; };
  it('menu roles, first/checked item focused, arrows wrap, Esc returns focus', () => {
    const t = opener();
    openPopover(t, items().list);
    const m = document.querySelector('.menu')!;
    expect(m.getAttribute('role')).toBe('menu');
    expect([...m.children].map((c) => c.getAttribute('role'))).toEqual(['menuitem', 'menuitemradio', 'menuitem']);
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement!.textContent).toContain('Two');
    key(m, 'ArrowDown');
    expect(document.activeElement!.textContent).toContain('Del');
    key(m, 'ArrowDown');
    expect(document.activeElement!.textContent).toContain('One');
    key(m, 'ArrowUp');
    expect(document.activeElement!.textContent).toContain('Del');
    key(m, 'Home');
    expect(document.activeElement!.textContent).toContain('One');
    key(m, 'Escape');
    vi.advanceTimersByTime(150);
    expect(document.querySelector('.menu')).toBeNull();
    expect(document.activeElement).toBe(t);
    expect(t.getAttribute('aria-expanded')).toBe('false');
  });
  it('choosing an item closes, refocuses the trigger, then runs it', () => {
    const t = opener();
    const { run, list } = items();
    openPopover(t, list);
    (document.querySelector('.menu__item') as HTMLButtonElement).click();
    expect(run).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(t);
  });
  it('outside pointerdown closes without stealing focus; trigger toggles', () => {
    const t = opener();
    const other = opener();
    openPopover(t, items().list);
    other.focus();
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(150);
    expect(document.querySelector('.menu')).toBeNull();
    expect(document.activeElement).toBe(other);
    openPopover(t, items().list);
    openPopover(t, items().list);
    vi.advanceTimersByTime(150);
    expect(document.querySelector('.menu')).toBeNull();
  });
  it('mounts inside the trigger\'s dialog so it stays interactive over a modal sheet', () => {
    const o = opener();
    openSheet({ title: 'S', body: document.createElement('div'), opener: o });
    const t = document.querySelector<HTMLElement>('.sheet__close')!;
    openPopover(t, items().list);
    expect(document.querySelector('dialog .menu')).not.toBeNull();
  });
});
