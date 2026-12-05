import './popover.css';
import { h } from '../dom';
import { icon } from '../icons';

export interface MenuItem { label: string; run(): void; checked?: boolean; danger?: boolean; hint?: string }

const EXIT_MS = 100;
const GAP = 6;
let cur: { trigger: HTMLElement; close(refocus?: boolean): void } | null = null;

let uid = 0;

/** Close the open popover if its trigger lives inside `root` (a closing sheet). */
export function closePopoverWithin(root: Element): void {
  if (cur && root.contains(cur.trigger)) cur.close(false);
}

/** Menu popover anchored to `trigger`; callers set `aria-haspopup="menu"` on the trigger markup. `checked` defined makes the item a `menuitemradio`. Returns `{ close }`. */
export function openPopover(trigger: HTMLElement, items: MenuItem[]): { close(): void } {
  const prev = cur;
  prev?.close(false);
  if (prev?.trigger === trigger) return { close() {} }; // second tap on the trigger toggles it shut

  const btns = items.map((it) => {
    const b = h('button', {
      type: 'button', class: `menu__item${it.danger ? ' menu__item--danger' : ''}`, tabindex: -1,
      role: it.checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': it.checked === undefined ? null : it.checked,
      onclick: () => { close(true); it.run(); },
    }, h('span', { class: 'menu__tick' }), h('span', { class: 'menu__label' }, it.label), it.hint && h('span', { class: 'menu__hint' }, it.hint));
    if (it.checked) b.firstElementChild!.innerHTML = icon('check', 18);
    return b;
  });
  trigger.id ||= `menu-trigger-${++uid}`;
  const menu = h('div', { class: 'menu', role: 'menu', 'aria-labelledby': trigger.id }, btns);
  const parent = trigger.closest('dialog') ?? document.body; // inside a modal dialog, outside it would be inert
  parent.append(menu);

  const r = trigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const w = menu.offsetWidth, mh = menu.offsetHeight;
  const alignEnd = r.left + r.width / 2 > vw / 2;
  const below = r.bottom + GAP + mh <= vh || r.top < mh + GAP;
  const left = Math.min(Math.max(8, alignEnd ? r.right - w : r.left), Math.max(8, vw - w - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${below ? r.bottom + GAP : r.top - GAP - mh}px`;
  menu.style.transformOrigin = `${Math.min(Math.max(r.left + r.width / 2 - left, 0), w)}px ${below ? '0' : '100%'}`;

  trigger.setAttribute('aria-expanded', 'true');

  let done = false;
  const focusAt = (i: number) => btns[(i + btns.length) % btns.length]?.focus();
  const onDown = (e: Event) => { const t = e.target as Node; if (!menu.contains(t) && !trigger.contains(t)) close(false); };
  const onKey = (e: KeyboardEvent) => {
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    const k = e.key;
    if (k === 'Escape') { e.stopPropagation(); close(true); } // a menu inside a sheet must not close the sheet
    else if (k === 'Tab') close(true);
    else if (k === 'ArrowDown') focusAt(i + 1);
    else if (k === 'ArrowUp') focusAt(i < 0 ? -1 : i - 1);
    else if (k === 'Home') focusAt(0);
    else if (k === 'End') focusAt(-1);
    else return;
    if (k !== 'Tab') e.preventDefault();
  };
  function close(refocus = false): void {
    if (done) return;
    done = true;
    if (cur?.trigger === trigger) cur = null;
    document.removeEventListener('pointerdown', onDown, true);
    menu.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    trigger.setAttribute('aria-expanded', 'false');
    menu.removeAttribute('data-open');
    setTimeout(() => menu.remove(), EXIT_MS);
    if (refocus && trigger.isConnected) trigger.focus();
  }
  const onResize = () => close(false);

  document.addEventListener('pointerdown', onDown, true);
  menu.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  cur = { trigger, close };
  void menu.offsetWidth; // commit the closed state so the transition runs
  menu.setAttribute('data-open', '');
  (btns.find((b) => b.getAttribute('aria-checked') === 'true') ?? btns[0])?.focus();
  return { close: () => close(true) };
}

export const popover = { open: openPopover };
