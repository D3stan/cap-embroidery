import './getFiles.css';
import { h } from '../dom';
import { icon } from '../icons';
import type { IconName } from '../icons';
import { sheet } from '../components/sheet';
import { announce } from '../announce';
import { toast } from '../components/toast';
import { setGetFiles } from '../topbar';
import type { BundleFile, CheckReport } from '../../engine/types';
import type { Ctx } from '../types';
import { mount as mountAbout } from './about';
import { mount as mountShare } from './share';

/** Uncompressed zip (PNGs are already compressed): level 0 keeps it fast on phones. */
export async function zipFiles(files: Pick<BundleFile, 'name' | 'blob'>[]): Promise<Blob> {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  return new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: 'application/zip' });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const ic = (n: IconName, size: number, cls = 'gf__i') => { const s = h('span', { class: cls }); s.innerHTML = icon(n, size); return s; };
const mm = (n: number) => String(Math.round(n * 10) / 10);
const GROUPS = [
  { id: 'svg', test: /-artwork\.svg$/, title: 'Artwork SVG', help: 'The file the shop uses to make the stitch file' },
  { id: 'png', test: /-artwork(-on-black)?\.png$/, title: 'Artwork PNG · PNG on black', help: 'For quick viewing' },
  { id: 'spec', test: /-spec\.md$/, title: 'Spec sheet', help: 'Size, colours, font, check results' },
  { id: 'mockup', test: /-mockup\.png$/, title: '3D mockup', help: 'How it looks on the cap' },
] as const;

