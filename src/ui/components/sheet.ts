import './sheet.css';
import { h } from '../dom';
import { icon } from '../icons';
import { rehome } from './toast';
import { closePopoverWithin } from './popover';

export interface SheetOpts { title: string; body: Node; opener: HTMLElement; width?: 480 | 640; onClose?(): void }

const EXIT_MS = 200;
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
let uid = 0;
let open = 0;

/** Keep `--kb-inset` = height the iOS keyboard covers, so a sheet's inputs stay above it (viewport.ts does the same for the shell). */
function trackKeyboard(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement.style;
  const upd = () => !(vv.scale > 1.01) && root.setProperty('--kb-inset', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
  vv.addEventListener('resize', upd);
  vv.addEventListener('scroll', upd);
  upd();
  return () => {
    vv.removeEventListener('resize', upd);
    vv.removeEventListener('scroll', upd);
    if (open === 0) root.removeProperty('--kb-inset');
  };
}

/** Modal sheet on a native `<dialog>`: bottom sheet on compact, centred dialog from 768 px. */
export function openSheet(o: SheetOpts): { close(): void } {
  const id = `sheet-${++uid}`;
  const title = h('h2', { id, class: 'sheet__title', tabindex: -1, autofocus: true }, o.title);
  const closeBtn = h('button', { type: 'button', class: 'sheet__close', 'aria-label': 'Close', onclick: () => close() });
  closeBtn.innerHTML = icon('close', 24);
  const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': id, dataset: { width: o.width ?? 480 } },
    h('div', { class: 'sheet__in' },
      h('div', { class: 'sheet__handle', 'aria-hidden': 'true' }),
      h('header', { class: 'sheet__head' }, title, closeBtn),
      h('div', { class: 'sheet__body' }, o.body),
    ),
  );
  let closing = false;
  open++;
  const stopKb = trackKeyboard();

  function close(): void {
    if (closing) return;
    closing = true;
    dlg.removeAttribute('data-open');
    setTimeout(() => {
      open--;
      stopKb();
      closePopoverWithin(dlg);
      if (dlg.open) dlg.close();
      rehome(); // the toast host may live in this dialog
      dlg.remove();
      if (o.opener.isConnected) o.opener.focus(); // explicit; browser restore is unreliable on iOS
      o.onClose?.();
    }, EXIT_MS);
  }

  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Esc, Android back
  dlg.addEventListener('close', () => close()); // native closes (Android back / CloseWatcher); `closing` makes ours a no-op
  let downOnBackdrop = false; // a drag that starts inside and ends on the backdrop must not dismiss
  dlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && downOnBackdrop) close(); }); // only the ::backdrop targets the bare dialog
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!e.defaultPrevented) { e.preventDefault(); close(); } return; }
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.tabIndex >= 0 && !(n as HTMLButtonElement).disabled && (n.checkVisibility?.() ?? true));
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement); // title is tabindex -1, so i = -1 there
    if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]!.focus(); }
  });
  dlg.addEventListener('focusin', (e) => (e.target as HTMLElement).matches?.('input,textarea,select') && (e.target as HTMLElement).scrollIntoView?.({ block: 'nearest' }));

  document.body.append(dlg);
  dlg.showModal(); // top layer + inert background
  title.focus();
  void dlg.offsetWidth; // commit the closed state so the transition runs
  dlg.setAttribute('data-open', '');
  return { close };
}

export const sheet = { open: openSheet };
