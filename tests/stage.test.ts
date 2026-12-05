// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CheckReport, EngineStatus, Finding } from '../src/engine/types';
import { stubEngine } from './helpers';
import { createStore } from '../src/ui/store';
import { canvasLabel, fitPxPerMM, mount, pillState } from '../src/ui/stage/stage';
import type { Cmd, Ctx } from '../src/ui/types';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

const base = { empty: false, checking: false, hasReport: true, fails: 0, notes: 0 };

describe('pillState', () => {
  it('maps every state to its copy', () => {
    expect(pillState(base)).toEqual({ kind: 'ok', text: 'Ready to stitch' });
    expect(pillState({ ...base, notes: 2 })).toEqual({ kind: 'notes', text: 'Ready · 2 notes' });
    expect(pillState({ ...base, notes: 1 }).text).toBe('Ready · 1 note');
    expect(pillState({ ...base, fails: 2, notes: 1 })).toEqual({ kind: 'fail', text: '2 things to fix' });
    expect(pillState({ ...base, fails: 1 }).text).toBe('1 thing to fix');
    expect(pillState({ ...base, checking: true, fails: 2 })).toEqual({ kind: 'checking', text: 'Checking…' });
    expect(pillState({ ...base, hasReport: false }).kind).toBe('checking');
    expect(pillState({ ...base, empty: true, checking: true })).toEqual({ kind: 'empty', text: 'Add text or a logo' });
  });
});

describe('fit and label', () => {
  it('fits 100 x 60 mm inside the stage minus 24 px padding and the ruler', () => {
    expect(fitPxPerMM(390, 360, true)).toBeCloseTo(3.42, 5); // width-bound: (390 - 48) / 100
    expect(fitPxPerMM(760, 300, true)).toBeCloseTo((300 - 48 - 28) / 60, 5); // height-bound
    expect(fitPxPerMM(10, 10, false)).toBe(0.5);
  });
  it('describes the cap for screen readers', () => {
    const c = { capColor: '#1B2A4E', text: 'Weekend Club', textColor: '#F3EAD3' };
    expect(canvasLabel(c, 'left')).toBe('navy cap with Weekend Club in cream, left view');
    expect(canvasLabel({ ...c, text: ' ' }, 'close')).toBe('navy cap with no text, close-up view');
  });
});

function setup() {
  document.body.innerHTML = '<main class="stage"><div id="view"></div><div class="stage__overlay"></div></main>';
  const stage = document.querySelector<HTMLElement>('.stage')!;
  const overlay = document.querySelector<HTMLElement>('.stage__overlay')!;
  let status: (s: EngineStatus) => void = () => {}, report: (r: CheckReport) => void = () => {}, error: (m: string) => void = () => {};
  let view = 'front';
  const engine = {
    onStatus: (cb: (s: EngineStatus) => void) => { status = cb; cb({ scene: 'loading', checking: false }); },
    onReport: (cb: (r: CheckReport) => void) => { report = cb; },
    onError: (cb: (m: string) => void) => { error = cb; },
    onChange: () => {}, getView: () => view, setView: vi.fn((v: string) => { view = v; }),
    get: () => ({ capColor: '#1B2A4E', text: 'Hi', textColor: '#FFFFFF' }),
    drawFlat: vi.fn(), inkSize: () => ({ w: 10, h: 5 }),
  };
  const on = new Map<Cmd, (a?: unknown) => void>();
  const emit = vi.fn((c: Cmd, a?: unknown) => on.get(c)?.(a));
  const store = createStore();
  const ctx = {
    engine, store, cmd: { on: (c: Cmd, f: (a?: unknown) => void) => void on.set(c, f), emit },
    slots: { stage, overlay }, design: () => engine,
  } as unknown as Ctx;
  mount(ctx);
  const finding = (level: 'FAIL' | 'WARN'): Finding => ({ level, code: 'thin-stroke', part: 'text', msg: 'x' });
  return { stage, store, engine, emit, status, report: (f: Finding[]) => report({ findings: f, inkW: 1, inkH: 1, pass: !f.length }), error: (m: string) => error(m), finding };
}

