// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { fontPath, getCustomFont, registerCustomFont } from '../src/engine/fonts';
import { clamp01, ghostMat, sideRects, sideZoom, wipeRects } from '../src/engine/slot';
import { DEFAULTS } from '../src/state';

describe('slot geometry (pure)', () => {
  it('clamps split/ghost to 0..1 and NaN to 0', () => {
    expect([clamp01(-1), clamp01(2), clamp01(0.3), clamp01(NaN)]).toEqual([0, 1, 0.3, 0]);
  });
  it('ghost alphaTest never hides B at low opacity', () => {
    expect(ghostMat(0.1).alphaTest).toBeCloseTo(0.035);
    expect(ghostMat(0).alphaTest).toBe(0.01);
    expect(ghostMat(0.9).alphaTest).toBeCloseTo(0.315);
    expect(ghostMat(5).opacity).toBe(1);
  });
  it('wipe rects split the viewport at x', () => {
    const [a, b] = wipeRects(400, 200, 0.25);
    expect(a).toEqual({ x: 0, y: 0, w: 100, h: 200 });
    expect(b).toEqual({ x: 100, y: 0, w: 300, h: 200 });
    expect(wipeRects(400, 200, 9)[1].w).toBe(0);
  });
  it('side rects: A left on wide, A above B (y up) on portrait', () => {
    expect(sideRects(400, 200).map((r) => r.x)).toEqual([0, 200]);
    const [a, b] = sideRects(200, 400);
    expect(a.y).toBe(200); expect(b.y).toBe(0);
  });
  it('side zoom fits a wide half out (about 0.7), never zooms in', () => {
    expect(sideZoom(sideRects(1000, 500)[0], 1000, 500)).toBeCloseTo(0.7);
    expect(sideZoom(sideRects(500, 1000)[0], 500, 1000)).toBe(1);
  });
});

describe('custom font registry is keyed by slot', () => {
  it('B does not see or clear A', () => {
    const f = {} as opentype.Font, g = {} as opentype.Font, k = {};
    registerCustomFont(f);
    registerCustomFont(g, k);
    expect(getCustomFont()).toBe(f); expect(getCustomFont(k)).toBe(g);
    registerCustomFont(null, k);
    expect(getCustomFont(k)).toBeNull(); expect(getCustomFont()).toBe(f);
    registerCustomFont(null);
  });
});

describe('compare engine (fake scene)', () => {
  const raw = readFileSync(`public/fonts/${fontPath('charis', 700, false)}`);
  const font = opentype.parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  const workers: FakeWorker[] = [];
  class FakeWorker {
    onmessage = null; onerror = null; terminated = false;
    constructor() { workers.push(this); }
    postMessage() {}
    terminate() { this.terminated = true; }
  }

  async function load() {
    vi.resetModules();
    vi.stubGlobal('Worker', FakeWorker);
    const canvas = () => ({ width: 4, height: 4, getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(64) }) }) });
    vi.doMock('../src/engine/fonts', async (o) => ({ ...(await o<object>()), loadFont: async () => font }));
    vi.doMock('../src/engine/paint', async (o) => ({
      ...(await o<object>()),
      paint: (_a: unknown, _b: unknown, _c: unknown, _d: unknown, _e: unknown, c?: object) => c ?? canvas(),
      inkSize: () => ({ w: 1, h: 1 }),
    }));
    vi.doMock('../src/engine/wrap', () => ({ decalGeometry: () => ({ geo: null, placementMM: 1 }) }));
    const calls: string[] = [], cmp: unknown[] = [];
    const mkSlot = (id: string) => ({
      maxTextureSize: 4096, meridians: () => [], markTexturesDirty() {},
      setCapColor: (h: string) => calls.push(`${id}:cap:${h}`), setDecal: () => calls.push(`${id}:decal`),
    });
    let disposed = 0;
    const hooks: { onAdd?: () => void } = {};
    vi.doMock('../src/engine/scene', () => ({
      initScene: async () => ({
        ...mkSlot('A'), setView() {}, screenshot: async () => new Blob(), setCompare: (c: unknown) => cmp.push(c),
        addSlot: () => { hooks.onAdd?.(); return { ...mkSlot('B'), dispose: () => { disposed++; } }; },
      }),
    }));
    const { createEngine } = await import('../src/engine/controller');
    const A = await createEngine(document.createElement('div'), DEFAULTS);
    return { A, calls, cmp, hooks, disposed: () => disposed };
  }
  const start = (A: Awaited<ReturnType<typeof load>>['A'], extra = {}) =>
    A.compare.start({ state: { ...DEFAULTS, capColor: '#ff0000', text: 'B' }, logo: null, font: null, ...extra });

  it('start/stop: own decal + cap colour, own worker, clamped setters, stop cleans up', async () => {
    const { A, calls, cmp, disposed } = await load();
    const B = await start(A);
    expect(A.compare.b).toBe(B);
    expect('exports' in B).toBe(false);
    expect(B.get().text).toBe('B'); expect(A.get().text).toBe(DEFAULTS.text);
    await vi.waitFor(() => expect(calls).toContain('B:cap:#ff0000'));
    expect(calls).toContain('A:decal'); expect(calls).toContain('B:decal');
    A.compare.setSplit(7); A.compare.setGhost(-3); A.compare.setMode('ghost');
    expect(cmp.at(-1)).toEqual({ mode: 'ghost', split: 1, ghost: 0 });
    await vi.waitFor(() => expect(workers.length).toBe(2), { timeout: 3000 }); // one stitch worker per slot
    A.compare.stop();
    expect(A.compare.b).toBeNull(); expect(disposed()).toBe(1); expect(cmp.at(-1)).toBeNull();
    expect(workers.some((w) => w.terminated)).toBe(true);
    vi.unstubAllGlobals();
  });

  it('stop() during an in-flight start cancels it and frees its slot', async () => {
    const { A, hooks, disposed } = await load();
    hooks.onAdd = () => A.compare.stop(); // lands while B is being built
    await expect(start(A)).rejects.toThrow('compare cancelled');
    expect(A.compare.b).toBeNull(); expect(disposed()).toBe(1);
  });

  it('overlapping starts: only the last one survives', async () => {
    const { A, disposed } = await load();
    const p1 = start(A), p2 = start(A);
    const r1 = expect(p1).rejects.toThrow('compare cancelled');
    const b2 = await p2; await r1;
    expect(A.compare.b).toBe(b2); expect(disposed()).toBe(1);
  });

  it('a failed start disposes its slot', async () => {
    const { A, disposed } = await load();
    await expect(start(A, { font: { bytes: new ArrayBuffer(8), name: 'bad' } })).rejects.toThrow();
    expect(A.compare.b).toBeNull(); expect(disposed()).toBe(1);
  });
});
