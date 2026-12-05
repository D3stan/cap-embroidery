import './topbar.css';
import { h } from './dom';
import { ico } from './shell';
import type { Cmd, Ctx } from './types';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

let nameEl: HTMLElement | null = null, filesBtn: HTMLElement | null = null;
/** U12: shows the current design name in the top bar. */
export function setDesignName(name: string): void {
  if (!nameEl) return;
  nameEl.textContent = name;
  nameEl.parentElement!.title = name;
}
/** U13: disables Get files while keeping it focusable; `reason` is its tooltip and accessible description. */
export function setGetFiles(o: { disabled: boolean; reason?: string }): void {
  if (!filesBtn) return;
  filesBtn.setAttribute('aria-disabled', String(o.disabled));
  filesBtn.title = o.disabled ? (o.reason ?? '') : '';
  if (o.disabled && o.reason) filesBtn.setAttribute('aria-label', `Get files, ${o.reason}`); else filesBtn.removeAttribute('aria-label');
}

/** Buttons only: emits `cmd`, owns no feature logic (menus are built by U12 from the trigger element). */
export function mount(ctx: Ctx): void {
  const { store, cmd } = ctx;
  const emit = (c: Cmd, withEl = false) => (e: Event) => {
    const t = e.currentTarget as HTMLElement;
    if (t.getAttribute('aria-disabled') !== 'true') cmd.emit(c, withEl ? t : undefined);
  };
  const icon = (name: 'undo' | 'redo' | 'more' | 'close', label: string, c: Cmd, withEl = false) =>
    h('button', { type: 'button', class: 'topbar__icon press', 'aria-label': label, title: label, onclick: emit(c, withEl) }, ico(name));
  const text = (cls: string, label: string, c: Cmd) =>
    h('button', { type: 'button', class: `topbar__btn press ${cls}`, onclick: emit(c) }, label);

  const nameText = h('span', { class: 'topbar__name-text' }, 'My design');
  const name = h('button', { type: 'button', class: 'topbar__name press', 'aria-haspopup': 'menu', title: 'My design', onclick: emit('design-menu', true) },
    nameText, ico('chev', 20));
  const undo = icon('undo', `Undo (${MOD}Z)`, 'undo');
  const redo = icon('redo', `Redo (${MOD}${MOD === '⌘' ? '⇧Z' : 'Shift+Z'})`, 'redo');
  const main = h('div', { class: 'topbar__row' },
    h('div', { class: 'topbar__title' }, name, h('span', { class: 'topbar__saved' }, 'Saved on this device')),
    h('span', { class: 'topbar__sp' }),
    undo, redo,
    text('topbar__btn--plain topbar__wide', 'Compare', 'compare'),
    text('topbar__btn--primary', 'Get files', 'get-files'),
    icon('more', 'More', 'more-menu', true));
  const cmp = h('div', { class: 'topbar__row', hidden: true },
    icon('close', 'Close compare', 'compare-exit'),
    h('span', { class: 'topbar__heading' }, 'Compare'),
    text('topbar__btn--tonal', 'Keep…', 'keep'));
  nameEl = nameText;
  filesBtn = main.querySelector<HTMLElement>('.topbar__btn--primary');
  ctx.slots.topbar.append(main, cmp);

  const render = () => {
    const s = store.get();
    main.hidden = !!s.compare;
    cmp.hidden = !s.compare;
    undo.setAttribute('aria-disabled', String(!s.canUndo));
    redo.setAttribute('aria-disabled', String(!s.canRedo));
  };
  store.subscribe(render);
  render();
}
