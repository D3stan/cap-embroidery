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
    else { await navigator.clipboard.writeText(url); toast.show({ msg: 'Link copied' }); }
  } catch (e) { if (!aborted(e)) toast.show({ msg: "Couldn't share the link", alert: true }); }
}

function warn(ctx: Ctx, opener: HTMLElement): void {
  // built while the sheet is open, so "Share file" can usually call navigator.share inside the tap
  let file: File | null = null;
  const ready = ctx.app.exportDesignFile().then((f) => { file = f; }, () => {});
  const act = (run: () => void | Promise<void>) => () => { dlg.close(); void run(); };
  const shareFile = async () => {
    await ready;
    if (!file) return void toast.show({ msg: "Couldn't make the design file", alert: true });
    const f: File = file;
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] });
      else download(f, f.name);
    } catch (e) { if (!aborted(e)) toast.show({ msg: "Couldn't share the file", alert: true }); }
  };
  const body = h('div', { class: 'gf' },
    h('p', { class: 'gf__p' }, "The link doesn't include your logo or font. Send the design file instead."),
    h('div', { class: 'gf__send' },
      h('button', { type: 'button', class: 'gf__btn gf__btn--primary press', onclick: act(shareFile) }, 'Share file'),
      h('button', { type: 'button', class: 'gf__btn gf__btn--plain press', onclick: act(() => shareLink(ctx)) }, 'Share link anyway')));
  const dlg = sheet.open({ title: 'Share link', body, opener });
}

export function mount(ctx: Ctx): void {
  ctx.cmd.on('share', () => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
    if (ctx.app.hasLogo() || ctx.app.customFontName()) warn(ctx, opener); else void shareLink(ctx);
  });
}
