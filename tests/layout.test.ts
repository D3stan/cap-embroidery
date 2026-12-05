import { readFileSync, statSync } from 'node:fs';
import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { FONTS, FONT_IDS, fontPath, hasItalic } from '../src/engine/fonts';
import { bend, layout } from '../src/engine/layout';
import { starPath } from '../src/engine/star';
import type { DesignState, FontId, PathCmd } from '../src/engine/types';

const load = (id: FontId, italic = false): opentype.Font => {
  const b = readFileSync(`public/fonts/${fontPath(id, italic)}`);
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};
const S: DesignState = {
  text: 'H', fontId: 'charis', italic: false, capH: 8, tracking: 0, logoSize: 0, curve: 0, yoff: 0,
  logoOriginal: false, logoColor: '#e0b04a', textColor: '#ffffff', capColor: '#1f2a44',
};
const charis = load('charis'), slab = load('slab');

describe('bend', () => {
  const R = 100, cx = 50, cy = 5;
  it('keeps the centre fixed and is identity for R = 0', () => {
    const c = bend(cx, cy, R, cx, cy);
    expect(c.x).toBeCloseTo(cx); expect(c.y).toBeCloseTo(cy); expect(c.a).toBe(0);
    expect(bend(7, 3, 0, cx, cy)).toEqual({ x: 7, y: 3, a: 0 });
  });
  it('preserves arc length along the middle line', () => {
    const e = bend(cx + 30, cy, R, cx, cy);
    // chord of an arc of length 30 on radius 100
    const t = 30 / R;
    expect(Math.hypot(e.x - cx, e.y - cy)).toBeCloseTo(2 * R * Math.sin(t / 2), 6);
    expect(e.a).toBeCloseTo(t, 9);
    const n = 1000; let len = 0, prev = bend(cx - 30, cy, R, cx, cy);
    for (let i = 1; i <= n; i++) {
      const p = bend(cx - 30 + (60 * i) / n, cy, R, cx, cy);
      len += Math.hypot(p.x - prev.x, p.y - prev.y); prev = p;
    }
    expect(Math.abs(len - 60) / 60).toBeLessThan(0.001);
  });
  it('ends dip for R > 0 and lift for R < 0 (y down)', () => {
    expect(bend(cx + 30, cy, R, cx, cy).y).toBeGreaterThan(cy);
    expect(bend(cx + 30, cy, -R, cx, cy).y).toBeLessThan(cy);
  });
});

describe('layout', () => {
  it('H is capH tall', () => {
    const L = layout(S, charis, null);
    const ys = L.text.flatMap((c) => [c.y, c.y1, c.y2]).filter((v): v is number => v !== undefined);
    expect(-Math.min(...ys)).toBeCloseTo(S.capH, 1);
    expect(Math.abs(-Math.min(...ys) - S.capH)).toBeLessThan(0.02);
    expect(L.capH).toBe(8);
  });
  // Charis SIL has no pair kerning (no kern feature in its GPOS), so this uses Roboto Slab
  it('kerns AV narrower than the A+V advances', () => {
    const A = slab.charToGlyph('A'), V = slab.charToGlyph('V');
    const L = layout({ ...S, text: 'AV' }, slab, null), k = L.fontMM / slab.unitsPerEm;
    const kern = slab.getKerningValue(A, V);
    expect(kern).toBeLessThan(0);
    const inkW = L.W - 1 - 0.2; // minus PAD both sides and the emboldening stroke
    const kerned = (A.advanceWidth! + kern) * k + V.getBoundingBox().x2 * k - A.getBoundingBox().x1 * k;
    const plain = (A.advanceWidth! + V.advanceWidth!) * k;
    expect(inkW).toBeCloseTo(kerned, 6);
    expect(inkW).toBeLessThan(plain);
  });
  it('tracking adds tracking * fontMM per gap', () => {
    const a = layout({ ...S, text: 'HHHH' }, charis, null), b = layout({ ...S, text: 'HHHH', tracking: 0.1 }, charis, null);
    expect(b.W - a.W).toBeCloseTo(0.1 * a.fontMM * 3, 6);
  });
  it('reports missing glyphs', () => {
    expect(layout({ ...S, text: 'A😀 …' }, charis, null).missing).toEqual(['😀']);
  });
  it('places a logo left of the text, centred on the capitals, and grows bounds', () => {
    const star: { kind: 'star'; aspect: number; path: PathCmd[]; warnings: string[] } = { kind: 'star', aspect: 1, path: starPath(), warnings: [] };
    const a = layout(S, charis, null), b = layout({ ...S, logoSize: 10 }, charis, star);
    expect(b.logo).not.toBeNull();
    expect(b.logo!.cy).toBeCloseTo(-S.capH / 2);
    expect(b.W).toBeGreaterThan(a.W + 10);
    expect(b.logo!.path).toBe(star.path);
  });
  it('curve keeps everything finite and R = 1000 / curve', () => {
    const L = layout({ ...S, text: 'Weekend Club', curve: 12 }, charis, null);
    expect(L.R).toBeCloseTo(1000 / 12);
    expect(Number.isFinite(L.W) && L.W > 0 && L.H > 0).toBe(true);
    expect(L.ox).toBeGreaterThan(0);
  });
  it('handles empty text', () => {
    const L = layout({ ...S, text: '' }, charis, null);
    expect(L.W).toBeGreaterThan(0); expect(L.missing).toEqual([]);
  });
});

describe('star', () => {
  it('has one contour filling the unit box', () => {
    const p = starPath();
    expect(p.filter((c) => c.type === 'M')).toHaveLength(1);
    expect(p.filter((c) => c.type === 'Z')).toHaveLength(1);
    const v = p.flatMap((c) => [c.x, c.y, c.x1, c.y1]).filter((n): n is number => n !== undefined);
    expect(Math.min(...v)).toBeCloseTo(0); expect(Math.max(...v)).toBeCloseTo(1);
  });
});

describe('font files', () => {
  for (const id of FONT_IDS) for (const italic of [false, true]) {
    if (italic && !hasItalic(id)) continue;
    it(`${id}${italic ? ' italic' : ''}: glyphs for … x H, size`, () => {
      const f = load(id, italic);
      for (const ch of ['…', 'x', 'H']) expect(f.charToGlyph(ch).index, ch).toBeGreaterThan(0);
      expect(statSync(`public/fonts/${fontPath(id, italic)}`).size).toBeLessThanOrEqual(60 * 1024);
    });
  }
  it('registry lists existing licence files', () => {
    for (const id of FONT_IDS) { expect(statSync(`public/fonts/${id}/OFL.txt`).size).toBeGreaterThan(0); expect(FONTS[id].id).toBe(id); }
  });
});
