import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { fontPath } from '../src/engine/fonts';
import { layout } from '../src/engine/layout';
import { starPath } from '../src/engine/star';
import { PPM, checkDesign, checkMask, edtSq, ncomp, type MaskIn } from '../src/engine/stitch';
import type { PathCmd } from '../src/engine/types';
import { DEFAULTS } from '../src/state';

function rect(wmm: number, hmm: number, shapes: [number, number, number, number][]) {
  const w = (wmm * PPM) | 0, h = (hmm * PPM) | 0, m = new Uint8Array(w * h);
  for (const [x, y, sw, sh] of shapes)
    for (let j = Math.round(y * PPM); j < Math.round((y + sh) * PPM); j++)
      for (let i = Math.round(x * PPM); i < Math.round((x + sw) * PPM); i++) m[j * w + i] = 1;
  return { m, w, h };
}
const fails = (r: ReturnType<typeof rect>) => checkMask(r.m, r.w, r.h, 't').filter((f) => f.level === 'FAIL');

const find = (f: ReturnType<typeof checkMask>, code: string) => f.find((x) => x.code === code);

describe('stitch', () => {
  it('2 mm bar passes, 0.5 mm line fails', () => {
    expect(fails(rect(60, 40, [[10, 20, 40, 2]]))).toEqual([]);
    expect(fails(rect(60, 40, [[10, 20, 40, 0.5]])).length).toBeGreaterThan(0);
  });
  it('close bars fail with gap message', () => {
    const f = fails(rect(60, 40, [[10, 10, 40, 2], [10, 12.5, 40, 2]]));
    expect(f.some((x) => x.msg.includes('closer than'))).toBe(true);
    expect(find(f, 'merge')).toMatchObject({ level: 'FAIL', part: 'text', limit: 0.8 });
  });
  it('thin line: thin-stroke has the median width, breaks has no value', () => {
    const f = fails(rect(60, 40, [[10, 20, 40, 0.5]]));
    expect(find(f, 'thin-stroke')!.value).toBeCloseTo(0.5, 1);
    expect(find(f, 'thin-stroke')!.limit).toBe(0.9);
    expect(find(f, 'breaks')).toBeDefined();
  });
  it('0.7 mm bar: thin-joins WARN with area', () => {
    const f = checkMask(...(([r]) => [r.m, r.w, r.h, 'logo'] as const)([rect(60, 40, [[10, 20, 40, 0.75]])]));
    const w = find(f, 'thin-joins')!;
    expect(w).toMatchObject({ level: 'WARN', part: 'logo' });
    expect(w.value).toBeGreaterThan(0);
  });
  it('ring with 0.6 mm hole fails counter', () => {
    const f = fails(rect(60, 40, [[10, 10, 10, 3], [10, 13.6, 10, 3], [10, 10, 3.2, 6.6], [16.8, 10, 3.2, 6.6]]));
    expect(f.some((x) => x.msg.includes('counter'))).toBe(true);
  });
  it('counters are grouped into one finding with a point each', () => {
    const ring = (x: number) => [[x, 10, 10, 3], [x, 13.6, 10, 3], [x, 10, 3.2, 6.6], [x + 6.8, 10, 3.2, 6.6]] as [number, number, number, number][];
    const f = fails(rect(60, 40, [...ring(5), ...ring(30)])).filter((x) => x.code === 'counter');
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ count: 2, limit: 1 });
    expect(f[0]!.at).toHaveLength(2);
    // centre of the first hole: x = 5 + 5 = 10 mm, y = 13 + 0.3 = 13.3 mm
    expect(f[0]!.at![0]!.x).toBeCloseTo(10, 0);
    expect(f[0]!.at![0]!.y).toBeCloseTo(13.3, 0);
  });
  it('1 mm dot fails', () => {
    const f = fails(rect(60, 40, [[10, 20, 40, 2], [30, 30, 1, 1]]));
    expect(f.some((x) => x.msg.includes('across'))).toBe(true);
    const t = find(f, 'tiny-part')!;
    expect(t.value).toBeCloseTo(1, 1);
    expect(t.count).toBe(1);
    expect(t.at![0]!.x).toBeCloseTo(30.5, 0);
    expect(t.at![0]!.y).toBeCloseTo(30.5, 0);
  });
  it('x-height and too-big carry value and limit', () => {
    const base = { masks: [] as MaskIn[], xh: 3, inkW: 120, inkH: 30 };
    const r = checkDesign(base);
    expect(r.pass).toBe(false);
    expect(r.findings.find((x) => x.code === 'x-height')).toMatchObject({ part: 'design', value: 3, limit: 4 });
    expect(r.findings.find((x) => x.code === 'too-big')).toMatchObject({ part: 'design', value: 1.2 });
    expect(checkDesign({ ...base, xh: 5, inkW: 90 }).pass).toBe(true);
  });
  it('EDT matches brute force', () => {
    const w = 40, h = 40, m = new Uint8Array(w * h);
    let s = 1;
    for (let i = 0; i < m.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; m[i] = s % 100 < 70 ? 1 : 0; }
    const d = edtSq(m, w, h, 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let b = m[y * w + x] ? Infinity : 0;
      if (m[y * w + x]) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!m[j * w + i]) b = Math.min(b, (i - x) ** 2 + (j - y) ** 2);
      expect(d[y * w + x]).toBe(b);
    }
    expect(ncomp(m, w, h)).toBeGreaterThan(0);
  });
  it('2160x1360 mask is fast', () => {
    const r = rect(108, 68, [[10, 20, 80, 2], [10, 30, 80, 2], [20, 5, 2, 40]]);
    const t = performance.now();
    const f = checkMask(r.m, r.w, r.h, 'big');
    const ms = performance.now() - t;
    console.log(`big mask ${r.w}x${r.h}: ${ms.toFixed(0)} ms, ${f.length} findings`);
    // catches order-of-magnitude regressions; shared runners and loaded laptops jitter 2x
    expect(ms).toBeLessThan(process.env.CI ? 3000 : 5000);
  });
});

