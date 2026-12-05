import './sheets/myDesigns.css';
import { h } from './dom';
import { toast } from './components/toast';
import { openSheet } from './components/sheet';
import { openPopover, type MenuItem } from './components/popover';
import { setDesignName } from './topbar';
import { DEFAULTS, toHash } from '../state';
import { history } from './history';
import type { Cmd, Ctx } from './types';

const KEY = 'cap.session';
const SEEN = 'cap.seen';
const KEPT = 'cap.kept'; // id of the last "Unsaved work" this session kept, so the shared-link toast ignores it
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
export const BLOCKED = "This browser won't keep your designs (private mode or blocked storage). Use Export file to keep a copy.";

/** The design the editor is "in": set by Save, Open and Import; null = never saved. Survives reloads (try/catch: storage may be blocked). */
export const session: { id: string | null; name: string } = { id: null, name: 'My design' };

export function setCurrent(id: string | null, name: string): void {
  session.id = id;
  session.name = name;
  setDesignName(name);
  try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* blocked */ }
}

/** Name suggested for a first save: the cap's text on one line. */
export const defaultName = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 40) || 'My design';

export function fail(ctx: Ctx, e: unknown): void {
  const quota = ctx.app.storageStatus() === 'quota';
  toast.show({
    msg: e instanceof Error ? e.message : String(e), alert: true,
    ...(quota && { ms: 0, action: { label: 'Open My designs', run: () => ctx.cmd.emit('my-designs') } }),
  });
}

/** Small sheet with one text field. Resolves with the trimmed name, or null when cancelled. */
export function askName(title: string, value: string, opener: HTMLElement): Promise<string | null> {
  return new Promise((resolve) => {
    let result: string | null = null;
    const err = h('p', { class: 'dsg__err', role: 'alert' });
    const input = h('input', { type: 'text', class: 'dsg__input', value, maxlength: 80, 'aria-label': 'Design name', autocomplete: 'off' });
    const form = h('form', {
      class: 'dsg__form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) { err.textContent = 'Give the design a name.'; return; }
        result = v;
        s.close();
      },
    }, input, err, h('div', { class: 'dsg__actions' },
      h('button', { type: 'button', class: 'dsg__btn', onclick: () => s.close() }, 'Cancel'),
      h('button', { type: 'submit', class: 'dsg__btn dsg__btn--primary' }, 'Save')));
    const s = openSheet({ title, body: form, opener, onClose: () => resolve(result) });
    input.focus();
    input.select();
  });
}

const active = (): HTMLElement => (document.activeElement as HTMLElement | null) ?? document.body;

async function save(ctx: Ctx, copy: boolean): Promise<void> {
  if (ctx.app.storageStatus() === 'blocked') { toast.show({ msg: BLOCKED, alert: true }); return; }
  let name = session.name;
  if (!session.id) {
    const n = await askName('Name your design', defaultName(ctx.engine.get().text), active());
    if (!n) return;
    name = n;
  }
  const asCopy = copy && !!session.id; // a copy is a new record (same name allowed); the copy becomes the open design
  try {
    const id = await ctx.app.saveDesign(name, session.id && !asCopy ? { id: session.id } : undefined);
    setCurrent(id, name);
    toast.show({ msg: asCopy ? 'Saved a copy' : 'Saved' });
  } catch (e) { fail(ctx, e); }
}

async function rename(ctx: Ctx): Promise<void> {
  const name = await askName('Rename design', session.name, active());
  if (!name) return;
  try {
    if (session.id) await ctx.app.renameDesign(session.id, name);
    setCurrent(session.id, name);
  } catch (e) { fail(ctx, e); }
}

/** Keep work that isn't in any saved design (never saved, or edited since the saved copy) as "Unsaved work <date>" (03-ux §7.6). Rejects on storage errors, so callers abort instead of losing it. */
export async function keepUnsaved(ctx: Ctx): Promise<void> {
  const { app, engine } = ctx;
  const hasWork = () => !!toHash(engine.get()) || app.hasLogo() || !!app.customFontName();
  let differs = hasWork();
  if (session.id) {
    const saved = await app.readDesign(session.id).catch(() => null); // deleted meanwhile: treat as never saved
    const cur = app.currentAssets(), L = saved?.assets.logo?.blob, C = cur.logo?.blob; // logo: same name and size = same file
    differs = !saved || toHash(saved.state) !== toHash(engine.get()) || !!L !== !!C
      || (!!L && (L.name !== C!.name || L.bytes.byteLength !== C!.bytes.byteLength))
      || (saved.assets.font?.blob.name ?? null) !== app.customFontName();
  }
  if (!differs) return;
  const id = await app.saveDesign(`Unsaved work ${new Date().toLocaleString()}`);
  try { localStorage.setItem(KEPT, id); } catch { /* blocked */ }
}

