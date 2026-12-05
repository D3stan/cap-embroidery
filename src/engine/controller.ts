import type opentype from 'opentype.js';
import { clamp, DEFAULTS } from '../state';
import { exportPng, exportSvg, specMd } from './exports';
import { FONTS, getCustomFont, loadFont, registerCustomFont } from './fonts';
import { loadCustomFontFile } from './customFont';
import { layout } from './layout';
import { inkSize, paint } from './paint';
import { initScene, type SceneApi } from './scene';
import { starPath } from './star';
import { checkDesign, PPM, type MaskIn } from './stitch';
import type { StitchJob, StitchResult } from './stitch.worker';
import type { CheckReport, CustomFont, DesignState, Engine, Layout, LogoAsset, ViewName } from './types';
import { decalGeometry } from './wrap';

/** Engine plus hooks only main.ts/app.ts need. */
export interface EngineX extends Engine {
  /** fires after every state/logo/font change (autosave, hash) */
  onChange(cb: () => void): void;
  reportError(msg: string): void;
}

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
const MISSING_FONT = "This design uses a custom font that isn't on this device.";
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function createEngine(view: HTMLElement, flat: HTMLElement, initial: DesignState): Promise<EngineX> {
  let state = clamp(initial);
  let applied: DesignState | null = null;
  let logo: LogoAsset | null = null;
  let customInfo: CustomFont | null = null;
  let logoDirty = false, fontDirty = false;
  let scene: SceneApi | null = null, pushed = false, bumpDirty = true;
  let curView: ViewName = 'left';
  let L: Layout | null = null, usedLogo: LogoAsset | null = null, usedState: DesignState | null = null;
  let fontLabel = '', fontLicence = '', usedCustom = false;
  let geoKey = '', placementMM: number | null = null;
  let report: CheckReport | null = null;
  let warnedMissing = false;

  const changeCbs: (() => void)[] = [], reportCbs: ((r: CheckReport) => void)[] = [], errorCbs: ((m: string) => void)[] = [];
  let earlyErrors: string[] = [];
  const emitError = (m: string) => {
    if (errorCbs.length) errorCbs.forEach((cb) => cb(m)); else earlyErrors.push(m);
  };
  const changed = () => changeCbs.forEach((cb) => cb());

  const colorCv = document.createElement('canvas'), bumpCv = document.createElement('canvas');
  const flatCv = document.createElement('canvas');
  flatCv.style.cssText = 'max-width:100%;height:auto';
  flat.replaceChildren(flatCv);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;

  const effLogo = (s: DesignState) => logo ?? (s.logoSize > 0 ? STAR : null);
  const ppmFor = (l: Layout) => {
    const lim = Math.min(4096, scene?.maxTextureSize ?? 4096);
    return Math.min(coarse ? 16 : 24, lim / Math.max(l.W, l.H, 1e-6));
  };

  // ---- stitch check: debounced, worker with main-thread fallback, stale results dropped ----
  let worker: Worker | null = null, workerDead = false, jobId = 0, stitchTimer: ReturnType<typeof setTimeout> | undefined;
  const deliver = (id: number, r: CheckReport, l: Layout) => {
    if (id !== jobId) return;
    const findings = [...r.findings];
    if (l.missing.length) findings.push({ level: 'WARN', msg: `No glyph for: ${l.missing.join(' ')}` });
    report = { ...r, findings };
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
    if (!L || !usedState) return;
    const l = L, s = usedState, lg = usedLogo;
    const id = ++jobId;
    const masks = (['text', 'logo'] as const).map((n) => mask(l, s, n, lg)).filter((m): m is MaskIn => !!m);
    const ink = inkSize(colorCv, ppmFor(l)); // colorCv still holds this layout (paint is synchronous)
    const job: StitchJob = { id, masks, xh: l.xh, inkW: ink.w, inkH: ink.h };
    const local = () => deliver(id, checkDesign(job), l);
    if (workerDead) return local();
    try {
      worker ??= new Worker(new URL('./stitch.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<StitchResult>) => deliver(e.data.id, e.data.report, l);
      worker.onerror = () => { workerDead = true; worker = null; local(); };
      worker.postMessage(job, masks.map((m) => m.data.buffer));
    } catch {
      workerDead = true; worker = null; local();
    }
  };
  const scheduleStitch = () => { clearTimeout(stitchTimer); stitchTimer = setTimeout(runStitch, 400); };

  // ---- pipeline ----
  const flatUpdate = () => {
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
      const r = decalGeometry(scene.meridians(), l.W, l.H, s.yoff);
      geoKey = key; placementMM = r?.placementMM ?? null;
      scene.setDecal(r?.geo ?? null, colorCv, bumpCv);
      if (curView === 'close') scene.setView('close', s.yoff);
    } else scene.markTexturesDirty();
    pushed = true;
  };

  const fallbackFont = () => loadFont('charis', DEFAULTS.weight, DEFAULTS.italic);
  async function resolveFont(s: DesignState): Promise<{ font: opentype.Font; label: string; licence: string; custom: boolean }> {
    if (s.fontId === 'custom') {
      const f = getCustomFont();
      if (f && customInfo) { warnedMissing = false; return { font: f, label: customInfo.name, licence: 'user-supplied', custom: true }; }
      // keep state as 'custom' so the font can still arrive (startup restore); render with the default meanwhile
      if (!warnedMissing) { warnedMissing = true; emitError(MISSING_FONT); }
      return { font: await fallbackFont(), label: FONTS.charis.label, licence: FONTS.charis.license, custom: false };
    }
    const info = FONTS[s.fontId];
    return { font: await loadFont(s.fontId, s.weight, s.italic), label: info.label, licence: info.license, custom: false };
  }

  async function step() {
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
        try {
          l = layout(s, f.font, lg);
        } catch (e) {
          if (!f.custom) throw e;
          // a custom font that parses but fails in layout: drop it and use the default
          registerCustomFont(null); customInfo = null;
          emitError(`The custom font couldn't be used (${msg(e)}); switched to the default font.`);
          state = clamp({ ...state, fontId: DEFAULTS.fontId });
          changed(); schedule();
          return;
        }
        fontLabel = f.label; fontLicence = f.licence; usedCustom = f.custom;
      } catch (e) {
        emitError(msg(e));
        if (applied && (s.fontId !== applied.fontId || s.weight !== applied.weight || s.italic !== applied.italic)) {
          // keep the previous font
          state = clamp({ ...state, fontId: applied.fontId, weight: applied.weight, italic: applied.italic });
          changed(); schedule();
        }
        return;
      }
      L = l; usedLogo = lg; bumpDirty = true;
    }
    if (!l) return;
    usedState = s;
    if (jobs.colors) {
      paint(l, lg, s, ppmFor(l), 'color', colorCv);
      flatUpdate();
    }
    flat.style.background = s.capColor; // thread colours need the cap behind them to be visible
    if (scene) {
      if (jobs.capColor || needPush) scene.setCapColor(s.capColor);
      if (jobs.geometry || needPush || jobs.colors) pushDecal(s, l);
    }
    applied = s;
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
    if (running) again = true;
    if (!scheduled) { scheduled = true; requestAnimationFrame(run); }
  }

  const sceneP = initScene(view, emitError).then((sc) => { scene = sc; schedule(); return sc; });
  sceneP.catch((e) => emitError(msg(e)));

  const need = () => {
    if (!L || !usedState) throw new Error('The design is not ready yet.');
    return { L, s: usedState, lg: usedLogo };
  };

  const engine: EngineX = {
    set(patch) {
      const next = clamp({ ...state, ...patch });
      if ((Object.keys(next) as (keyof DesignState)[]).every((k) => next[k] === state[k])) return;
      state = next; changed(); schedule();
    },
    get: () => ({ ...state }),
    setLogo(a) { logo = a; logoDirty = true; changed(); schedule(); },
    async setCustomFont(f) {
      if (!f) {
        registerCustomFont(null); customInfo = null;
        if (state.fontId === 'custom') state = clamp({ ...state, fontId: DEFAULTS.fontId });
      } else {
        const { parsed } = await loadCustomFontFile(f.bytes); // re-validates; throws a readable message
        registerCustomFont(parsed); customInfo = f; warnedMissing = false;
      }
      fontDirty = true; changed(); schedule();
    },
    setView(v) { curView = v; scene?.setView(v, state.yoff); },
    onReport(cb) { reportCbs.push(cb); if (report) cb(report); },
    onError(cb) {
      errorCbs.push(cb);
      const e = earlyErrors; earlyErrors = [];
      e.forEach(cb);
    },
    onChange: (cb) => { changeCbs.push(cb); },
    reportError: emitError,
    exports: {
      svg() { const { L, s, lg } = need(); return new Blob([exportSvg(L, lg, s, fontLabel)], { type: 'image/svg+xml' }); },
      png() { try { const { L, s, lg } = need(); return exportPng(L, lg, s, false); } catch (e) { return Promise.reject(e); } },
      pngOnBlack() { try { const { L, s, lg } = need(); return exportPng(L, lg, s, true); } catch (e) { return Promise.reject(e); } },
      specMd() {
        const { L, s, lg } = need();
        return specMd({ state: s, layout: L, report, placementMM, fontLabel, fontLicence, custom: usedCustom, logo: lg });
      },
      async mockup() { return (await sceneP).screenshot(); },
    },
  };
  schedule();
  return engine;
}
