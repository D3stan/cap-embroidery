import type { Font } from 'opentype.js';
import type { DesignState, Layout, LogoAsset, PathCmd } from './types';

export const PAD = 0.5;
/** embroidery stroke widths (mm) added around fills; half of each extends the ink */
export const EMB_TEXT = 0.2;
export const EMB_LOGO = 0.4;

/** Arc bend: the centre (cx, cy) stays, ends dip (R > 0) or lift (R < 0). Returns the point and its rotation `a`. */
export function bend(x: number, y: number, R: number, cx: number, cy: number): { x: number; y: number; a: number } {
  if (!R) return { x, y, a: 0 };
  const t = (x - cx) / R, rr = R + (cy - y);
  return { x: cx + rr * Math.sin(t), y: cy - (rr * Math.cos(t) - R), a: t };
}

type Pt = [number, number];
/** every coordinate pair of a path, endpoints and control points */
function points(c: PathCmd): Pt[] {
  const p: Pt[] = [];
  if (c.x1 !== undefined) p.push([c.x1, c.y1!]);
  if (c.x2 !== undefined) p.push([c.x2, c.y2!]);
  if (c.x !== undefined) p.push([c.x, c.y!]);
  return p;
}

/** Map every point of a path through f (as build_logo.py's MapPen does). */
function mapPath(cmds: PathCmd[], f: (x: number, y: number) => { x: number; y: number }): PathCmd[] {
  return cmds.map((c) => {
    const o: PathCmd = { type: c.type };
    if (c.x1 !== undefined) { const q = f(c.x1, c.y1!); o.x1 = q.x; o.y1 = q.y; }
    if (c.x2 !== undefined) { const q = f(c.x2, c.y2!); o.x2 = q.x; o.y2 = q.y; }
    if (c.x !== undefined) { const q = f(c.x, c.y!); o.x = q.x; o.y = q.y; }
    return o;
  });
}

type Box = [number, number, number, number];
const grow = (b: Box, [x, y]: Pt, pad: number): void => {
  b[0] = Math.min(b[0], x - pad); b[1] = Math.min(b[1], y - pad);
  b[2] = Math.max(b[2], x + pad); b[3] = Math.max(b[3], y + pad);
};

/** Cap-height and x-height as fractions of the em, from glyphs H and x (OS/2 as fallback). */
function ratios(font: Font): { cap: number; x: number } {
  const em = font.unitsPerEm, os2 = (font.tables as { os2?: { sCapHeight?: number; sxHeight?: number } }).os2;
  const top = (ch: string): number | null => {
    const g = font.charToGlyph(ch);
    return g.index ? g.getBoundingBox().y2 / em : null;
  };
  return { cap: top('H') ?? (os2?.sCapHeight ?? 0.7 * em) / em, x: top('x') ?? (os2?.sxHeight ?? 0.5 * em) / em };
}

/**
 * Lay out logo | gap | text in mm, y down, baseline y = 0 before bending.
 * Output coordinates are bent but not yet offset: add (ox, oy) to get canvas coordinates in [0, W] x [0, H].
 * logo.size is the logo box height in mm (width = size * aspect); (cx, cy) is its bent centre, angle in radians.
 */
export function layout(s: DesignState, font: Font, logo: LogoAsset | null): Layout {
  const r = ratios(font);
  const fontMM = s.capH / r.cap, xh = r.x * fontMM, scale = fontMM / font.unitsPerEm;
  const R = s.curve ? 1000 / s.curve : 0;

  // glyphs: stringToGlyphs maps codepoints; index 0 is .notdef
  const chars = [...s.text];
  const glyphs = font.stringToGlyphs(s.text);
  const missing: string[] = [];
  chars.forEach((ch, i) => { if (!/\s/.test(ch) && !glyphs[i]?.index && !missing.includes(ch)) missing.push(ch); });

  const track = s.tracking * fontMM;
  const logoH = logo && s.logoSize > 0 ? s.logoSize : 0;
  const logoW = logoH * (logo?.aspect ?? 1);
  const tx = logoH ? logoW + 0.5 * xh : 0, sy = -s.capH / 2;

  // straight text path
  const straight: PathCmd[] = [];
  let pen = 0;
  glyphs.forEach((g, i) => {
    for (const c of g.getPath(tx + pen, 0, fontMM).commands) straight.push(c as PathCmd);
    const next = glyphs[i + 1];
    pen += g.advanceWidth! * scale + (next ? font.getKerningValue(g, next) * scale : 0) + track;
  });

  // straight bounds (for the arc centre), from path points and the logo box
  const sb: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of straight) for (const p of points(c)) grow(sb, p, 0);
  if (logoH) { grow(sb, [0, sy - logoH / 2], 0); grow(sb, [logoW, sy + logoH / 2], 0); }
  if (sb[0] > sb[2]) { sb[0] = sb[1] = 0; sb[2] = sb[3] = 1; }
  const cx = (sb[0] + sb[2]) / 2, cy = (sb[1] + sb[3]) / 2;

  const text = mapPath(straight, (x, y) => bend(x, y, R, cx, cy));
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of text) for (const p of points(c)) grow(b, p, EMB_TEXT / 2);

  let lg: Layout['logo'] = null;
  if (logo && logoH) {
    const m = bend(logoW / 2, sy, R, cx, cy), co = Math.cos(m.a), si = Math.sin(m.a);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Pt[]) {
      const du = (u * logoW) / 2, dv = (v * logoH) / 2;
      grow(b, [m.x + du * co - dv * si, m.y + du * si + dv * co], EMB_LOGO / 2);
    }
    lg = { cx: m.x, cy: m.y, angle: m.a, size: logoH, ...(logo.path ? { path: logo.path } : {}) };
  }
  if (b[0] > b[2]) { b[0] = b[1] = 0; b[2] = b[3] = 1; }

  return {
    text, logo: lg,
    W: b[2] - b[0] + 2 * PAD, H: b[3] - b[1] + 2 * PAD, ox: PAD - b[0], oy: PAD - b[1],
    fontMM, xh, capH: s.capH, R, missing,
  };
}