/** The engine was changed behind ctx.design() (open, import, start new): old undo steps would overwrite the new design. */
export function resetHistory(ctx: Ctx): void {
  history.forSide('a').clear();
  ctx.store.set({ canUndo: false, canRedo: false });
}

/** Open a saved design after keeping the current work. */
export async function openDesign(ctx: Ctx, id: string, name: string): Promise<void> {
  await keepUnsaved(ctx);
  const warnings = await ctx.app.loadDesign(id);
  resetHistory(ctx);
  setCurrent(id, name);
  toast.show({ msg: warnings[0] ?? `Opened ${name}` });
}

function note(trigger: HTMLElement, ctx: Ctx): void {
  const menu = document.querySelector(`.menu[aria-labelledby="${trigger.id}"]`);
  const st = ctx.app.storageStatus();
  menu?.append(h('p', { class: 'menu__note', role: 'none', 'data-state': st },
    st === 'ok' ? 'Saved on this device' : st === 'blocked' ? 'Not saved: storage blocked. Use Export file to keep a copy.' : 'Not enough space on this device. Delete old designs or Export all.'));
}

export function mount(ctx: Ctx): void {
  const { cmd, app } = ctx;
  const item = (label: string, c: Cmd, hint?: string): MenuItem => ({ label, hint, run: () => cmd.emit(c) });
  const fine = matchMedia('(pointer: fine)').matches;
  const open = (el: unknown, list: MenuItem[], withNote: boolean) => {
    const t = el as HTMLElement;
    t.setAttribute('aria-haspopup', 'menu');
    openPopover(t, list);
    if (withNote) note(t, ctx);
  };
  ctx.slots.topbar.querySelector('[aria-label="More"]')?.setAttribute('aria-haspopup', 'menu');

  cmd.on('design-menu', (el) => open(el, [item('Save', 'save', fine ? `${MOD}S` : undefined), item('Save as copy', 'save-copy'), item('Rename', 'rename'), { label: 'Export file', run: () => void app.exportDesign().catch((e) => fail(ctx, e)) }, item('Compare…', 'compare'), item('My designs…', 'my-designs')], true));
  cmd.on('more-menu', (el) => open(el, [item('Compare…', 'compare'), item('Share link', 'share'), item('About & credits', 'about')], false));
  // B can't be saved on its own: while comparing, save asks which design to keep
  cmd.on('save', () => (ctx.store.get().compare ? cmd.emit('keep') : void save(ctx, false)));
  cmd.on('save-copy', () => (ctx.store.get().compare ? cmd.emit('keep') : void save(ctx, true)));
  cmd.on('rename', () => void rename(ctx));

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault(); // never the browser's "Save page"
      if (!document.querySelector('dialog[open]')) cmd.emit('save');
    }
  });

  // pick the session back up after a reload, unless that design was deleted meanwhile
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as typeof session | null;
    if (s && typeof s.name === 'string') { session.id = s.id; session.name = s.name; setDesignName(s.name); }
  } catch { /* blocked or corrupt */ }
  void app.listDesigns().then((list) => {
    if (session.id && !list.some((d) => d.id === session.id)) setCurrent(null, 'My design');
    let kept: string | null = null;
    try { kept = localStorage.getItem(KEPT); } catch { /* blocked */ }
    const fresh = list.find((d) => d.id !== kept && d.name.startsWith('Unsaved work ') && Date.now() - d.savedAt < 15_000); // main.ts just kept it for a shared link
    let returning = false;
    try { returning = localStorage.getItem(SEEN) !== null; localStorage.setItem(SEEN, '1'); } catch { /* blocked */ }
    if (fresh) toast.show({ msg: 'Your previous design is in My designs', action: { label: 'Open', run: () => cmd.emit('my-designs') } });
    else if (returning && (toHash(ctx.engine.get()) || app.hasLogo())) {
      toast.show({
        msg: 'Restored your last design',
        action: {
          label: 'Start new',
          run: () => void keepUnsaved(ctx).then(() => {
            ctx.engine.set(DEFAULTS);
            if (app.hasLogo()) app.removeLogo();
            if (app.customFontName()) app.removeFont();
            resetHistory(ctx);
            setCurrent(null, 'My design');
          }, (e) => fail(ctx, e)),
        },
      });
    }
  }, () => {});
}
