import { describe, expect, it } from 'vitest';
import type { CheckReport, DesignState, Finding } from '../src/engine/types';
import { cardsFor, fixesFor } from '../src/ui/fixes';
import { DEFAULTS } from '../src/state';

const st = (o: Partial<DesignState> = {}): DesignState => Object.freeze({ ...DEFAULTS, capH: 8.2, ...o }) as DesignState;
const fi = (o: Partial<Finding> & Pick<Finding, 'code'>): Finding => ({ level: 'FAIL', part: 'text', msg: o.code, ...o });
const rep = (o: Partial<CheckReport> = {}): CheckReport => ({ findings: [], inkW: 38.2, inkH: 5.5, pass: false, ...o });
const patches = (f: Finding, s: DesignState, r = rep()) => fixesFor(f, s, r).fixes.map((x) => [x.label, x.patch]);
const MONT = { fontId: 'montserrat', weight: 600 } as const;

describe('fixesFor (03-ux 7.4.1)', () => {
  it('too-big: shrink to fit, round down, 0.97 margin, logo scaled too', () => {
    const info = fixesFor(fi({ code: 'too-big', part: 'design' }), st(), rep({ inkW: 104, inkH: 13 }));
    expect(info.title).toBe('Bigger than the 100 × 60 mm front area: 104 × 13 mm');
    expect(info.fixes).toEqual([{ id: 'shrink', label: 'Shrink to fit', msg: 'Shrunk to fit', patch: { capH: 7.6, logoSize: 4.6 } }]);
    expect(info.hint).toBe('Or shorten the text.');
  });
  it('too-big: height-limited, logoSize 0 untouched, clamped to range', () => {
    const f = fi({ code: 'too-big', part: 'design' });
    expect(fixesFor(f, st({ logoSize: 0 }), rep({ inkW: 50, inkH: 80 })).fixes[0].patch).toEqual({ capH: 5.9 });
    expect(fixesFor(f, st({ capH: 3.1, logoSize: 0 }), rep({ inkW: 300, inkH: 10 })).fixes[0].patch).toEqual({ capH: 3 });
    expect(fixesFor(f, st({ capH: 3, logoSize: 0 }), rep({ inkW: 300, inkH: 10 })).fixes).toEqual([]);
  });
  it('missing-glyph: navigation to the font row, one entry per character', () => {
    const info = fixesFor(fi({ code: 'missing-glyph', chars: 'ßß' }), st(), rep());
    expect(info.title).toBe('This font has no ‘ß’');
    expect(info.fixes).toEqual([{ id: 'font', label: 'Choose another font', msg: '', nav: 'font' }]);
  });
  it('x-height: bigger x 4/value x 1.02 (up to 0.1) and capitals', () => {
    const f = fi({ code: 'x-height', part: 'design', value: 2.2, limit: 4 });
    expect(fixesFor(f, st(), rep()).title).toBe('Small letters are 2.2 mm tall, need 4 mm');
    expect(patches(f, st({ capH: 5 }))).toEqual([['Make letters bigger', { capH: 9.3 }], ['Use capitals', { text: 'WEEKEND CLUB' }]]);
    expect(patches(f, st({ capH: 5, text: 'ABC' }))).toEqual([['Make letters bigger', { capH: 9.3 }]]);
  });
  it('x-height: bigger is clamped to 12 and hidden when it would not fit or not change', () => {
    const f = fi({ code: 'x-height', part: 'design', value: 2.2, limit: 4 });
    expect(patches(f, st())[0]).toEqual(['Make letters bigger', { capH: 12 }]);
    expect(patches(f, st({ capH: 12 })).map((x) => x[0])).toEqual(['Use capitals']);
    expect(patches(f, st({ capH: 5 }), rep({ inkW: 70 })).map((x) => x[0])).toEqual(['Use capitals']); // 70 x 1.86 > 100
  });
  it('thin-stroke text: next heavier weight, letters bigger x 0.9/value x 1.05', () => {
    const f = fi({ code: 'thin-stroke', value: 0.8, limit: 0.9 });
    expect(fixesFor(f, st(), rep()).title).toBe('Letters are too thin: 0.8 mm, need 0.9 mm');
    expect(patches(f, st(MONT))).toEqual([['Make bolder', { weight: 700 }], ['Make letters bigger', { capH: 9.7 }]]);
  });
  it('thin-stroke text: no heavier face (charis 700, pacifico, custom) hides the weight fix', () => {
    const f = fi({ code: 'thin-stroke', value: 0.8, limit: 0.9 });
    for (const s of [st(), st({ fontId: 'pacifico', weight: 400 }), st({ fontId: 'custom', weight: 400 })]) {
      expect(patches(f, s).map((x) => x[0])).toEqual(['Make letters bigger']);
    }
  });
  it('thin-stroke logo: logo bigger only', () => {
    const f = fi({ code: 'thin-stroke', part: 'logo', value: 0.7, limit: 0.9 });
    expect(fixesFor(f, st(), rep()).title).toBe('Lines in your logo are too thin');
    expect(patches(f, st())).toEqual([['Make logo bigger', { logoSize: 6.8 }]]);
  });
  it('breaks: bolder + bigger x 1.2 (text), bigger x 1.2 (logo)', () => {
    expect(patches(fi({ code: 'breaks' }), st(MONT))).toEqual([['Make bolder', { weight: 700 }], ['Make bigger', { capH: 9.9 }]]);
    expect(patches(fi({ code: 'breaks', part: 'logo' }), st({ ...MONT }))).toEqual([['Make logo bigger', { logoSize: 6 }]]);
    expect(fixesFor(fi({ code: 'breaks' }), st(), rep()).title).toBe('Thin parts will break or vanish');
  });
  it('tiny-part: bigger x limit/value x 1.05', () => {
    const f = fi({ code: 'tiny-part', value: 0.9, limit: 1.2 });
    expect(fixesFor(f, st(), rep()).title).toBe('Some parts are tiny: 0.9 mm, need 1.2 mm (dots, full stops)');
    expect(patches(f, st())).toEqual([['Make letters bigger', { capH: 11.5 }]]);
    expect(patches({ ...f, part: 'logo' }, st())).toEqual([['Make logo bigger', { logoSize: 7 }]]);
  });
  it('counter: bigger x 1.2 and next lighter weight; logo bigger only', () => {
    const f = fi({ code: 'counter', count: 5, value: 0.7, limit: 1.2 });
    expect(fixesFor(f, st(MONT), rep()).title).toBe('Holes in 5 letters will fill in');
    expect(patches(f, st(MONT))).toEqual([['Make letters bigger', { capH: 9.9 }], ['Make lighter', { weight: 500 }]]);
    expect(patches(f, st({ fontId: 'montserrat', weight: 400 })).map((x) => x[0])).toEqual(['Make letters bigger', 'Choose another font']);
    // Pacifico at the largest size: nothing left to press but another font (#33)
    expect(fixesFor(f, st({ fontId: 'pacifico', weight: 400, capH: 12 }), rep()).fixes).toEqual([{ id: 'font', label: 'Choose another font', msg: '', nav: 'font' }]);
    const lg = fi({ code: 'counter', part: 'logo' });
    expect(fixesFor(lg, st(), rep()).title).toBe('Small holes in your logo will fill in');
    expect(patches(lg, st())).toEqual([['Make logo bigger', { logoSize: 6 }]]);
  });
  it('merge: tracking + 0.04 and lighter; logo bigger only', () => {
    const f = fi({ code: 'merge' });
    expect(fixesFor(f, st(), rep()).title).toBe('Letters are too close and will run together');
    expect(patches(f, st(MONT))).toEqual([['More letter spacing', { tracking: 0.1 }], ['Make lighter', { weight: 500 }]]);
    expect(patches(f, st({ tracking: 0.28 }))).toEqual([['More letter spacing', { tracking: 0.3 }], ['Make lighter', { weight: 400 }]]);
    expect(patches(f, st({ tracking: 0.3 })).map((x) => x[0])).toEqual(['Make lighter', 'Choose another font']);
    // script face: spacing only pulls the joins apart, so it is never offered (#33)
    expect(fixesFor(f, st({ fontId: 'pacifico', weight: 400 }), rep()).fixes.map((x) => x.id)).toEqual(['font']);
    const lg = fi({ code: 'merge', part: 'logo' });
    expect(fixesFor(lg, st(), rep()).title).toBe('Parts of your logo are too close');
    expect(patches(lg, st())).toEqual([['Make logo bigger', { logoSize: 6 }]]);
  });
  it('counter without a measured value, and thin-joins as a plain note', () => {
    const info = fixesFor(fi({ code: 'counter', limit: 1, count: 1 }), st(MONT), rep());
    expect(info.title).toBe('Hole in 1 letter will fill in');
    expect(info.why).toBe('Like the hole in e, a or o: they need to be at least 1 mm wide.');
    expect(fixesFor(fi({ code: 'thin-joins', level: 'WARN', part: 'logo' }), st(), rep())).toMatchObject({ title: 'Fine details in your logo are thin', fixes: [] });
  });
  it('hides enlarging fixes that would leave 100 x 60 and shows conflict copy', () => {
    const wide = rep({ inkW: 90 });
    expect(fixesFor(fi({ code: 'breaks' }), st({ fontId: 'custom' }), wide)).toMatchObject({
      fixes: [], hint: 'Shorten the text, remove the logo, or pick a bolder font' });
    expect(fixesFor(fi({ code: 'counter', part: 'logo' }), st(), rep({ inkH: 55 })).hint)
      .toBe('Simplify your logo file (thicker lines, fewer small details)');
  });
  it('hides a fix when the clamped patch equals the current state', () => {
    expect(fixesFor(fi({ code: 'tiny-part', value: 0.9, limit: 1.2 }), st({ capH: 12 }), rep()).fixes).toEqual([]);
    expect(fixesFor(fi({ code: 'counter', part: 'logo' }), st({ logoSize: 30 }), rep({ inkW: 10, inkH: 3 })).fixes).toEqual([]);
  });
  it('is pure: same input gives the same output and nothing is mutated', () => {
    const s = st(MONT), r = Object.freeze(rep()), f = Object.freeze(fi({ code: 'counter', count: 2, value: 0.7 }));
    expect(fixesFor(f, s, r)).toEqual(fixesFor(f, s, r));
    expect(s).toEqual(st(MONT));
  });
  it('default letter height is 8.6 mm', () => expect(DEFAULTS.capH).toBe(8.6));
});

describe('cardsFor', () => {
  it('one card per code + part, worst first, FAIL and WARN apart', () => {
    const findings = [
      fi({ code: 'merge' }), fi({ code: 'counter', value: 1 }), fi({ code: 'counter', value: 2 }), fi({ code: 'counter', part: 'logo' }),
      fi({ code: 'x-height', part: 'design', value: 2, limit: 4 }), fi({ code: 'too-big', part: 'design' }),
      fi({ code: 'thin-joins', level: 'WARN' }), fi({ code: 'tiny-part', level: 'WARN' }),
    ];
    const r = rep({ findings });
    expect(cardsFor(findings, 'FAIL', st(), r).map((c) => c.key))
      .toEqual(['too-big:design', 'x-height:design', 'counter:text', 'counter:logo', 'merge:text']);
    expect(cardsFor(findings, 'WARN', st(), r).map((c) => c.key)).toEqual(['tiny-part:text', 'thin-joins:text']);
  });
});
