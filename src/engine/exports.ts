import { EMB_LOGO, EMB_TEXT } from './layout';
import { paint, pathToD } from './paint';
import type { BundleFile, CheckReport, DesignState, ExportsApi, FlatOpts, Layout, LogoAsset, PathCmd } from './types';

export const FILE_NAMES = {
  svg: 'cap-design.svg', png: 'cap-design.png', pngOnBlack: 'cap-design-on-black.png',
  spec: 'cap-spec.md', mockup: 'cap-mockup.png',
} as const;

const SVG_NS = 'http://www.w3.org/2000/svg';
const n = (v: number) => +v.toFixed(3);
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PAIRS = [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']] as const;

function mapCmds(cmds: PathCmd[], f: (x: number, y: number) => [number, number]): PathCmd[] {
  return cmds.map((c) => {
    const o: PathCmd = { type: c.type };
    for (const [kx, ky] of PAIRS) if (c[kx] !== undefined && c[ky] !== undefined) [o[kx], o[ky]] = f(c[kx]!, c[ky]!);
    return o;
  });
}

/** Recolour a nested SVG with plain fill/stroke/stop-color attributes (no filters: Inkscape and Illustrator ignore or rasterise them). */
function tintSvg(el: Element, color: string) {
  el.setAttribute('fill', color); // inherited by shapes that set no fill
  for (const e of [el, ...Array.from(el.querySelectorAll('*'))]) {
    for (const a of ['fill', 'stroke', 'stop-color']) {
      const v = e.getAttribute(a);
      if (v && v !== 'none') e.setAttribute(a, color);
    }
  }
}

function rasterDataUrl(logo: LogoAsset, tint: string | null): string {
  const img = logo.image as unknown as { width: number; height: number };
  const c = document.createElement('canvas');
  c.width = Math.max(1, img.width || 256); c.height = Math.max(1, img.height || 256);
  const g = c.getContext('2d')!;
  g.drawImage(logo.image!, 0, 0, c.width, c.height);
  if (tint) { g.globalCompositeOperation = 'source-in'; g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height); }
  return c.toDataURL('image/png');
}

/** 1 unit = 1 mm. Text and star are outlines, never <text>. */
export function exportSvg(L: Layout, logo: LogoAsset | null, s: DesignState, fontLabel: string): string {
  const shift = (cmds: PathCmd[]) => mapCmds(cmds, (x, y) => [x + L.ox, y + L.oy]);
  const W = n(L.W), H = n(L.H);
  const out: string[] = [
    `<svg xmlns="${SVG_NS}" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`,
    `<title>${esc(s.text)}</title>`,
    `<desc>Font: ${esc(fontLabel)}. 1 unit = 1 mm. Preview tool; confirm with your digitizer.</desc>`,
  ];
  if (L.text.length)
    out.push(`<path id="text" d="${pathToD(shift(L.text))}" fill="${s.textColor}" stroke="${s.textColor}" stroke-width="${EMB_TEXT}" stroke-linejoin="round"/>`);
  const lg = L.logo;
  if (lg?.path) {
    const co = Math.cos(lg.angle), si = Math.sin(lg.angle);
    const d = pathToD(shift(mapCmds(lg.path, (x, y) => {
      const u = (x - 0.5) * lg.size, v = (y - 0.5) * lg.size;
      return [lg.cx + u * co - v * si, lg.cy + u * si + v * co];
    })));
    out.push(`<path id="logo" d="${d}" fill="${s.logoColor}" stroke="${s.logoColor}" stroke-width="${EMB_LOGO}" stroke-linejoin="round"/>`);
  } else if (lg && logo) {
    const w = n(lg.size * (logo.aspect || 1)), h = n(lg.size);
    const tf = `translate(${n(lg.cx + L.ox)} ${n(lg.cy + L.oy)}) rotate(${n((lg.angle * 180) / Math.PI)})`;
    if (logo.kind === 'svg' && logo.svg) {
      const el = new DOMParser().parseFromString(logo.svg, 'image/svg+xml').documentElement;
      if (!s.logoOriginal) tintSvg(el, s.logoColor);
      el.setAttribute('x', String(n(-w / 2))); el.setAttribute('y', String(n(-h / 2)));
      el.setAttribute('width', String(w)); el.setAttribute('height', String(h));
      out.push(`<g id="logo" transform="${tf}">${new XMLSerializer().serializeToString(el)}</g>`);
    } else if (logo.image) {
      const href = rasterDataUrl(logo, s.logoOriginal ? null : s.logoColor);
      out.push(`<g id="logo" transform="${tf}"><image x="${n(-w / 2)}" y="${n(-h / 2)}" width="${w}" height="${h}" href="${href}" xlink:href="${href}"/></g>`);
    }
  }
  out.push('</svg>');
  return out.join('\n');
}

const MAX_SIDE = 4096, MAX_PX = 16e6, TARGET = 3000;

/** 3000 px on the long side, clamped to 4096 and 16 Mpx (iOS canvas limit). */
export function pngSize(W: number, H: number): { w: number; h: number } {
  const long = Math.max(W, H, 1e-6);
  const k = Math.min(TARGET / long, MAX_SIDE / long, Math.sqrt(MAX_PX / Math.max(W * H, 1e-6)));
  return { w: Math.max(1, Math.floor(W * k)), h: Math.max(1, Math.floor(H * k)) };
}

