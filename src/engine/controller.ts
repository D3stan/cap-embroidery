import type opentype from 'opentype.js';
import { clamp, DEFAULTS } from '../state';
import { exportPng, exportSvg, specMd, thumbnailBlob, bundleFiles, specPlain } from './exports';
import { FONTS, getCustomFont, loadFont, registerCustomFont } from './fonts';
import { loadCustomFontFile } from './customFont';
import { layout } from './layout';
import { bbox, inkSize as paintInk, MASK_PAD, paint } from './paint';
import type { SceneApi, SlotScene } from './scene';
import { clamp01, type CompareMode } from './slot';
import { starPath } from './star';
import { checkDesign, PPM, type MaskIn } from './stitch';
import type { StitchJob, StitchResult } from './stitch.worker';
import type {
  CheckReport, CompareApi, CustomFont, DesignState, Engine, EngineStatus, Finding, FlatOpts, Layout, LogoAsset, PathCmd, SlotApi, ViewName,
} from './types';

/** Engine plus hooks only main.ts/app.ts need. */
export interface EngineX extends Engine {
  /** fires after every state/logo/font change (autosave, hash) */
  onChange(cb: () => void): () => void;
  reportError(msg: string): void;
  /** the user-supplied logo and font currently applied (never the default star) */
  getAssets(): { logo: LogoAsset | null; font: CustomFont | null };
  /** Stops the stitch worker and all callbacks (compare slot B). */
  destroy(): void;
}

/** Internal: a compare slot renders into another design's scene instead of owning a canvas. */
interface Sub { scene: Promise<SlotScene | null>; init(e: EngineX): Promise<void>; parentStatus(cb: (s: EngineStatus) => void): void }

export interface Jobs { layout: boolean; colors: boolean; geometry: boolean; capColor: boolean; stitch: boolean }

const COLOR_ONLY: (keyof DesignState)[] = ['logoColor', 'textColor', 'logoOriginal'];
const NO_LAYOUT: (keyof DesignState)[] = [...COLOR_ONLY, 'capColor', 'yoff'];

/** Pure: which jobs a change needs. `prev` null = first run. `force` = logo or font object changed. */
export function planJobs(prev: DesignState | null, next: DesignState, force: { logo?: boolean; font?: boolean } = {}): Jobs {
  if (!prev) return { layout: true, colors: true, geometry: true, capColor: true, stitch: true };
  const differs = (k: keyof DesignState) => prev[k] !== next[k];
  const keys = Object.keys(next) as (keyof DesignState)[];
  const layoutJob = !!(force.logo || force.font) || keys.some((k) => !NO_LAYOUT.includes(k) && differs(k));
  return {
    layout: layoutJob,
    colors: layoutJob || COLOR_ONLY.some(differs),
    geometry: layoutJob || differs('yoff'),
    capColor: differs('capColor'),
    stitch: layoutJob,
  };
}

const STAR: LogoAsset = { kind: 'star', aspect: 1, path: starPath(), warnings: [] };
const PREVIEW_FAILED = "The 3D preview couldn't load. Reload the page to try again.";
const MISSING_FONT = "This design uses a custom font that isn't on this device.";
const BOX_W = 100, BOX_H = 60;

