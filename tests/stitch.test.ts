import { describe, expect, it } from 'vitest';
import { PPM, checkMask, edtSq, ncomp } from '../src/engine/stitch';

function rect(wmm: number, hmm: number, shapes: [number, number, number, number][]) {
  const w = (wmm * PPM) | 0, h = (hmm * PPM) | 0, m = new Uint8Array(w * h);
  for (const [x, y, sw, sh] of shapes)
    for (let j = Math.round(y * PPM); j < Math.round((y + sh) * PPM); j++)
      for (let i = Math.round(x * PPM); i < Math.round((x + sw) * PPM); i++) m[j * w + i] = 1;
  return { m, w, h };
}
const fails = (r: ReturnType<typeof rect>) => checkMask(r.m, r.w, r.h, 't').filter((f) => f.level === 'FAIL');

describe('stitch', () => {
  it('2 mm bar passes, 0.5 mm line fails', () => {
    expect(fails(rect(60, 40, [[10, 20, 40, 2]]))).toEqual([]);
    expect(fails(rect(60, 40, [[10, 20, 40, 0.5]])).length).toBeGreaterThan(0);
  });
  it('close bars fail with gap message', () => {
    const f = fails(rect(60, 40, [[10, 10, 40, 2], [10, 12.5, 40, 2]]));
    expect(f.some((x) => x.msg.includes('closer than'))).toBe(true);
  });
  it('ring with 0.6 mm hole fails counter', () => {
    const f = fails(rect(60, 40, [[10, 10, 10, 3], [10, 13.6, 10, 3], [10, 10, 3.2, 6.6], [16.8, 10, 3.2, 6.6]]));
    expect(f.some((x) => x.msg.includes('counter'))).toBe(true);
  });
  it('1 mm dot fails', () => {
    const f = fails(rect(60, 40, [[10, 20, 40, 2], [30, 30, 1, 1]]));
    expect(f.some((x) => x.msg.includes('across'))).toBe(true);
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
    expect(ms).toBeLessThan(1500);
  });
});