function openGetFiles(ctx: Ctx, getReport: () => CheckReport | null, opener: HTMLElement): { refresh(): void } {
  const { engine, store } = ctx;
  const text = engine.get().text.trim();
  const off = new Set<string>();
  let files: BundleFile[] | null = null; // null while building
  let shareFiles: File[] = [];

  const live = (): BundleFile[] => (files ?? []).filter((f) => !GROUPS.some((g) => off.has(g.id) && g.test.test(f.name)));
  const has = (id: string) => files?.some((f) => GROUPS.find((g) => g.id === id)!.test.test(f.name));
  const fail = (e: unknown) => toast.show({ msg: e instanceof Error && e.message ? e.message : 'Something went wrong', alert: true });
  const zip = async () => {
    if (!files) return;
    const main = files.find((f) => f.main) ?? files[0]!;
    const sel = live();
    if (sel.length) download(await zipFiles(sel), `${main.name.replace(/-artwork\.svg$/, '')}.zip`);
  };
  const btn = (cls: string, ico: IconName, label: string, run: () => void) => {
    const b = h('button', { type: 'button', class: `gf__btn ${cls} press`, onclick: () => {
      if (b.getAttribute('aria-disabled') !== 'true') run();
    } }, ic(ico, 20, 'gf__ico'), label);
    return b;
  };

  // The DOM is built once and updated in place, so focus and the open <details> survive every change.
  const status = h('div', { class: 'gf__status', tabindex: -1 });
  const checks = new Map<string, { cb: HTMLInputElement; help: HTMLElement }>();
  const rows = GROUPS.map((g) => {
    const cb = h('input', { type: 'checkbox', class: 'gf__cb', checked: true, onchange: () => { if (cb.checked) off.delete(g.id); else off.add(g.id); sync(); } });
    const help = h('small', null, g.help);
    checks.set(g.id, { cb, help });
    return h('div', { class: 'gf__row' },
      h('label', { class: 'gf__lab' }, cb, h('span', { class: 'gf__txt' }, h('b', null, g.title), help), g.id === 'svg' ? h('span', { class: 'gf__tag' }, 'Main file') : null),
      g.id === 'mockup' ? h('button', { type: 'button', class: 'gf__link press', onclick: () => { store.set({ stage: '3d' }); dlg.close(); } }, 'Change view') : null);
  });
  const progress = h('p', { class: 'gf__progress' }, 'Getting your files ready…');
  const shareBtn = btn('gf__btn--primary', 'share', 'Share…', () => {
    // synchronous: the files were built when the sheet opened, so the tap keeps its user activation
    navigator.share({ files: shareFiles }).catch((e) => e?.name !== 'AbortError' && fail(e));
  });
  const zipBtn = btn('gf__btn--primary', 'down', 'Download .zip', () => void zip().catch(fail));
  const copyBtn = btn('gf__btn--plain', 'copy', 'Copy message', () => {
    navigator.clipboard.writeText(engine.exports.specText()).then(() => toast.show({ msg: 'Message copied' }), () => toast.show({ msg: "Couldn't copy the message" }));
  });
  copyBtn.setAttribute('aria-disabled', 'false'); // the spec text doesn't depend on the bundle
  const pair = h('div', { class: 'gf__pair' }, zipBtn, copyBtn);
  const list = h('div', null);
  const tip = h('p', { class: 'gf__tip', hidden: true }, 'Files ready. Tip: ask the shop for a stitch-out photo before the full run.');
  const body = h('div', { class: 'gf' }, status, h('h3', { class: 'gf__lbl' }, "What you'll send"), h('div', null, rows), progress,
    h('div', { class: 'gf__send' }, shareBtn, pair), h('details', { class: 'gf__more' }, h('summary', null, ic('chev', 18), 'More options'), list), tip);

  let ack = false;
  function renderStatus(): void {
    const report = getReport();
    const fails = report?.findings.filter((f) => f.level === 'FAIL').length ?? 0;
    status.className = 'gf__status';
    if (!report) return status.replaceChildren('Checking…');
    if (report.pass || fails === 0) {
      status.classList.add('gf__status--ok');
      return status.replaceChildren(ic('ok', 22), h('span', null, 'Ready to stitch ', h('small', null, `· ${mm(report.inkW)} × ${mm(report.inkH)} mm`)));
    }
    status.classList.add('gf__status--bad');
    status.replaceChildren(ic('bad', 22),
      h('span', null, `${fails} ${fails === 1 ? 'thing' : 'things'} to fix. `, h('small', null, 'Shops may reject it or charge to fix it.')),
      ack ? '' : h('span', { class: 'gf__acts' },
        h('button', { type: 'button', class: 'gf__link press', onclick: () => { dlg.close(); ctx.cmd.emit('open-check'); } }, 'Fix now'),
        h('button', { type: 'button', class: 'gf__link press', onclick: () => { ack = true; renderStatus(); status.focus(); } }, 'Continue anyway')));
  }

  function sync(): void {
    const sel = live();
    shareFiles = sel.map((f) => new File([f.blob], f.name, { type: f.blob.type }));
    const canShare = !!files && sel.length > 0 && typeof navigator.canShare === 'function' && navigator.canShare({ files: shareFiles });
    const ready = !!files && sel.length > 0;
    shareBtn.hidden = !canShare;
    zipBtn.classList.toggle('gf__btn--primary', !canShare);
    zipBtn.classList.toggle('gf__btn--plain', canShare);
    pair.classList.toggle('gf__pair--one', !canShare);
    for (const b of [shareBtn, zipBtn]) b.setAttribute('aria-disabled', String(!ready));
  }

  const dlg = sheet.open({ title: 'Get files for the shop', body, opener, onClose: () => void (live_ = null) });
  renderStatus();
  sync();
  engine.exports.bundle(text || 'design').then((f) => {
    files = f;
    for (const g of GROUPS) {
      const { cb, help } = checks.get(g.id)!;
      if (!has(g.id)) { cb.checked = false; cb.disabled = true; help.textContent = "3D preview isn't available in this browser."; }
    }
    progress.hidden = true;
    tip.hidden = false;
    list.replaceChildren(...f.map((x) => h('button', { type: 'button', class: 'gf__file press', onclick: () => download(x.blob, x.name) }, ic('down', 20), x.name)));
    sync();
    announce('Files ready');
  }, (e) => { fail(e); dlg.close(); });
  return { refresh: renderStatus };
}

let live_: { refresh(): void } | null = null; // the open sheet, so a late check result updates its status line

export function mount(ctx: Ctx): void {
  let report: CheckReport | null = null;
  const refresh = () => {
    const empty = !ctx.engine.get().text.trim() && !ctx.app.hasLogo();
    setGetFiles(empty ? { disabled: true, reason: 'Add text or a logo' } : { disabled: false });
  };
  ctx.engine.onReport((r) => { report = r; refresh(); live_?.refresh(); });
  ctx.store.subscribe(refresh);
  refresh();
  ctx.cmd.on('get-files', (arg) => {
    const el = arg instanceof HTMLElement ? arg : document.activeElement;
    live_ = openGetFiles(ctx, () => report, el instanceof HTMLElement ? el : document.body);
  });
  mountShare(ctx);
  mountAbout(ctx);
}