/** Maps a finding's mask-mm points to artwork coords: mm from the centre of the artwork canvas, y down. */
export function toArtwork(f: Finding, l: Layout, lg: LogoAsset | null): Finding {
  if (!f.at || (f.part !== 'text' && f.part !== 'logo')) return f;
  let b0: number, b1: number;
  if (f.part === 'text') [b0, b1] = bbox(l.text);
  else {
    const h = (l.logo!.size * Math.hypot(1, lg?.aspect || 1)) / 2;
    b0 = l.logo!.cx - h; b1 = l.logo!.cy - h;
  }
  return { ...f, at: f.at.map((p) => ({ x: p.x - MASK_PAD + b0 + l.ox - l.W / 2, y: p.y - MASK_PAD + b1 + l.oy - l.H / 2 })) };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `flat` is the legacy v0.1 artwork element (removed in U16); the new UI owns its canvases via `drawFlat`. */
export const createEngine = (view: HTMLElement, initial: DesignState, flat?: HTMLElement): Promise<EngineX> =>
  build(view, initial, flat);

async function build(view: HTMLElement | null, initial: DesignState, flat?: HTMLElement, sub?: Sub): Promise<EngineX> {
  const fontKey = sub ? {} : undefined; // own custom-font slot for B
  let held = !!sub, destroyed = false;
  let state = clamp(initial);
  let applied: DesignState | null = null;
  let logo: LogoAsset | null = null;
  let customInfo: CustomFont | null = null;
  let logoDirty = false, fontDirty = false;
  let decalGeometry: typeof import('./wrap').decalGeometry | null = null;
  let scene: SlotScene | null = null, primary: SceneApi | null = null, pushed = false, bumpDirty = true;
  let curView: ViewName = 'left';
  let L: Layout | null = null, usedLogo: LogoAsset | null = null, usedState: DesignState | null = null;
  let fontLabel = '', fontLicence = '', usedCustom = false;
  let geoKey = '', placementMM: number | null = null;
  let report: CheckReport | null = null;
  let warnedMissing = false;
  let status: EngineStatus = { scene: 'loading', checking: false };
  const statusCbs: ((s: EngineStatus) => void)[] = [];
  const setStatus = (p: Partial<EngineStatus>) => {
    const next = { ...status, ...p };
    if (next.scene === status.scene && next.checking === status.checking) return;
    status = next;
    statusCbs.forEach((cb) => cb({ ...status }));
  };
  let inkCache: { w: number; h: number } | null = null;

  const changeCbs: (() => void)[] = [], reportCbs: ((r: CheckReport) => void)[] = [], errorCbs: ((m: string) => void)[] = [];
  let earlyErrors: string[] = [];
  const emitError = (m: string) => {
    if (errorCbs.length) errorCbs.forEach((cb) => cb(m)); else earlyErrors.push(m);
  };
  const changed = () => changeCbs.forEach((cb) => cb());
  let changePending = false; // fired from step(), once the change is laid out and painted

  const colorCv = document.createElement('canvas'), bumpCv = document.createElement('canvas');
  const flatCv = document.createElement('canvas');
  flatCv.style.cssText = 'max-width:100%;height:auto';
  flat?.replaceChildren(flatCv);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;

  const effLogo = (s: DesignState) => logo ?? (s.logoSize > 0 ? STAR : null);
  const ppmFor = (l: Layout) => {
    const lim = Math.min(4096, scene?.maxTextureSize ?? 4096);
    return Math.min(coarse ? 16 : 24, lim / Math.max(l.W, l.H, 1e-6));
  };

  // ---- stitch check: debounced, worker with main-thread fallback, stale results dropped ----
  let worker: Worker | null = null, workerDead = false, jobId = 0, stitchTimer: ReturnType<typeof setTimeout> | undefined;
  const deliver = (id: number, r: CheckReport, l: Layout, lg: LogoAsset | null) => {
    if (id !== jobId) return;
    const findings = r.findings.map((f) => toArtwork(f, l, lg));
    // the character would silently disappear from the stitch file, so this is a FAIL
    if (l.missing.length)
      findings.push({ level: 'FAIL', code: 'missing-glyph', part: 'text', count: l.missing.length, chars: l.missing.join(''),
        msg: `No glyph for: ${l.missing.join(' ')}` });
    report = { ...r, findings, pass: !findings.some((f) => f.level === 'FAIL') };
    setStatus({ checking: false });
    reportCbs.forEach((cb) => cb(report!));
  };
  const mask = (l: Layout, s: DesignState, name: 'text' | 'logo', lg: LogoAsset | null): MaskIn | null => {
    if (name === 'text' ? !l.text.length : !l.logo) return null;
    const c = paint(l, lg, s, PPM, name === 'text' ? 'mask-text' : 'mask-logo');
    const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const data = new Uint8Array(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3]! > 127 ? 1 : 0;
    return { name, w: c.width, h: c.height, data };
  };
  const runStitch = () => {
    if (!L || !usedState) { setStatus({ checking: false }); return; }
    const l = L, s = usedState, lg = usedLogo;
    const id = ++jobId;
    const masks = (['text', 'logo'] as const).map((n) => mask(l, s, n, lg)).filter((m): m is MaskIn => !!m);
    const ink = paintInk(colorCv, ppmFor(l)); // colorCv still holds this layout (paint is synchronous)
    const job: StitchJob = { id, masks, xh: l.xh, inkW: ink.w, inkH: ink.h };
    const local = () => deliver(id, checkDesign(job), l, lg);
    if (workerDead) return local();
    try {
      worker ??= new Worker(new URL('./stitch.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<StitchResult>) => deliver(e.data.id, e.data.report, l, lg);
      worker.onerror = () => { workerDead = true; worker = null; local(); };
      worker.postMessage(job, masks.map((m) => m.data.buffer));
    } catch {
      workerDead = true; worker = null; local();
    }
  };
  const scheduleStitch = () => { setStatus({ checking: true }); jobId++; /* drops results of jobs in flight */ clearTimeout(stitchTimer); stitchTimer = setTimeout(runStitch, 400); };

  // ---- pipeline ----
  const flatUpdate = () => {
    if (!flat) return;
    if (flatCv.width !== colorCv.width || flatCv.height !== colorCv.height) { flatCv.width = colorCv.width; flatCv.height = colorCv.height; }
    const g = flatCv.getContext('2d')!;
    g.clearRect(0, 0, flatCv.width, flatCv.height);
    g.drawImage(colorCv, 0, 0);
  };
  const pushDecal = (s: DesignState, l: Layout) => {
    if (!scene) return;
    if (bumpDirty) { paint(l, usedLogo, s, ppmFor(l), 'bump', bumpCv); bumpDirty = false; }
    const key = `${l.W}|${l.H}|${s.yoff}`;
    if (key !== geoKey || !pushed) {
      const r = decalGeometry!(scene.meridians(), l.W, l.H, s.yoff);
      geoKey = key; placementMM = r?.placementMM ?? null;
      scene.setDecal(r?.geo ?? null, colorCv, bumpCv);
      if (curView === 'close') primary?.setView('close', s.yoff);
    } else scene.markTexturesDirty();
    pushed = true;
  };

  const fallbackFont = () => loadFont('charis', DEFAULTS.weight, DEFAULTS.italic);
  async function resolveFont(s: DesignState): Promise<{ font: opentype.Font; label: string; licence: string; custom: boolean }> {
    if (s.fontId === 'custom') {
      const f = getCustomFont(fontKey);
      if (f && customInfo) { warnedMissing = false; return { font: f, label: customInfo.name, licence: 'user-supplied', custom: true }; }
      // keep state as 'custom' so the font can still arrive (startup restore); render with the default meanwhile
      if (!warnedMissing) { warnedMissing = true; emitError(MISSING_FONT); }
      return { font: await fallbackFont(), label: FONTS.charis.label, licence: FONTS.charis.license, custom: false };
    }
    const info = FONTS[s.fontId];
    return { font: await loadFont(s.fontId, s.weight, s.italic), label: info.label, licence: info.license, custom: false };
  }

  async function step() {
    if (destroyed) return;
    const s = state;
    const jobs = planJobs(applied, s, { logo: logoDirty, font: fontDirty });
    const needPush = !!scene && !pushed;
    if (!(jobs.layout || jobs.colors || jobs.geometry || jobs.capColor || needPush)) return;
    logoDirty = fontDirty = false;
    let l = L, lg = usedLogo;
    if (jobs.layout) {
      lg = effLogo(s);
      try {
        const f = await resolveFont(s);
        if (destroyed) return;
        try {
          l = layout(s, f.font, lg);
        } catch (e) {
          if (!f.custom) throw e;
          // a custom font that parses but fails in layout: drop it and use the default
          registerCustomFont(null, fontKey); customInfo = null;
          emitError(`The custom font couldn't be used (${msg(e)}); switched to the default font.`);
          state = clamp({ ...state, fontId: DEFAULTS.fontId });
          changePending = true; schedule();
          return;
        }
        fontLabel = f.label; fontLicence = f.licence; usedCustom = f.custom;
      } catch (e) {
        emitError(msg(e));
        if (applied && (s.fontId !== applied.fontId || s.weight !== applied.weight || s.italic !== applied.italic)) {
          // keep the previous font
          state = clamp({ ...state, fontId: applied.fontId, weight: applied.weight, italic: applied.italic });
          changePending = true; schedule();
        }
        return;
      }
      L = l; usedLogo = lg; bumpDirty = true;
    }
    if (!l) return;
    usedState = s;
    if (jobs.colors) {
      paint(l, lg, s, ppmFor(l), 'color', colorCv);
      inkCache = null;
      flatUpdate();
    }
    if (flat) flat.style.background = s.capColor; // thread colours need the cap behind them to be visible
    // the 3D side is optional: a throwing scene must not stop the check (the next change retries the push)
    if (scene && decalGeometry) {
      try {
        if (jobs.capColor || needPush) scene.setCapColor(s.capColor);
        if (jobs.geometry || needPush || jobs.colors) pushDecal(s, l);
      } catch (e) { pushed = false; emitError(msg(e)); }
    }
    applied = s;
    if (changePending) { changePending = false; changed(); }
    if (jobs.stitch) scheduleStitch();
  }

  let scheduled = false, running = false, again = false;
  async function run() {
    scheduled = false;
    if (running) { again = true; return; }
    running = true;
    try {
      do { again = false; await step(); } while (again);
    } catch (e) {
      emitError(msg(e));
    } finally { running = false; }
  }
  function schedule() {
    if (held || destroyed) return;
    if (running) again = true;
    if (!scheduled) { scheduled = true; requestAnimationFrame(run); }
  }

  // three.js stays out of the entry chunk; a failed chunk import must read as a plain message
  const libs = Promise.all([import('./scene'), import('./wrap')]).catch(() => { throw new Error(PREVIEW_FAILED); });
  const sceneP: Promise<SceneApi | SlotScene | null> = libs.then(([m, w]) => {
    decalGeometry = w.decalGeometry; // wrap.ts also imports three
    return sub ? sub.scene : m.initScene(view!, emitError, (lost) => setStatus({ scene: lost ? 'lost' : 'ready' }));
  }).then((sc) => {
    scene = sc;
    sub?.parentStatus((p) => { if (!destroyed) setStatus({ scene: p.scene }); }); // B follows A's context loss
    if (!sub) { primary = sc as SceneApi; if (curView !== 'left') primary.setView(curView, state.yoff); }
    if (status.scene !== 'lost') setStatus({ scene: sc ? 'ready' : 'failed' }); // the context may be lost while the model loads; a headless compare slot (no WebGL) stays failed
    schedule();
    return sc;
  });
  sceneP.catch((e) => { setStatus({ scene: 'failed' }); emitError(msg(e)); });

  const need = () => {
    if (!L || !usedState) throw new Error('The design is not ready yet.');
    return { L, s: usedState, lg: usedLogo };
  };

  const drawFlat = (c: HTMLCanvasElement, o: FlatOpts) => {
    const k = o.pxPerMM;
    c.width = Math.max(1, Math.round(BOX_W * k)); c.height = Math.max(1, Math.round(BOX_H * k));
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.bg !== false) {
      g.fillStyle = (usedState ?? state).capColor;
      g.fillRect(0, 0, c.width, c.height);
    }
    if (!L) return;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(colorCv, (BOX_W / 2 - L.W / 2) * k, (BOX_H / 2 - L.H / 2) * k, L.W * k, L.H * k);
    const cx = (BOX_W / 2) * k, cy = (BOX_H / 2) * k;
    if (o.limitBox) {
      g.save();
      g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.strokeRect(1, 1, c.width - 2, c.height - 2);
      g.restore();
    }
    for (const p of o.rings ?? []) {
      g.beginPath(); g.arc(cx + p.x * k, cy + p.y * k, 3 * k, 0, Math.PI * 2);
      g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
      g.lineWidth = 2; g.strokeStyle = '#e5484d'; g.stroke();
    }
  };

  // ---- compare: slot B lives in the same scene, with its own pipeline, worker and font ----
  let bView: SlotApi | null = null, bEngine: EngineX | null = null, bScene: ReturnType<SceneApi['addSlot']> | null = null;
  let gen = 0;
  let cMode: CompareMode = 'wipe', cSplit = 0.5, cGhost = 0.5;
  const pushCompare = () => (primary as SceneApi | null)?.setCompare(bEngine ? { mode: cMode, split: cSplit, ghost: cGhost } : null);
  const compareApi: CompareApi = {
    async start(b) {
      const sc = (await sceneP.catch(() => null)) as SceneApi | null; // no WebGL: B is a headless slot (Artwork compare only)
      compareApi.stop();
      const my = gen;
      const slot = sc?.addSlot() ?? null;
      let e: EngineX;
      try {
        e = await build(null, b.state, undefined, {
          scene: Promise.resolve(slot),
          parentStatus: (cb) => engine.onStatus(cb),
          init: async (x) => { x.setLogo(b.logo); if (b.font) await x.setCustomFont(b.font); },
        });
      } catch (x) { slot?.dispose(); throw x; }
      if (my !== gen) { e.destroy(); slot?.dispose(); throw new Error('compare cancelled'); } // stop() or a newer start() won
      bScene = slot; bEngine = e;
      // B exposes the SlotApi subset only (no exports, no nested compare)
      bView = { set: e.set, get: e.get, setLogo: e.setLogo, setCustomFont: e.setCustomFont, onReport: e.onReport, onStatus: e.onStatus,
        drawFlat: e.drawFlat, inkSize: e.inkSize, onChange: e.onChange };
      pushCompare();
      return bView;
    },
    stop() {
      gen++;
      bEngine?.destroy(); bScene?.dispose();
      bEngine = bScene = bView = null;
      pushCompare();
    },
    get b() { return bView; },
    setMode(m) { cMode = m; pushCompare(); },
    setSplit(x) { cSplit = clamp01(x); pushCompare(); },
    setGhost(o) { cGhost = clamp01(o); pushCompare(); },
  };

  const engine: EngineX = {
    set(patch) {
      const next = clamp({ ...state, ...patch });
      if ((Object.keys(next) as (keyof DesignState)[]).every((k) => next[k] === state[k])) return;
      state = next; changePending = true; schedule();
    },
    get: () => ({ ...state }),
    setLogo(a) { logo = a; logoDirty = true; changePending = true; schedule(); },
    async setCustomFont(f) {
      if (!f) {
        registerCustomFont(null, fontKey); customInfo = null;
        if (state.fontId === 'custom') state = clamp({ ...state, fontId: DEFAULTS.fontId });
      } else {
        const { parsed } = await loadCustomFontFile(f.bytes); // re-validates; throws a readable message
        registerCustomFont(parsed, fontKey); customInfo = f; warnedMissing = false;
      }
      fontDirty = true; changePending = true; schedule();
    },
    setView(v) { curView = v; primary?.setView(v, state.yoff); },
    getView: () => curView,
    onStatus(cb) { statusCbs.push(cb); cb({ ...status }); },
    drawFlat,
    inkSize() { return L ? (inkCache ??= paintInk(colorCv, ppmFor(L))) : { w: 0, h: 0 }; },
    compare: compareApi,
    onReport(cb) { reportCbs.push(cb); if (report) cb(report); },
    onError(cb) {
      errorCbs.push(cb);
      const e = earlyErrors; earlyErrors = [];
      e.forEach(cb);
    },
    onChange: (cb) => { changeCbs.push(cb); return () => void changeCbs.splice(changeCbs.indexOf(cb) >>> 0, 1); },
    reportError: emitError,
    destroy() {
      destroyed = true; registerCustomFont(null, fontKey); jobId++; clearTimeout(stitchTimer); worker?.terminate(); worker = null;
      statusCbs.length = reportCbs.length = changeCbs.length = errorCbs.length = 0;
    },
    getAssets: () => ({ logo, font: customInfo }),
    exports: {
      svg() { const { L, s, lg } = need(); return new Blob([exportSvg(L, lg, s, fontLabel)], { type: 'image/svg+xml' }); },
      png() { try { const { L, s, lg } = need(); return exportPng(L, lg, s, false); } catch (e) { return Promise.reject(e); } },
      pngOnBlack() { try { const { L, s, lg } = need(); return exportPng(L, lg, s, true); } catch (e) { return Promise.reject(e); } },
      specMd() {
        const { L, s, lg } = need();
        return specMd({ state: s, layout: L, report, placementMM, fontLabel, fontLicence, custom: usedCustom, logo: lg });
      },
      async mockup() { return ((await sceneP) as SceneApi).screenshot(); },
      thumbnail: (px = 256) => thumbnailBlob(drawFlat, px),
      bundle: (name) => bundleFiles(name, engine.exports),
      specText: () => specPlain(engine.exports.specMd()),
    },
  };
  if (sub) { await sub.init(engine); held = false; }
  if (!sub && (import.meta.env.DEV || import.meta.env.VITE_DEV_PAGES)) Object.assign(window, { __capEngine: engine });
  schedule();
  return engine;
}
