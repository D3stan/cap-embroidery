import './toast.css';
import { h } from '../dom';
import { icon } from '../icons';

export interface ToastOpts { msg: string; action?: { label: string; run(): void }; ms?: number; alert?: boolean }

interface Live { prev: Element | null; el: HTMLElement; timer: number; left: number; started: number; hover: boolean; focus: boolean; off(): void }

const EXIT_MS = 150;
let host: HTMLElement | null = null;
let cur: Live | null = null;

function getHost(): HTMLElement {
  host ??= h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite', popover: 'manual' });
  if (!host.isConnected) document.body.append(host);
  return host;
}

// sheets are the only dialogs in the app and are always modal
const topModal = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('dialog[open]')].pop() ?? null;

/** Move the host into the top-most modal dialog (else body): content outside a modal is inert, so Undo would be unclickable. */
export function rehome(): void {
  const hst = getHost();
  (topModal() ?? document.body).append(hst);
  // top layer keeps the toast above the scrim; re-promote after every move (moving hides a popover)
  try { hst.hidePopover(); hst.showPopover(); } catch { /* no popover API: fixed positioning + z-index */ }
}
if (typeof document !== 'undefined' && document.body) rehome(); // exists before the first toast so its insertion is announced

const paused = (t: Live) => t.hover || t.focus || document.hidden;

/** Re-evaluate the countdown after any pause/resume signal; elapsed time is banked so a pause never resets it. */
function sync(t: Live): void {
  if (t.started) { t.left -= Date.now() - t.started; t.started = 0; clearTimeout(t.timer); }
  if (paused(t) || t.left === Infinity) return;
  t.started = Date.now();
  t.timer = window.setTimeout(() => dismiss(t.el), Math.max(t.left, 0));
}

function dismiss(el?: HTMLElement): void {
  const t = cur;
  if (!t || (el && t.el !== el)) return;
  cur = null;
  clearTimeout(t.timer);
  t.off();
  if (t.el.contains(document.activeElement)) { // don't strand focus on a node that is about to vanish
    const back = t.prev instanceof HTMLElement && t.prev.isConnected && !t.el.contains(t.prev) ? t.prev : topModal()?.querySelector<HTMLElement>('[tabindex="-1"]');
    back?.focus();
  }
  t.el.removeAttribute('data-open');
  setTimeout(() => t.el.remove(), EXIT_MS);
}

/**
 * Single toast: a new one replaces the old. WCAG 2.2.1: 6 s (8 s with an action), paused while hovered,
 * focused or in a hidden tab; `ms: 0` stays until closed with the dismiss button.
 * An action with no other path (e.g. undo of a delete) MUST use `ms: 0`, so the time limit never removes the only way back.
 */
function show(o: ToastOpts): { close(): void } {
  if (cur) { clearTimeout(cur.timer); cur.off(); cur.el.remove(); cur = null; }
  const ms = o.ms ?? (o.action ? 8000 : 6000);
  const act = o.action;
  const x = h('button', { type: 'button', class: 'toast__btn toast__x', 'aria-label': 'Dismiss', onclick: () => dismiss(el) });
  x.innerHTML = icon('close', 20);
  const el = h('div', { class: 'toast', role: o.alert ? 'alert' : null },
    h('span', { class: 'toast__msg' }, o.msg),
    act && h('button', { type: 'button', class: 'toast__btn', onclick: () => { dismiss(el); act.run(); } }, act.label),
    ms === 0 && x,
  );
  const t: Live = { el, timer: 0, left: ms === 0 ? Infinity : ms, started: 0, hover: false, focus: false, prev: null, off: () => {} };
  const onVis = () => sync(t);
  el.addEventListener('pointerenter', () => { t.hover = true; sync(t); });
  el.addEventListener('pointerleave', () => { t.hover = false; sync(t); });
  el.addEventListener('focusin', (e) => { if (!t.focus) t.prev = e.relatedTarget as Element | null; t.focus = true; sync(t); });
  el.addEventListener('focusout', () => { t.focus = false; sync(t); });
  document.addEventListener('visibilitychange', onVis);
  t.off = () => document.removeEventListener('visibilitychange', onVis);
  cur = t;
  rehome(); // host is in the top layer before the toast is inserted, so screen readers announce it
  getHost().append(el);
  void el.offsetWidth; // commit the closed state so the transition runs
  el.setAttribute('data-open', '');
  sync(t);
  return { close: () => dismiss(el) };
}

export const toast = { show, dismiss: () => dismiss() };
