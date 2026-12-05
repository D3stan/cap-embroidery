// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { exportSvg, pngSize, specMd } from '../src/engine/exports';
import type { DesignState, Layout, LogoAsset } from '../src/engine/types';
import { sanitizeSvg } from '../src/engine/logo';

const s: DesignState = { text: 'A<&"B', fontId: 'montserrat', weight: 700, italic: false, capH: 8, tracking: 0, logoSize: 10,
  curve: 0, yoff: 0, logoOriginal: false, logoColor: '#112233', textColor: '#ffeedd', capColor: '#000000' };
const L: Layout = {
  text: [{ type: 'M', x: 1, y: 1 }, { type: 'L', x: 5, y: 1 }, { type: 'L', x: 5, y: 5 }, { type: 'Z' }],
  logo: { cx: 20, cy: 5, angle: 0, size: 10 }, W: 30, H: 12, ox: 0.5, oy: 0.5, fontMM: 10, xh: 5, capH: 8, R: 0, missing: [],
};
const star: LogoAsset = { kind: 'star', aspect: 1, warnings: [] };
const starL: Layout = { ...L, logo: { ...L.logo!, angle: 0.1, path: [{ type: 'M', x: 0, y: 0 }, { type: 'L', x: 1, y: 0 }, { type: 'L', x: 1, y: 1 }, { type: 'Z' }] } };
const svgLogo: LogoAsset = { kind: 'svg', aspect: 2, warnings: [], svg: sanitizeSvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10" onload="x()"><script>alert(1)</script><rect width="20" height="10" fill="#ff0000" stroke="blue"/><path d="M0 0L1 1"/></svg>') };

const parse = (x: string) => new DOMParser().parseFromString(x, 'image/svg+xml');

describe('exportSvg', () => {
  it('star: valid, mm sized, one text path, state colours, no NaN/<text>', () => {
    const x = exportSvg(starL, star, s, 'Montserrat');
    const d = parse(x);
    expect(d.getElementsByTagName('parsererror').length).toBe(0);
    const r = d.documentElement;
    expect(r.getAttribute('width')).toBe('30mm'); expect(r.getAttribute('height')).toBe('12mm');
    expect(r.getAttribute('viewBox')).toBe('0 0 30 12');
    expect(d.querySelectorAll('#text').length).toBe(1);
    expect(d.querySelector('#text')!.getAttribute('fill')).toBe('#ffeedd');
    expect(d.querySelector('#logo')!.getAttribute('fill')).toBe('#112233');
    expect(x).not.toMatch(/NaN|<text/);
  });
  it('title escapes <&"', () => {
    const x = exportSvg(starL, star, s, 'F');
    expect(x).toContain('<title>A&#60;&#38;&#34;B</title>');
    expect(parse(x).querySelector('title')!.textContent).toBe('A<&"B');
  });
  it('uploaded SVG: no script/on*, tinted when logoOriginal is false, original otherwise', () => {
    const t = exportSvg(L, svgLogo, s, 'F');
    expect(parse(t).getElementsByTagName('parsererror').length).toBe(0);
    expect(t).not.toMatch(/<script|onload/);
    expect(t).toContain('transform="translate(20.5 5.5) rotate(0)"');
    expect(t).not.toContain('#ff0000');
    expect(t).toContain('fill="#112233"'); expect(t).toContain('stroke="#112233"');
    expect(exportSvg(L, svgLogo, { ...s, logoOriginal: true }, 'F')).toContain('#ff0000');
  });
});

describe('pngSize', () => {
  it('3000 px on the long side', () => expect(pngSize(60, 20)).toEqual({ w: 3000, h: 1000 }));
  it('clamps to 4096 and 16 Mpx, never 0', () => {
    const b = pngSize(10, 10000); expect(b.h).toBeLessThanOrEqual(4096);
    const c = pngSize(100, 100); expect(c.w * c.h).toBeLessThanOrEqual(16e6);
    expect(pngSize(0.0001, 100).w).toBe(1);
  });
});

describe('specMd', () => {
  const base = { state: s, layout: L, report: { findings: [{ level: 'WARN' as const, code: 'thin-joins' as const, part: 'text' as const, msg: 'thin' }], inkW: 28, inkH: 9, pass: true },
    placementMM: 42.4, fontLabel: 'Montserrat', fontLicence: 'SIL OFL 1.1', custom: false };
  it('has all fields', () => {
    const m = specMd(base);
    for (const k of ['#ffeedd', '#112233', '#000000', 'Montserrat (700 Bold)', 'SIL OFL 1.1', 'Cap height: 8', 'x-height: 5', 'Tracking',
      'Arc radius: flat', 'front centre, 42.4 mm above the brim seam along the crown', 'WARN: thin', 'RESULT: PASS',
      'confirm with your digitizer', 'Baseball Cap', '28 x 9']) expect(m).toContain(k);
  });
  it('custom font line', () => {
    const m = specMd({ ...base, fontLabel: 'MyFont', custom: true });
    expect(m).toContain('Font: MyFont (user-supplied)'); expect(m).not.toContain('700 Bold');
  });
  it('logo warnings', () => {
    expect(specMd({ ...base, logo: svgLogo, state: { ...s, logoOriginal: true } })).toContain('stitchable');
    expect(specMd({ ...base, logo: { kind: 'png', aspect: 1, warnings: [] } })).toContain('redraw it as vectors');
  });
});

describe('thumbnail, bundle, specText', () => {
  it('thumbnail draws a px-wide box via drawFlat', async () => {
    const { thumbnailBlob } = await import('../src/engine/exports');
    const seen: number[] = [];
    const blob = new Blob(['x']);
    const orig = document.createElement.bind(document);
    document.createElement = ((t: string) => t === 'canvas'
      ? { toBlob: (cb: (b: Blob) => void) => cb(blob) } : orig(t)) as typeof document.createElement;
    try { expect(await thumbnailBlob((_c, o) => seen.push(o.pxPerMM), 256)).toBe(blob); } finally { document.createElement = orig; }
    expect(seen).toEqual([2.56]);
  });
  it('bundle: 5 files, 03-ux 7.7 names, svg is main, name sanitised', async () => {
    const { bundleFiles } = await import('../src/engine/exports');
    const b = (t: string) => new Blob([t]);
    const files = await bundleFiles('My/cap', { svg: () => b('s'), png: async () => b('p'), pngOnBlack: async () => b('k'), specMd: () => '# x', mockup: async () => b('m') });
    expect(files.map((f) => f.name)).toEqual(['My_cap-artwork.svg', 'My_cap-artwork.png', 'My_cap-artwork-on-black.png', 'My_cap-spec.md', 'My_cap-mockup.png']);
    expect(files.filter((f) => f.main).map((f) => f.name)).toEqual(['My_cap-artwork.svg']);
  });
  it('bundle leaves the mockup out when the preview is unavailable', async () => {
    const { bundleFiles } = await import('../src/engine/exports');
    const b = (t: string) => new Blob([t]);
    const files = await bundleFiles('d', { svg: () => b('s'), png: async () => b('p'), pngOnBlack: async () => b('k'), specMd: () => '# x', mockup: async () => { throw new Error('no 3D'); } });
    expect(files.map((f) => f.name)).toEqual(['d-artwork.svg', 'd-artwork.png', 'd-artwork-on-black.png', 'd-spec.md']);
  });
  it('specPlain drops heading marks only', async () => {
    const { specPlain } = await import('../src/engine/exports');
    expect(specPlain('# A\n- b # c\n## D')).toBe('A\n- b # c\nD');
  });
});
