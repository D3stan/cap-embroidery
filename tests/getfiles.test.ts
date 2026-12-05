// @vitest-environment happy-dom
import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BundleFile } from '../src/engine/types';
import { createStore } from '../src/ui/store';
import { mount, zipFiles } from '../src/ui/sheets/getFiles';
import type { Cmd, Ctx } from '../src/ui/types';
import { stubApp, stubEngine } from './helpers';

const files = (mockup = true): BundleFile[] => [
  { name: 'a-artwork.svg', blob: new Blob(['<svg/>']), main: true },
  { name: 'a-artwork.png', blob: new Blob(['png1']) },
  { name: 'a-artwork-on-black.png', blob: new Blob(['png2']) },
  { name: 'a-spec.md', blob: new Blob(['spec']) },
  ...(mockup ? [{ name: 'a-mockup.png', blob: new Blob(['mock']) }] : []),
];

function setup(o: { text?: string; mockup?: boolean } = {}) {
  document.body.innerHTML = '<button class="topbar__btn--primary">Get files</button>';
  const on = new Map<Cmd, (a?: unknown) => void>();
  const engine = stubEngine({ state: { text: o.text ?? 'Hi' } });
  engine.exports.bundle = async () => files(o.mockup);
  engine.exports.specText = () => 'spec text';
  const ctx = {
    store: createStore(),
    cmd: { on: (c: Cmd, f: (a?: unknown) => void) => void on.set(c, f), emit: (c: Cmd, a?: unknown) => on.get(c)?.(a) },
    engine, app: stubApp(),
  } as unknown as Ctx;
  mount(ctx);
  return ctx;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

describe('Get files', () => {
  it('zips every file with its bytes', async () => {
    const z = unzipSync(new Uint8Array(await (await zipFiles(files())).arrayBuffer()));
    expect(Object.keys(z).sort()).toEqual(files().map((f) => f.name).sort());
    expect(new TextDecoder().decode(z['a-spec.md'])).toBe('spec');
  });

  it('makes Download .zip primary when files cannot be shared', async () => {
    const ctx = setup();
    ctx.cmd.emit('get-files');
    await flush();
    const vis = [...document.querySelectorAll<HTMLElement>('.gf__btn')].filter((b) => !b.hidden);
    expect(vis.map((b) => b.textContent)).toEqual(['Download .zip', 'Copy message']);
    expect(vis[0]!.classList.contains('gf__btn--primary')).toBe(true);
  });

  it('calls navigator.share synchronously inside the tap, with the prebuilt files', async () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share });
    const ctx = setup();
    ctx.cmd.emit('get-files');
    await flush();
    const primary = document.querySelector<HTMLElement>('.gf__btn--primary')!;
    expect(primary.textContent).toBe('Share…');
    primary.click();
    expect(share).toHaveBeenCalledTimes(1); // no await between click and share
    expect((share.mock.calls[0] as unknown as [{ files: File[] }])[0].files).toHaveLength(5);
  });

  it('disables the mockup row when the bundle has no mockup', async () => {
    setup({ mockup: false }).cmd.emit('get-files');
    await flush();
    const cbs = [...document.querySelectorAll<HTMLInputElement>('.gf__cb')];
    expect(cbs.map((c) => c.disabled)).toEqual([false, false, false, true]);
  });

  it('unticking a row removes its files from the share set', async () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share });
    setup().cmd.emit('get-files');
    await flush();
    const cb = document.querySelectorAll<HTMLInputElement>('.gf__cb')[1]!; // the two PNGs
    cb.checked = false;
    cb.dispatchEvent(new Event('change'));
    document.querySelector<HTMLElement>('.gf__btn--primary')!.click();
    expect((share.mock.calls[0] as unknown as [{ files: File[] }])[0].files.map((f) => f.name)).toEqual(['a-artwork.svg', 'a-spec.md', 'a-mockup.png']);
  });

  it('keeps focus on the checkbox and the details open across updates', async () => {
    setup().cmd.emit('get-files');
    const details = document.querySelector<HTMLDetailsElement>('.gf__more')!;
    details.open = true;
    const cb = document.querySelectorAll<HTMLInputElement>('.gf__cb')[0]!;
    cb.focus();
    await flush(); // bundle resolves
    cb.checked = false;
    cb.dispatchEvent(new Event('change'));
    expect(document.activeElement).toBe(cb);
    expect(details.open).toBe(true);
    expect(document.querySelectorAll('.gf__cb')[0]).toBe(cb);
  });

  it('names the zip after the main file even when the SVG is unticked', async () => {
    let name = '';
    const create = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:x';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
    setup().cmd.emit('get-files');
    await flush();
    const cb = document.querySelectorAll<HTMLInputElement>('.gf__cb')[0]!;
    cb.checked = false;
    cb.dispatchEvent(new Event('change'));
    [...document.querySelectorAll<HTMLElement>('.gf__btn')].find((b) => b.textContent === 'Download .zip')!.click();
    await new Promise((r) => setTimeout(r, 50));
    URL.createObjectURL = create;
    expect(name).toBe('a.zip');
  });

  it('keeps Copy message enabled while the bundle is building', () => {
    setup().cmd.emit('get-files'); // no flush: still building
    const copy = [...document.querySelectorAll<HTMLElement>('.gf__btn')].find((b) => b.textContent === 'Copy message')!;
    expect(copy.getAttribute('aria-disabled')).toBe('false');
    expect(document.querySelector<HTMLElement>('.gf__tip')!.hidden).toBe(true);
  });

  it('About lists the credits and the repo link', () => {
    setup().cmd.emit('about');
    const t = document.querySelector('.about')!;
    expect(t.textContent).toContain('Scott VanArsdale');
    expect(t.textContent).toContain('CC BY 4.0');
    expect(t.textContent).toContain('Apache-2.0');
    expect(t.textContent).toContain('cookieless');
    expect([...t.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toContain('https://github.com/D3stan/cap-embroidery');
  });

  it('Share link warns about uploads first, and shares the URL directly otherwise', async () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, share });
    const ctx = setup();
    Object.assign(ctx.app, { shareLink: () => 'https://x/#a', customFontName: () => null });
    ctx.cmd.emit('share');
    await flush();
    expect(share).toHaveBeenCalledWith({ url: 'https://x/#a' });
    (ctx.app as unknown as { hasLogo(): boolean; exportDesignFile(): Promise<File> }).hasLogo = () => true;
    (ctx.app as unknown as { exportDesignFile(): Promise<File> }).exportDesignFile = async () => new File(['{}'], 'd.cap.json');
    ctx.cmd.emit('share');
    expect(document.querySelector('.gf__p')!.textContent).toContain("doesn't include your logo or font");
    expect(share).toHaveBeenCalledTimes(1);
  });
});
