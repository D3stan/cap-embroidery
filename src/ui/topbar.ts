import './topbar.css';
import { h } from './dom';
import { ico } from './shell';
import type { Cmd, Ctx } from './types';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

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
