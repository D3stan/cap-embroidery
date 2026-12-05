import './keep.css';
import { announce } from '../announce';
import { openSheet } from '../components/sheet';
import { toast } from '../components/toast';
import { h } from '../dom';
import { BLOCKED, fail, keepUnsaved, resetHistory, setCurrent } from '../menus';
import type { Ctx, DesignTarget } from '../types';

export interface KeepOpts {
  a: string; b: string; bTarget: DesignTarget; bId: string | null;
  /** tears the comparison down (stops B, A is the target again) */
  leave(): void;
}

let running = false; // a second Keep (Cmd+S, Keep…) while one runs would save "Unsaved work" twice

/** Keep sheet (03-ux §7.5): A stays current, or B becomes current and unsaved A goes to "Unsaved work <date>". The choice runs after the sheet closed, so focus lands where `leave()` puts it. */
export function openKeep(ctx: Ctx, o: KeepOpts, opener: HTMLElement): void {
  if (running) return;
  let choice: 'a' | 'b' | null = null;
  const btn = (c: 'a' | 'b', primary: boolean) => h('button', { type: 'button', class: `dsg__btn${primary ? ' dsg__btn--primary' : ''}`, onclick: () => { choice = c; s.close(); } },
    `Keep ${c.toUpperCase()} · ${c === 'a' ? o.a : o.b}`);
  const s = openSheet({
    title: 'Keep which design?', opener, onClose: () => { if (choice) void run(choice); },
    body: h('div', { class: 'keep' },
      h('p', { class: 'keep__p' }, 'The other one is closed. If you keep B, A is saved as "Unsaved work" in My designs unless it is already saved.'),
      h('div', { class: 'keep__col' }, btn('a', false), btn('b', true), h('button', { type: 'button', class: 'dsg__btn', onclick: () => s.close() }, 'Cancel'))),
  });

  async function run(c: 'a' | 'b'): Promise<void> {
    if (running) return;
    if (c === 'a') { o.leave(); toast.show({ msg: `Kept A, ${o.a}` }); return; }
    running = true;
    const before = { state: ctx.engine.get(), assets: ctx.app.currentAssets() };
    try {
      await keepUnsaved(ctx); // while the engine still holds A; a storage error aborts and keeps both sides
      const state = o.bTarget.get(), assets = o.bTarget.assets(); // read late: B may have been edited during the await
      await ctx.app.restoreAssets(assets);
      ctx.engine.set(state);
      resetHistory(ctx);
      setCurrent(o.bId, o.b);
      o.leave(); // last: any failure above leaves the comparison and B intact
      toast.show({ msg: `Kept B, ${o.b}` });
      announce(`Kept B, ${o.b}`);
    } catch (e) {
      await ctx.app.restoreAssets(before.assets).catch(() => {}); // put A back if it was half switched
      ctx.engine.set(before.state);
      if (ctx.app.storageStatus() === 'blocked') toast.show({ msg: BLOCKED, alert: true }); else fail(ctx, e);
    } finally { running = false; }
  }
}

/** "Discard B?" for a B with edits. Resolves 'discard', 'keep' (open the Keep sheet) or null (dismissed). */
export function confirmDiscard(opener: HTMLElement): Promise<'discard' | 'keep' | null> {
  return new Promise((resolve) => {
    let r: 'discard' | 'keep' | null = null;
    const go = (v: 'discard' | 'keep') => () => { r = v; s.close(); };
    const s = openSheet({
      title: 'Discard B?', opener, onClose: () => resolve(r),
      body: h('div', { class: 'keep' },
        h('p', { class: 'keep__p' }, "B has changes that aren't saved anywhere."),
        h('div', { class: 'dsg__actions' },
          h('button', { type: 'button', class: 'dsg__btn', onclick: go('discard') }, 'Discard'),
          h('button', { type: 'button', class: 'dsg__btn dsg__btn--primary', onclick: go('keep') }, 'Keep…'))),
    });
  });
}