// Node has no canvas: scanline-fill the layout paths (non-zero winding), embolden like paint.ts, run the real check.
function flatten(cmds: PathCmd[], k = 8): [number, number][][] {
  const polys: [number, number][][] = [];
  let cur: [number, number][] = [], px = 0, py = 0;
  for (const c of cmds) {
    if (c.type === 'M') { if (cur.length) polys.push(cur); cur = [[c.x!, c.y!]]; }
    else if (c.type === 'L') cur.push([c.x!, c.y!]);
    else if (c.type === 'Q') for (let i = 1; i <= k; i++) {
      const t = i / k, u = 1 - t;
      cur.push([u * u * px + 2 * u * t * c.x1! + t * t * c.x!, u * u * py + 2 * u * t * c.y1! + t * t * c.y!]);
    } else if (c.type === 'C') for (let i = 1; i <= k; i++) {
      const t = i / k, u = 1 - t;
      cur.push([u ** 3 * px + 3 * u * u * t * c.x1! + 3 * u * t * t * c.x2! + t ** 3 * c.x!, u ** 3 * py + 3 * u * u * t * c.y1! + 3 * u * t * t * c.y2! + t ** 3 * c.y!]);
    }
    if (c.x !== undefined) { px = c.x; py = c.y!; }
  }
  if (cur.length) polys.push(cur);
  return polys;
}
function raster(cmds: PathCmd[], emb: number, name: string): MaskIn & { x0: number; x1: number; inkW: number; inkH: number } {
  const polys = flatten(cmds), pts = polys.flat();
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  const y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const pad = 2, w = Math.ceil((x1 - x0 + 2 * pad) * PPM), h = Math.ceil((y1 - y0 + 2 * pad) * PPM);
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yy = (y + 0.5) / PPM - pad + y0, xs: [number, number][] = [];
    for (const poly of polys) for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i]!, [bx, by] = poly[(i + 1) % poly.length]!;
      if ((ay <= yy) !== (by <= yy)) xs.push([ax + ((yy - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
    }
    xs.sort((p, q) => p[0] - q[0]);
    let wn = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      wn += xs[i]![1];
      if (!wn) continue;
      for (let x = Math.ceil((xs[i]![0] - x0 + pad) * PPM - 0.5); x < (xs[i + 1]![0] - x0 + pad) * PPM - 0.5; x++) m[y * w + x] = 1;
    }
  }
  // emboldening stroke = dilation by emb / 2
  const d = edtSq(m, w, h, 0), r2 = (emb / 2 * PPM) ** 2, out = new Uint8Array(m.length);
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= r2 ? 1 : 0;
  return { name, w, h, data: out, x0, x1, inkW: x1 - x0 + emb, inkH: y1 - y0 + emb };
}

describe('default design', () => {
  const b = readFileSync(`public/fonts/${fontPath(DEFAULTS.fontId as 'charis', DEFAULTS.weight, DEFAULTS.italic)}`);
  const font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const star = { kind: 'star' as const, aspect: 1, path: starPath(), warnings: [] };
  const L = layout(DEFAULTS, font, star);
  const text = raster(L.text, 0.2, 'text');

  // the star as paint.ts draws it: unit-box path scaled to `size`, rotated about its centre; emboldened by 0.4 mm
  const lg = L.logo!, cs = Math.cos(lg.angle), sn = Math.sin(lg.angle);
  const starCmds = star.path.map((c) => {
    const o: PathCmd = { type: c.type };
    for (const [kx, ky] of [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']] as const) {
      if (c[kx] === undefined || c[ky] === undefined) continue;
      const px = (c[kx]! - 0.5) * lg.size, py = (c[ky]! - 0.5) * lg.size;
      o[kx] = lg.cx + px * cs - py * sn; o[ky] = lg.cy + px * sn + py * cs;
    }
    return o;
  });
  const logo = raster(starCmds, 0.4, 'logo');
  const totalW = Math.max(text.x1, logo.x1) - Math.min(text.x0, logo.x0) + 0.2;
  const r = checkDesign({ masks: [text, logo], xh: L.xh, inkW: totalW, inkH: text.inkH });

  it('capH is 8.6 and the design is about 99 mm wide', () => {
    expect(DEFAULTS.capH).toBe(8.6);
    expect(totalW).toBeGreaterThan(97);
    expect(totalW).toBeLessThanOrEqual(100);
    expect(L.xh).toBeGreaterThanOrEqual(4);
  });
  it('fits the 100 mm front area', () => expect(r.findings.some((f) => f.code === 'too-big')).toBe(false));
  it('passes the stitch check', () => {
    expect(r.findings.filter((f) => f.level === 'FAIL')).toEqual([]);
    expect(r.pass).toBe(true);
  });
});