export function exportPng(L: Layout, logo: LogoAsset | null, s: DesignState, onBlack: boolean): Promise<Blob> {
  const art = paint(L, logo, s, pngSize(L.W, L.H).w / L.W, 'color');
  let c = art;
  if (onBlack) {
    c = document.createElement('canvas'); c.width = art.width; c.height = art.height;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(art, 0, 0);
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG export failed'))), 'image/png'));
}

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
};

export interface SpecIn {
  state: DesignState; layout: Layout; report: CheckReport | null; placementMM: number | null;
  fontLabel: string; fontLicence: string; custom: boolean;
  /** pass it to get the raster / stitchable-colour warnings */
  logo?: LogoAsset | null;
}

export function specMd({ state: s, layout: L, report, placementMM, fontLabel, fontLicence, custom, logo }: SpecIn): string {
  const hasLogo = !!L.logo;
  const style = `${s.weight} ${WEIGHT_NAMES[s.weight] ?? ''}`.trim() + (s.italic ? ', italic' : '');
  const lines = [
    `# Cap embroidery spec: ${s.text}`, '',
    report ? `- Ink size: ${n(report.inkW)} x ${n(report.inkH)} mm` : '- Ink size: not checked yet',
    `- Design box: ${n(L.W)} x ${n(L.H)} mm`,
    `- Thread colour, text: ${s.textColor}`,
    ...(hasLogo ? [`- Thread colour, logo: ${s.logoOriginal && logo?.kind !== 'star' ? 'original artwork colours' : s.logoColor}`] : []),
    `- Cap colour: ${s.capColor}`,
    custom ? `- Font: ${fontLabel} (user-supplied)` : `- Font: ${fontLabel} (${style}), licence ${fontLicence}`,
    ...(custom ? ['- Font licence: check that it allows embroidery use; this export contains glyph outlines only.'] : []),
    `- Cap height: ${n(L.capH)} mm`,
    `- x-height: ${n(L.xh)} mm`,
    `- Tracking: ${s.tracking} em`,
    `- Arc radius: ${L.R ? `${n(Math.abs(L.R))} mm (${L.R > 0 ? 'curves down' : 'curves up'})` : 'flat'}`,
    `- Placement: front centre, ${placementMM == null ? 'n/a' : n(placementMM)} mm above the brim seam along the crown`,
    '', '## Findings',
    ...(report?.findings.length ? report.findings.map((f) => `- ${f.level}: ${f.msg}`) : ['- none']),
    ...(L.missing.length ? [`- WARN: font has no glyph for: ${L.missing.join(' ')}`] : []),
  ];
  const warns = [...(logo?.warnings ?? [])];
  if (logo?.kind === 'png') warns.push('Raster logo: ask your embroiderer to redraw it as vectors.');
  if (logo?.kind === 'svg' && s.logoOriginal) warns.push('Logo keeps its original colours: confirm they are stitchable thread colours (limited palette, no gradients or fine detail).');
  if (hasLogo && warns.length) lines.push('', '## Logo', ...warns.map((w) => `- ${w}`));
  lines.push('', `RESULT: ${report ? (report.pass ? 'PASS' : 'FAIL') : 'NOT CHECKED'}`, '',
    'Preview tool only: confirm with your digitizer.', '',
    '## Credits',
    '- Cap model: "Baseball Cap" by Scott VanArsdale (vanart) on Sketchfab, CC BY 4.0, modified',
    custom ? `- Font: ${fontLabel} (user-supplied)` : `- Font: ${fontLabel}, ${fontLicence}`, '');
  return lines.join('\n');
}

/** Small PNG of the artwork box (100 mm wide = `px`), for saved-design cards. */
export async function thumbnailBlob(drawFlat: (c: HTMLCanvasElement, o: FlatOpts) => void, px: number): Promise<Blob> {
  const c = document.createElement('canvas');
  drawFlat(c, { pxPerMM: px / 100 });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Thumbnail failed'))), 'image/png'));
}

/** The five files of 03-ux 7.7, named `<name>-...`; the SVG is the main file. */
export async function bundleFiles(name: string, ex: Pick<ExportsApi, 'svg' | 'png' | 'pngOnBlack' | 'specMd' | 'mockup'>): Promise<BundleFile[]> {
  const base = name.replace(/[^\w .-]+/g, '_').trim() || 'design';
  const [png, black, mockup] = await Promise.all([ex.png(), ex.pngOnBlack(), ex.mockup().catch(() => null)]); // the preview may be unavailable: ship the rest
  return [
    { name: `${base}-artwork.svg`, blob: ex.svg(), main: true },
    { name: `${base}-artwork.png`, blob: png },
    { name: `${base}-artwork-on-black.png`, blob: black },
    { name: `${base}-spec.md`, blob: new Blob([ex.specMd()], { type: 'text/markdown' }) },
    ...(mockup ? [{ name: `${base}-mockup.png`, blob: mockup }] : []),
  ];
}

/** Spec as plain text (for "Copy message"): the markdown without heading marks. */
export const specPlain = (md: string) => md.replace(/^#+ /gm, '');
