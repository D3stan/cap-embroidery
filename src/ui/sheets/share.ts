import './getFiles.css';
import { h } from '../dom';
import { sheet } from '../components/sheet';
import { toast } from '../components/toast';
import { download } from './getFiles';
import type { Ctx } from '../types';

const aborted = (e: unknown) => (e as { name?: string })?.name === 'AbortError';

async function shareLink(ctx: Ctx): Promise<void> {
  const url = ctx.app.shareLink();
  try {
    if (navigator.share) await navigator.share({ url });
    else throw new Error('no share');
  } catch (e) {
    if (aborted(e)) return;
    try { await navigator.clipboard.writeText(url); toast.show({ msg: 'Link copied' }); }
    catch { toast.show({ msg: "Couldn't share the link", alert: true }); }
  }
}

function warn(ctx: Ctx, opener: HTMLElement): void {
  // built while the sheet is open; "Share file" stays disabled until it exists so the tap can call navigator.share directly
  let file: File | null = null;
  const fileBtn = h('button', { type: 'button', 'aria-disabled': true, class: 'gf__btn gf__btn--primary press', onclick: () => {
    if (!file || fileBtn.getAttribute('aria-disabled') === 'true') return;
    const f = file;
    dlg.close();
    if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f] }).catch((e) => !aborted(e) && toast.show({ msg: "Couldn't share the file", alert: true }));
    else download(f, f.name);
  } }, 'Share file');
  ctx.app.exportDesignFile().then((f) => { file = f; fileBtn.setAttribute('aria-disabled', 'false'); },
    () => toast.show({ msg: "Couldn't make the design file", alert: true }));
  const body = h('div', { class: 'gf' },
    h('p', { class: 'gf__p' }, "The link doesn't include your logo or font. Send the design file instead."),
    h('div', { class: 'gf__send' }, fileBtn,
      h('button', { type: 'button', class: 'gf__btn gf__btn--plain press', onclick: () => { dlg.close(); void shareLink(ctx); } }, 'Share link anyway')));
  const dlg = sheet.open({ title: 'Share link', body, opener });
}

export function mount(ctx: Ctx): void {
  ctx.cmd.on('share', (arg) => {
    const el = arg instanceof HTMLElement ? arg : document.activeElement;
    const opener = el instanceof HTMLElement ? el : document.body;
    if (ctx.app.hasLogo() || ctx.app.customFontName()) warn(ctx, opener); else void shareLink(ctx);
  });
}
