import './toast.css';
import { h } from '../dom';
import { icon } from '../icons';

export interface ToastOpts { msg: string; action?: { label: string; run(): void }; ms?: number; alert?: boolean }

interface Live { el: HTMLElement; timer: number; left: number; started: number; hover: boolean; focus: boolean; off(): void }

const EXIT_MS = 150;
let host: HTMLElement | null = null;
let cur: Live | null = null;

function getHost(): HTMLElement {
  if (host?.isConnected) return host;
  host = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite', popover: 'manual' });
  document.body.append(host);
  return host;
}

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
  t.el.removeAttribute('data-open');
  setTimeout(() => t.el.remove(), EXIT_MS);
}

/**
 * Single toast: a new one replaces the old. WCAG 2.2.1: 6 s (8 s with an action), paused while hovered,
 * focused or in a hidden tab; `ms: 0` stays until closed with the dismiss button.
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
  const t: Live = { el, timer: 0, left: ms === 0 ? Infinity : ms, started: 0, hover: false, focus: false, off: () => {} };
  const onVis = () => sync(t);
  el.addEventListener('pointerenter', () => { t.hover = true; sync(t); });
  el.addEventListener('pointerleave', () => { t.hover = false; sync(t); });
  el.addEventListener('focusin', () => { t.focus = true; sync(t); });
  el.addEventListener('focusout', () => { t.focus = false; sync(t); });
  document.addEventListener('visibilitychange', onVis);
  t.off = () => document.removeEventListener('visibilitychange', onVis);
  cur = t;
  const hst = getHost();
  hst.append(el);
  // top layer keeps the toast above an open modal sheet; re-promote on every show
  try { hst.hidePopover(); hst.showPopover(); } catch { /* no popover API: fixed positioning + z-index */ }
  void el.offsetWidth; // commit the closed state so the transition runs
  el.setAttribute('data-open', '');
  sync(t);
  return { close: () => dismiss(el) };
}

export const toast = { show, dismiss: () => dismiss() };
