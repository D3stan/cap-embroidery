import './check.css';
import type { CheckReport } from '../../engine/types';
import { announce } from '../announce';
import { createFixCard } from '../components/fixCard';
import { toast } from '../components/toast';
import { h } from '../dom';
import { BOX, cardsFor, type Card } from '../fixes';
import { createAside } from '../aside';
import { compareTable, onTable } from '../compare/table';
import { history } from '../history';
import type { Ctx } from '../types';

const SPIN_MS = 150; // 04-ui §3.11: the fix button shows a spinner for at least this long
const plural = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

/** Check tool: status, size, one card per issue with one-tap fixes, notes, Get files when passing (03-ux §7.4). */
export function mount(ctx: Ctx): void {
  const { store, cmd } = ctx;
  const panel = ctx.slots.panels.check;
  const aside = ctx.slots.aside ? createAside(ctx, ctx.slots.aside) : null;
  let report: CheckReport | null = null;
  let said: string | null = null; // fix message waiting for the re-run to settle
  let hold = 0;
  let wait = 0;
  let notesOpen = false; // survives re-renders

  const bar = (label: string, v: number, max: number) => {
    const i = h('i');
    i.style.width = `${Math.min(100, (v / max) * 100)}%`;
    return [h('span', null, label), h('span', { class: 'check__bar', 'data-over': v > max }, i)];
  };

  function apply(c: Card, i: number, card: ReturnType<typeof createFixCard>): void {
    const fix = c.info.fixes[i];
    if (fix.nav) { store.set({ tool: 'text', detent: 'expanded' }); return; }
    if (!fix.patch) return;
    const d = ctx.design();
    card.setBusy(i);
    hold = Date.now() + SPIN_MS;
    said = fix.msg;
    clearTimeout(wait);
    wait = window.setTimeout(render, 10_000); // never leave a spinner behind if the engine reports nothing new
    history.breakBurst(); // a fix is its own undo step
    d.set(fix.patch);
    history.breakBurst();
    toast.show({ msg: fix.msg, action: { label: 'Undo', run: () => { said = null; cmd.emit('undo'); } } });
  }

  function body(r: CheckReport | null, withGetFiles: boolean): HTMLElement {
    const root = h('div', { class: 'check' }, store.get().compare && compareTable());
    if (!r) {
      root.append(h('div', { class: 'check__headline check__headline--wait', tabindex: -1 }, 'Checking your design…'));
      return root;
    }
    const st = ctx.design().get();
    const fails = cardsFor(r.findings, 'FAIL', st, r), notes = cardsFor(r.findings, 'WARN', st, r);
    const pass = fails.length === 0;
    const list = h('ul', { class: 'check__list', role: 'list' });
    for (const c of fails) {
      const at = c.finding.at;
      const card = createFixCard({
        level: 'FAIL', title: c.info.title, why: c.info.why, hint: c.info.hint, labels: c.info.fixes.map((f) => f.label),
        onFix: (i) => apply(c, i, card), onShow: at?.length ? () => cmd.emit('show-me', at) : undefined,
      });
      list.append(card.el);
    }
    const w = +r.inkW.toFixed(1), hh = +r.inkH.toFixed(1);
    root.append(
      h('div', { class: 'check__headline', tabindex: -1, 'data-pass': pass }, pass ? 'Ready to stitch' : "Won't stitch well yet"),
      h('div', { class: 'check__size' },
        h('span', null, h('b', null, `${w} × ${hh} mm`), ` of ${BOX.w} × ${BOX.h} mm front area`),
        h('div', { class: 'check__bars', 'aria-hidden': 'true' }, bar('W', r.inkW, BOX.w), bar('H', r.inkH, BOX.h))),
      ...(pass ? [] : [list]),
      ...(pass && withGetFiles ? [h('button', { type: 'button', class: 'check__primary', onclick: () => cmd.emit('get-files') }, 'Get files')] : []),
      ...(notes.length ? [h('details', { class: 'check__notes', open: notesOpen, ontoggle: (e: Event) => { notesOpen = (e.target as HTMLDetailsElement).open; } },
        h('summary', null, `Notes for the shop (${notes.length})`),
        h('ul', { class: 'check__list', role: 'list' }, notes.map((c) =>
          createFixCard({ level: 'WARN', title: c.info.title, why: c.info.why, labels: [], onFix: () => {} }).el)))] : []),
    );
    return root;
  }

  function render(): void {
    const keep = [panel, ctx.slots.aside].some((el) => el?.contains(document.activeElement));
    const mine = body(report, true);
    panel.replaceChildren(mine);
    aside?.setCheck(body(report, false));
    if (keep && !document.activeElement?.closest('.check, .aside')?.isConnected) mine.querySelector<HTMLElement>('.check__headline')?.focus();
  }

  // reports come from the side being edited (A, or B in compare); stale subscriptions are ignored by generation
  let gen = 0;
  function attach(): void {
    const mine = ++gen;
    ctx.design().onReport((r) => {
      if (mine !== gen) return;
      report = r;
      const fails = cardsFor(r.findings, 'FAIL', ctx.design().get(), r).length;
      clearTimeout(wait);
      setTimeout(() => {
        render();
        if (said) { announce(fails ? `${said}. ${plural(fails)} left to fix` : `${said}. Ready to stitch`); said = null; }
      }, Math.max(0, hold - Date.now()));
    });
  }
  attach();
  onTable(() => { if (store.get().compare) render(); });
  store.subscribe((s, prev) => {
    if (s.compare?.editing !== prev.compare?.editing) queueMicrotask(attach); // after setTarget has run
  });
  render();
}
