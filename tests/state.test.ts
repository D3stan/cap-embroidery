import { describe, expect, it } from 'vitest';
import { clamp, DEFAULTS, fromHash, PRESETS, toHash } from '../src/state';

describe('state', () => {
  it('defaults hash is empty and round-trips', () => {
    expect(toHash(DEFAULTS)).toBe('');
    expect(clamp(fromHash(''))).toEqual(DEFAULTS);
  });
  it('round-trips a typical design under 120 chars', () => {
    const s = clamp({ text: 'Est. 2026', fontId: 'montserrat', italic: false, capH: 7.5, tracking: 0.12, logoSize: 0,
      curve: -2, yoff: 4.5, logoOriginal: true, logoColor: '#ff0000', textColor: '#112233', capColor: '#abcdef' });
    const h = toHash(s);
    expect(h.length).toBeLessThan(120);
    expect(clamp(fromHash('#' + h))).toEqual(s);
  });
  it('round-trips italic off and non-default fonts', () => {
    for (const s of [clamp({ italic: false }), clamp({ fontId: 'montserrat' }), clamp({ fontId: 'pacifico' })])
      expect(clamp(fromHash(toHash(s)))).toEqual(s);
  });
  it('garbage hash yields defaults', () => {
    expect(fromHash('#t=%E0%A4%A&c=999&f=evil')).toEqual({});
    expect(clamp(fromHash('#t=%E0%A4%A&c=999&f=evil&h=999&lc=zzzzzz&y=NaN&k='))).toEqual(DEFAULTS);
  });
  it('clamp enforces ranges, text length, colours, italic support', () => {
    const s = clamp({ text: 'x'.repeat(100), capH: 99, curve: -99, capColor: 'red', fontId: 'slab', italic: true });
    expect(s.text.length).toBe(40);
    expect(s.capH).toBe(12);
    expect(s.curve).toBe(-8);
    expect(s.capColor).toBe(DEFAULTS.capColor);
    expect(s.italic).toBe(false);
  });
  it('presets are 4 short texts', () => {
    expect(PRESETS).toHaveLength(4);
    for (const p of PRESETS) expect(p.length).toBeLessThanOrEqual(40);
  });
});