describe('stage mount', () => {
  it('feeds status and report into the store', () => {
    const t = setup();
    expect(t.store.get().scene).toBe('loading');
    t.status({ scene: 'ready', checking: true });
    expect(t.store.get()).toMatchObject({ scene: 'ready', checking: true });
    t.report([t.finding('FAIL'), t.finding('FAIL'), t.finding('WARN')]);
    expect(t.store.get()).toMatchObject({ fails: 2, notes: 1 });
    expect(t.stage.querySelector('.pill')!.textContent).toContain('Checking');
  });

  it('skeleton while loading, 3D when ready, Artwork when failed, with the failed note', () => {
    const t = setup();
    expect(t.stage.dataset.mode).toBe('skel');
    t.status({ scene: 'ready', checking: false });
    expect(t.stage.dataset.mode).toBe('3d');
    t.store.set({ stage: 'artwork' });
    expect(t.stage.dataset.mode).toBe('artwork');
    t.store.set({ stage: '3d', kb: true });
    expect(t.stage.dataset.mode).toBe('artwork'); // keyboard forces Artwork without losing the choice
    t.store.set({ kb: false });
    t.status({ scene: 'failed', checking: false });
    expect(t.stage.dataset.mode).toBe('artwork');
    expect(t.stage.querySelector('.stage__note')!.textContent).toBe("3D preview isn't available in this browser. Everything else works.");
  });

  it('shows the slow-load note after 8 s and the lost note while paused', () => {
    vi.useFakeTimers();
    const t = setup();
    const note = t.stage.querySelector<HTMLElement>('.stage__note')!;
    expect(note.hidden).toBe(true);
    vi.advanceTimersByTime(8000);
    expect(note.textContent).toBe('Still loading the 3D cap… you can keep editing.');
    t.status({ scene: 'ready', checking: false });
    expect(note.hidden).toBe(true);
    t.status({ scene: 'lost', checking: false });
    expect(note.textContent).toBe('3D paused, trying to recover');
    t.status({ scene: 'ready', checking: false });
    expect(note.hidden).toBe(true);
  });

  it('pill opens Check; show-me switches to Artwork and draws rings for 3 s', () => {
    vi.useFakeTimers();
    const t = setup();
    t.status({ scene: 'ready', checking: false });
    t.report([]);
    t.stage.querySelector<HTMLElement>('.pill')!.click();
    expect(t.emit).toHaveBeenCalledWith('open-check');
    t.emit('show-me', [{ x: 10, y: -5 }, { x: 0, y: 0 }]);
    expect(t.store.get().stage).toBe('artwork');
    expect(t.stage.querySelectorAll('.art__ring')).toHaveLength(2);
    vi.advanceTimersByTime(3300);
    expect(t.stage.querySelectorAll('.art__ring')).toHaveLength(0);
  });

  it('view button sets aria-haspopup itself and the menu picks a view', () => {
    const t = setup();
    const btn = t.stage.querySelector<HTMLElement>('.pill--view')!;
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    btn.click();
    const items = [...document.querySelectorAll<HTMLElement>('[role=menuitemradio]')];
    expect(items.map((i) => i.textContent)).toEqual(['Front', 'Left', 'Right', 'Close-up']);
    expect(items[0]!.getAttribute('aria-checked')).toBe('true');
    items[1]!.click();
    expect(t.engine.setView).toHaveBeenCalledWith('left');
    expect(btn.textContent).toContain('Left');
  });

  it('engine errors become an alert toast, except when 3D failed', () => {
    const t = setup();
    t.error('Could not read that file');
    expect(document.querySelector('.toast[role=alert]')!.textContent).toContain('Could not read that file');
    document.querySelector('.toast')!.remove();
    t.status({ scene: 'failed', checking: false });
    t.error('Could not load the cap model');
    expect(document.querySelector('.toast')).toBeNull();
  });

  it('survives an engine that replays status and report synchronously on subscribe', () => {
    document.body.innerHTML = '<main class="stage"><div id="view"></div><div class="stage__overlay"></div></main>';
    const engine = stubEngine({
      status: { scene: 'ready', checking: false },
      report: { findings: [{ level: 'WARN', code: 'thin-stroke', part: 'text', msg: 'x' }], inkW: 1, inkH: 1, pass: true },
    });
    const store = createStore();
    const stage = document.querySelector<HTMLElement>('.stage')!;
    const ctx = { engine, store, cmd: { on() {}, emit() {} }, slots: { stage, overlay: stage.querySelector('.stage__overlay') }, design: () => engine } as unknown as Ctx;
    expect(() => mount(ctx)).not.toThrow();
    expect(store.get()).toMatchObject({ scene: 'ready', notes: 1, fails: 0 });
    expect(stage.dataset.mode).toBe('3d');
    expect(stage.querySelector('.pill')!.textContent).toContain('Ready · 1 note');
  });

  it('artwork canvas is an image only in Artwork mode; the pill reads engine A', () => {
    const t = setup();
    const c = t.stage.querySelector('.art__canvas')!;
    t.status({ scene: 'ready', checking: false });
    expect(c.getAttribute('aria-hidden')).toBe('true');
    t.store.set({ stage: 'artwork' });
    expect(c.getAttribute('aria-hidden')).toBe('false');
    expect(c.getAttribute('role')).toBe('img');
    expect(c.getAttribute('aria-label')).toBe(document.querySelector('#view')!.getAttribute('aria-label'));
  });
});
