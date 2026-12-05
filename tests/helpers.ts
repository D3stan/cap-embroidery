import { vi } from 'vitest';
import type { AppApi, Assets, CheckReport, DesignState, Engine, EngineStatus, ViewName } from '../src/engine/types';

const off = () => {};
const noop = () => off; // listener registrars return an unsubscribe

export const STUB_STATE: DesignState = {
  text: '', fontId: 'charis', weight: 400, italic: false, capH: 8, tracking: 0, logoSize: 0, curve: 0, yoff: 0,
  logoOriginal: true, logoColor: '#ffffff', textColor: '#ffffff', capColor: '#000000',
};

export interface StubEngineOpts {
  state?: Partial<DesignState>;
  /** call listeners back synchronously while registering, like the real engine's replay */
  status?: EngineStatus;
  report?: CheckReport;
  ink?: { w: number; h: number };
}

/** Full no-op Engine (plus `onChange`, as EngineX has). Pass `status`/`report` to replay them immediately on subscribe. */
export function stubEngine(o: StubEngineOpts = {}): Engine & { onChange(cb: () => void): () => void } {
  let view: ViewName = 'front';
  const state = { ...STUB_STATE, ...o.state };
  return {
    set: vi.fn(), get: () => state, setLogo: vi.fn(), setCustomFont: vi.fn(async () => {}),
    setView: vi.fn((v: ViewName) => { view = v; }), getView: () => view,
    onReport: (cb: (r: CheckReport) => void) => { if (o.report) cb(o.report); return off; },
    onError: noop,
    onStatus: (cb: (s: EngineStatus) => void) => { if (o.status) cb({ ...o.status }); return off; },
    onChange: noop,
    drawFlat: vi.fn(), inkSize: () => o.ink ?? { w: 10, h: 5 },
    compare: { start: vi.fn(), stop: vi.fn(), b: null, setMode: vi.fn(), setSplit: vi.fn(), setGhost: vi.fn() },
    exports: {
      svg: () => new Blob(), png: async () => new Blob(), pngOnBlack: async () => new Blob(), specMd: () => '', mockup: async () => new Blob(),
      thumbnail: async () => new Blob(), bundle: async () => [], specText: () => '',
    },
  } as unknown as Engine & { onChange(cb: () => void): () => void };
}

const NO_ASSETS: Assets = { logo: null, font: null };

/** Full no-op AppApi. */
export function stubApp(): AppApi {
  return {
    uploadLogo: vi.fn(async () => []), removeLogo: vi.fn(), uploadFont: vi.fn(async () => []), removeFont: vi.fn(),
    hasLogo: () => false, customFontName: () => null, listDesigns: vi.fn(async () => []),
    saveDesign: vi.fn(async () => 'id'), renameDesign: vi.fn(async () => {}), duplicateDesign: vi.fn(async () => 'id'),
    readDesign: vi.fn(async () => ({ state: STUB_STATE, assets: NO_ASSETS, warnings: [] })),
    storageStatus: () => 'ok', parseLogo: vi.fn(), parseFont: vi.fn(), currentAssets: () => NO_ASSETS, restoreAssets: vi.fn(async () => {}),
    exportDesignFile: vi.fn(), loadDesign: vi.fn(async () => []), deleteDesign: vi.fn(async () => {}), exportDesign: vi.fn(async () => {}),
    exportAllDesigns: vi.fn(async () => {}), importDesigns: vi.fn(async () => []), shareLink: () => 'http://localhost/', onDesignsChanged: noop,
  } as unknown as AppApi;
}
