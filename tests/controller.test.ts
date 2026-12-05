// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createEngine, planJobs } from '../src/engine/controller';
import { DEFAULTS } from '../src/state';

const J = (patch: Partial<typeof DEFAULTS>, force = {}) => planJobs(DEFAULTS, { ...DEFAULTS, ...patch }, force);

describe('planJobs', () => {
  it('first run does everything', () => {
    expect(planJobs(null, DEFAULTS)).toEqual({ layout: true, colors: true, geometry: true, capColor: true, stitch: true });
  });
  it('no change: nothing', () => {
    expect(Object.values(J({})).some(Boolean)).toBe(false);
  });
  it('colours only: repaint colours, no layout/geometry/stitch', () => {
    expect(J({ textColor: '#ffffff' })).toEqual({ layout: false, colors: true, geometry: false, capColor: false, stitch: false });
    expect(J({ capColor: '#000000' })).toEqual({ layout: false, colors: false, geometry: false, capColor: true, stitch: false });
  });
  it('yoff: geometry only', () => {
    expect(J({ yoff: 3 })).toEqual({ layout: false, colors: false, geometry: true, capColor: false, stitch: false });
  });
  it('text, size, curve, weight, font, logo/font objects: full layout', () => {
    for (const p of [{ text: 'x' }, { capH: 7 }, { curve: 1 }, { weight: 400 }, { fontId: 'slab' as const }, { logoSize: 0 }])
      expect(J(p)).toMatchObject({ layout: true, colors: true, geometry: true, stitch: true });
    expect(J({}, { logo: true }).layout).toBe(true);
    expect(J({}, { font: true }).layout).toBe(true);
  });
});

describe('engine contract', () => {
  it('reports status at once, ends in failed without WebGL, and exposes view/ink/stubs', async () => {
    const engine = await createEngine(document.createElement('div'), DEFAULTS);
    const seen: string[] = [];
    engine.onStatus((s) => seen.push(`${s.scene}/${s.checking}`));
    expect(seen[0]).toBe('loading/false');
    await vi.waitFor(() => expect(seen.at(-1)).toMatch(/^failed/));
    expect(engine.getView()).toBe('left');
    engine.setView('front');
    expect(engine.getView()).toBe('front');
    expect(engine.inkSize()).toEqual({ w: 0, h: 0 });
    expect(() => engine.compare.setSplit(0.5)).toThrow('not implemented (E2)');
    await expect(engine.compare.start({ state: DEFAULTS, logo: null, font: null })).rejects.toThrow('E2');
    await expect(engine.exports.thumbnail()).rejects.toThrow('not implemented (E1b)');
    expect(() => engine.exports.specText()).toThrow('E1b');
  });
});
