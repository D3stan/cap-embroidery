import type { Assets, AppApi, DesignState, Engine, EngineStatus, SlotApi } from '../engine/types';

export type { Assets, EngineStatus, FontBlob, LogoBlob, SlotApi } from '../engine/types';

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
