import { describe, expect, it } from 'vitest';
import { clamp, DEFAULTS, fromHash, PRESETS, startupPlan, toHash } from '../src/state';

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
    const s = clamp({ text: 'x'.repeat(100), capH: 99, curve: -99, capColor: 'red', fontId: 'pacifico', italic: true });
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
  it('snaps weight to available faces, ties up', () => {
    expect(clamp({ fontId: 'montserrat', weight: 650 }).weight).toBe(700);
    expect(clamp({ fontId: 'pacifico', weight: 700 }).weight).toBe(400);
    expect(clamp({ fontId: 'charis', weight: 550 }).weight).toBe(700);
    expect(clamp({ fontId: 'charis', weight: 300 }).weight).toBe(400);
  });
  it('hash w: written only when non-default, bad values ignored, round-trips', () => {
    expect(toHash(clamp({ fontId: 'montserrat', weight: 500 }))).toBe('f=montserrat&w=500');
    expect(toHash(clamp({ fontId: 'pacifico' }))).toBe('f=pacifico');
    expect(fromHash('w=abc')).toEqual({});
    expect(fromHash('w=650')).toEqual({});
    const s = clamp({ fontId: 'slab', weight: 900, italic: false });
    expect(clamp(fromHash(toHash(s)))).toEqual(s);
  });
  it('custom font round-trips and range-checks weight', () => {
    const s = clamp({ fontId: 'custom', weight: 300, italic: false });
    expect(s).toMatchObject({ fontId: 'custom', weight: 300, italic: false });
    expect(toHash(s)).toContain('f=custom');
    expect(clamp(fromHash(toHash(s)))).toEqual(s);
    expect(clamp({ fontId: 'custom', weight: 1000 }).weight).toBe(700);
    expect(clamp({ fontId: 'custom', weight: 350 }).weight).toBe(700);
  });
  it('startupPlan precedence', () => {
    const cur = clamp({ text: 'Mine', capH: 7 });
    expect(startupPlan('', cur)).toEqual({ use: 'current', saveCurrentAsUnsaved: false });
    expect(startupPlan('#' + toHash(cur), cur)).toEqual({ use: 'current', saveCurrentAsUnsaved: false });
    expect(startupPlan('#t=Shared', cur)).toEqual({ use: 'hash', saveCurrentAsUnsaved: true });
    expect(startupPlan('', null)).toEqual({ use: 'defaults', saveCurrentAsUnsaved: false });
    expect(startupPlan('#t=Shared', null)).toEqual({ use: 'hash', saveCurrentAsUnsaved: false });
  });
});
