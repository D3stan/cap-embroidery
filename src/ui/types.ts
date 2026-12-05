import type { AppApi, CustomFont, DesignState, Engine, LogoAsset } from '../engine/types';

// shortcut: placeholders for the E1a contracts (EngineStatus, Assets, SlotApi) that are not in engine/types.ts yet;
// replace these with imports from '../engine/types' once E1a lands.
export interface EngineStatus { scene: 'loading' | 'ready' | 'failed' | 'lost'; checking: boolean }
export interface BlobFile { bytes: ArrayBuffer; name: string; type?: string }
export interface Assets { logo: { asset: LogoAsset; blob: BlobFile } | null; font: { font: CustomFont; blob: BlobFile } | null }
export type SlotApi = Pick<Engine, 'set' | 'get' | 'setLogo' | 'setCustomFont' | 'onReport'> & {
  onStatus(cb: (s: EngineStatus) => void): void;
  drawFlat(c: HTMLCanvasElement, o: { pxPerMM: number; limitBox?: boolean; rings?: { x: number; y: number }[] }): void;
  inkSize(): { w: number; h: number };
  onChange(cb: () => void): void;
};

export type Tool = 'text' | 'logo' | 'colours' | 'layout' | 'check';
export interface UiState {
  tool: Tool; detent: 'compact' | 'expanded'; stage: '3d' | 'artwork'; kb: boolean;
  scene: EngineStatus['scene']; checking: boolean; fails: number; notes: number; canUndo: boolean; canRedo: boolean;
  compare: null | { mode: 'wipe' | 'side' | 'ghost'; split: number; ghost: number; editing: 'a' | 'b' };
}
export interface Store {
  get(): UiState;
  set(p: Partial<UiState>): void;
  subscribe(fn: (s: UiState, prev: UiState) => void): () => void;
}
// payloads: menus -> trigger element; compare -> id?; show-me -> at[]
export type Cmd = 'undo' | 'redo' | 'save' | 'save-copy' | 'rename' | 'my-designs' | 'design-menu' | 'more-menu'
  | 'get-files' | 'share' | 'about' | 'compare' | 'compare-exit' | 'keep' | 'open-check' | 'show-me';
export interface DesignTarget extends Pick<SlotApi, 'set' | 'get' | 'onReport' | 'drawFlat' | 'inkSize'> {
  assets(): Assets;
  setAssets(a: Partial<Assets>): Promise<void>;
}
export interface Ctx {
  engine: Engine; app: AppApi; store: Store;
  cmd: { on(c: Cmd, fn: (arg?: unknown) => void): void; emit(c: Cmd, arg?: unknown): void };
  slots: {
    topbar: HTMLElement; stage: HTMLElement; overlay: HTMLElement; compareStrip: HTMLElement;
    panelHeader: HTMLElement; panels: Record<Tool, HTMLElement>; aside: HTMLElement | null;
  };
  design(): DesignTarget; // A (engine + app) or B in compare; re-read on store `compare.editing` change
  setTarget(t: DesignTarget | null): void; // U14 sets B, null = back to A
}
export type { DesignState };
