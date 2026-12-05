import type { DesignState, Layout, LogoAsset, PathCmd } from './types';

export type PaintMode = 'color' | 'bump' | 'mask-text' | 'mask-logo';

const EMB_TEXT = 0.2; // emboldening stroke (mm), matches layout bounds
const EMB_LOGO = 0.4;
export const MASK_PAD = 2;   // mm around the single element in mask modes

const r = (n: number | undefined) => +(n ?? 0).toFixed(3);

/** SVG path data string; also reused by exports. */
export function pathToD(cmds: PathCmd[]): string {
  return cmds
    .map((c) => {
      switch (c.type) {
        case 'M': case 'L': return `${c.type}${r(c.x)} ${r(c.y)}`;
        case 'Q': return `Q${r(c.x1)} ${r(c.y1)} ${r(c.x)} ${r(c.y)}`;
        case 'C': return `C${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)} ${r(c.x)} ${r(c.y)}`;
        default: return 'Z';
      }
    })
    .join('');
}

const PAIRS = [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']] as const;

/** Map every coordinate of a path (used to scale the unit-box star). */
function mapCmds(cmds: PathCmd[], f: (x: number, y: number) => [number, number]): PathCmd[] {
  return cmds.map((c) => {
    const o: PathCmd = { type: c.type };
    for (const [kx, ky] of PAIRS) {
      if (c[kx] !== undefined && c[ky] !== undefined) [o[kx], o[ky]] = f(c[kx], c[ky]);
    }
    return o;
  });
}

export function bbox(cmds: PathCmd[]): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of cmds) {
    for (const [kx, ky] of PAIRS) {
      if (c[kx] === undefined || c[ky] === undefined) continue;
      b[0] = Math.min(b[0], c[kx]); b[2] = Math.max(b[2], c[kx]);
      b[1] = Math.min(b[1], c[ky]); b[3] = Math.max(b[3], c[ky]);
    }
  }
  return b;
}

function tinted(img: CanvasImageSource, w: number, h: number, color: string): HTMLCanvasElement {
  const t = document.createElement('canvas');
  t.width = Math.max(1, Math.round(w)); t.height = Math.max(1, Math.round(h));
  const g = t.getContext('2d')!;
  g.drawImage(img, 0, 0, t.width, t.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
  return t;
}

/** Draw text and/or logo; layout mm coordinates shifted by (ox, oy), scaled by ppm. */
function drawArt(g: CanvasRenderingContext2D, L: Layout, logo: LogoAsset | null, s: DesignState,
  ppm: number, ox: number, oy: number, what: 'both' | 'text' | 'logo', white: boolean) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (what !== 'logo' && L.text.length) {
    g.setTransform(ppm, 0, 0, ppm, ox * ppm, oy * ppm);
    g.fillStyle = g.strokeStyle = white ? '#fff' : s.textColor;
    g.lineWidth = EMB_TEXT;
    const p = new Path2D(pathToD(L.text));
    g.fill(p); g.stroke(p);
  }
  const lg = L.logo;
  if (what === 'text' || !lg) return;
  // rigid: move to the centre, rotate, draw in a box centred on 0,0
  g.setTransform(ppm, 0, 0, ppm, ox * ppm, oy * ppm);
  g.translate(lg.cx, lg.cy); g.rotate(lg.angle);
  if (lg.path) {
    g.fillStyle = g.strokeStyle = white ? '#fff' : s.logoColor;
    g.lineWidth = EMB_LOGO;
    const p = new Path2D(pathToD(mapCmds(lg.path, (x, y) => [(x - 0.5) * lg.size, (y - 0.5) * lg.size])));
    g.fill(p); g.stroke(p);
  } else if (logo?.image) {
    // layout convention: size = box height, width = size * aspect
    const a = logo.aspect || 1, w = lg.size * a, h = lg.size;
    const src = white || !s.logoOriginal
      ? tinted(logo.image, w * ppm, h * ppm, white ? '#fff' : s.logoColor)
      : logo.image;
    g.drawImage(src, -w / 2, -h / 2, w, h);
  }
}

/**
 * Paint at `ppm` pixels per mm. 'color' = thread colours on transparent; 'bump' = white-on-black height map
 * with satin ridges; 'mask-text'/'mask-logo' = that one element in white on transparent, bbox + 2 mm pad
 * (threshold alpha). Pass `canvas` to reuse it (resized only when the size changed).
 */
export function paint(L: Layout, logo: LogoAsset | null, s: DesignState, ppm: number, mode: PaintMode,
  canvas?: HTMLCanvasElement): HTMLCanvasElement {
  const isMask = mode === 'mask-text' || mode === 'mask-logo';
  let { ox, oy, W, H } = L;
  if (isMask) {
    let b: [number, number, number, number] | null = null;
    if (mode === 'mask-text') b = L.text.length ? bbox(L.text) : null;
    else if (L.logo) { const h = L.logo.size * Math.hypot(1, logo?.aspect || 1) / 2; b = [L.logo.cx - h, L.logo.cy - h, L.logo.cx + h, L.logo.cy + h]; }
    if (b) { ox = MASK_PAD - b[0]; oy = MASK_PAD - b[1]; W = b[2] - b[0] + 2 * MASK_PAD; H = b[3] - b[1] + 2 * MASK_PAD; }
    else W = H = 0;
  }

  const c = canvas ?? document.createElement('canvas');
  const w = Math.max(2, Math.ceil(W * ppm)), h = Math.max(2, Math.ceil(H * ppm));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);

  if (mode === 'bump') {
    // blur without ctx.filter (Safari/iOS ignore it): paint at 1/4 size, smooth-upscale
    const q = 4, sc = document.createElement('canvas');
    sc.width = Math.max(2, Math.ceil(w / q)); sc.height = Math.max(2, Math.ceil(h / q));
    const sg = sc.getContext('2d')!;
    sg.fillStyle = '#000'; sg.fillRect(0, 0, sc.width, sc.height);
    drawArt(sg, L, logo, s, ppm / q, ox, oy, 'both', true);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(sc, 0, 0, sc.width, sc.height, 0, 0, w, h);
    // satin-stitch ridges, ~0.35 mm apart
    g.globalCompositeOperation = 'multiply';
    const t = document.createElement('canvas'), n = Math.max(4, Math.round(0.35 * ppm));
    t.width = t.height = n;
    const tg = t.getContext('2d')!;
    tg.fillStyle = '#fff'; tg.fillRect(0, 0, n, n);
    tg.strokeStyle = '#9a9a9a'; tg.lineWidth = Math.max(1, n / 4);
    for (const o of [-n, 0, n]) { tg.beginPath(); tg.moveTo(o, n); tg.lineTo(o + n, 0); tg.stroke(); }
    g.fillStyle = g.createPattern(t, 'repeat')!; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  } else if (W > 0) {
    drawArt(g, L, logo, s, ppm, ox, oy, mode === 'mask-text' ? 'text' : mode === 'mask-logo' ? 'logo' : 'both', isMask);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/** Real thread extent in mm from painted alpha (glyph boxes overstate it). */
export function inkSize(c: HTMLCanvasElement, ppm: number): { w: number; h: number } {
  const a = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (a[(y * c.width + x) * 4 + 3]! > 127) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? { w: 0, h: 0 } : { w: (x1 - x0 + 1) / ppm, h: (y1 - y0 + 1) / ppm };
}
