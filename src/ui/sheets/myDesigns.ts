import { h } from '../dom';
import { toast } from '../components/toast';
import { openSheet } from '../components/sheet';
import { openPopover } from '../components/popover';
import { createDesignRow } from '../components/designRow';
import { BLOCKED, fail, keepUnsaved, mount as mountMenus, openDesign, resetHistory, session, setCurrent } from '../menus';
import * as store from '../../storage';
import type { DesignSummary } from '../../engine/types';
import type { Ctx } from '../types';

let refresh: (() => void) | null = null;

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function del(ctx: Ctx, d: DesignSummary): Promise<void> {
  const { app } = ctx;
  try {
    const full = await app.readDesign(d.id); // kept in memory for Undo
    await app.deleteDesign(d.id);
    if (session.id === d.id) setCurrent(null, session.name); // the work stays in the editor, just no longer saved
    // shortcut: one toast at a time, so a later toast replaces "Deleted · Undo" and the delete is final; upgrade with a toast queue
    toast.show({
      msg: 'Deleted', ms: 0, // Undo is the only way back, so no timeout (WCAG 2.2.1)
      action: {
        label: 'Undo',
        run: () => void (async () => {
          try {
            await store.saveDesign(d.name, full.state, full.assets.logo?.blob, full.assets.font?.blob, { id: d.id, thumb: d.thumb, pass: d.pass });
            await app.renameDesign(d.id, d.name); // no-op rename, only to tell every list to refresh
            if (!session.id && session.name === d.name) setCurrent(d.id, d.name);
          } catch (e) { fail(ctx, e); }
        })(),
      },
    });
  } catch (e) { fail(ctx, e); }
}

export function openMyDesigns(ctx: Ctx, opener: HTMLElement): void {
  const { app, cmd } = ctx;
  let list: DesignSummary[] = [];
  let rows: ReturnType<typeof createDesignRow>[] = [];
  const blocked = () => app.storageStatus() === 'blocked';

  const saveBtn = h('button', { type: 'button', class: 'dsg__btn dsg__btn--tonal', onclick: () => cmd.emit('save') }, 'Save this design');
  const exportAll = h('button', { type: 'button', class: 'dsg__btn', onclick: () => void app.exportAllDesigns().catch((e) => fail(ctx, e)) }, 'Export all');
  const file = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', tabindex: -1, 'aria-hidden': 'true' });
  const importBtn = h('button', { type: 'button', class: 'dsg__btn', onclick: () => file.click() }, 'Import');
  const content = h('div', { class: 'dsg__content' });
  const body = h('div', { class: 'dsg' },
    h('div', { class: 'dsg__top' }, saveBtn),
    content,
    h('div', { class: 'dsg__foot' },
      h('div', { class: 'dsg__actions' }, exportAll, importBtn, file),
      h('p', { class: 'dsg__note' }, 'Designs live in this browser only. Export all to keep a copy.')));

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    // a single design is opened by the app, so the current work is kept first
    const single = f.text().then((t) => (JSON.parse(t) as { designs?: unknown[] }).designs?.length === 1).catch(() => false); // bad files are reported by the import itself
    single.then(async (one) => { if (one) await keepUnsaved(ctx); return app.importDesigns(f); }).then((infos) => {
      if (infos.length === 1) { resetHistory(ctx); setCurrent(infos[0]!.id, infos[0]!.name); s.close(); }
      toast.show({ msg: infos.length === 1 ? `Imported ${infos[0]!.name}` : infos.length ? `Imported ${infos.length} designs` : 'No designs found in that file' });
    }, (e) => fail(ctx, e));
  });

  const rowMenu = (d: DesignSummary, row: ReturnType<typeof createDesignRow>) => openPopover(row.more, [
    { label: 'Rename', run: () => row.rename((name) => void app.renameDesign(d.id, name).then(() => { if (session.id === d.id) setCurrent(d.id, name); }, (e) => fail(ctx, e))) },
    { label: 'Duplicate', run: () => void app.duplicateDesign(d.id).then(() => toast.show({ msg: 'Duplicated' }), (e) => fail(ctx, e)) },
    { label: 'Compare with current', run: () => { s.close(); cmd.emit('compare', d.id); } },
    { label: 'Export file', run: () => void store.exportDesign(d.id).then((b) => download(b, store.designFileName(d.name)), (e) => fail(ctx, e)) },
    { label: 'Delete', danger: true, run: () => void del(ctx, d) },
  ]);

  const render = () => {
    const at = rows.findIndex((r) => r.el.contains(document.activeElement)); // the list is rebuilt, so focus must be put back
    rows.forEach((r) => r.destroy());
    const b = blocked();
    saveBtn.setAttribute('aria-disabled', String(b));
    saveBtn.title = b ? BLOCKED : '';
    exportAll.toggleAttribute('disabled', list.length === 0);
    saveBtn.parentElement!.hidden = list.length === 0; // the empty state has its own Save button
    if (!list.length) {
      rows = [];
      if (at >= 0) body.closest('dialog')?.querySelector<HTMLElement>('.sheet__title')?.focus(); // nothing left to focus
      content.replaceChildren(h('div', { class: 'dsg__empty' },
        b && h('p', { class: 'dsg__err', role: 'note' }, BLOCKED),
        h('h3', null, 'Nothing saved yet'),
        h('p', null, 'Your current design is autosaved on this device.'),
        h('button', { type: 'button', class: 'dsg__btn dsg__btn--primary', 'aria-disabled': b, title: b ? BLOCKED : null, onclick: () => cmd.emit('save') }, 'Save this design')));
      return;
    }
    rows = list.map((d) => {
      const row: ReturnType<typeof createDesignRow> = createDesignRow(d, {
        current: d.id === session.id,
        onOpen: () => void openDesign(ctx, d.id, d.name).then(() => s.close(), (e) => fail(ctx, e)),
        onMore: () => rowMenu(d, row),
      });
      return row;
    });
    content.replaceChildren(h('ul', { class: 'dsg__list', role: 'list' }, rows.map((r) => r.el)));
    if (at >= 0) rows[Math.min(at, rows.length - 1)]!.el.querySelector<HTMLElement>('.drow__main')!.focus();
  };
  const load = () => void app.listDesigns().then((l) => { list = l; render(); }, () => { list = []; render(); });
  const s = openSheet({ title: 'My designs', body, opener, width: 640, onClose: () => { rows.forEach((r) => r.destroy()); refresh = null; } });
  refresh = load;
  render();
  load();
}

export function mount(ctx: Ctx): void {
  mountMenus(ctx);
  ctx.cmd.on('my-designs', () => openMyDesigns(ctx, (document.activeElement as HTMLElement | null) ?? document.body));
  ctx.app.onDesignsChanged(() => refresh?.());
}
