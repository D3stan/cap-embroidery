export type FontId = 'charis' | 'montserrat' | 'slab' | 'pacifico';
/** built-in font or the user's uploaded one */
export type FontChoice = FontId | 'custom';
export type ViewName = 'front' | 'left' | 'right' | 'close';

export interface DesignState {
  text: string;
  fontId: FontChoice;
  /** 100..900 step 100; snapped to the faces that exist (see faces.ts); ignored for 'custom' */
  weight: number;
  italic: boolean;
  capH: number;
  tracking: number;
  logoSize: number;
  curve: number;
  yoff: number;
  logoOriginal: boolean;
  logoColor: string;
  textColor: string;
  capColor: string;
}

export type PathCmd = {
  type: 'M' | 'L' | 'Q' | 'C' | 'Z';
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
};

export interface LogoAsset {
  kind: 'star' | 'svg' | 'png';
  aspect: number;
  image?: CanvasImageSource;
  /** unit box, y down; star only */
  path?: PathCmd[];
  /** sanitized markup */
  svg?: string;
  png?: Blob;
  warnings: string[];
}

export interface Layout {
  text: PathCmd[];
  logo: { cx: number; cy: number; angle: number; size: number; path?: PathCmd[] } | null;
  W: number;
  H: number;
  ox: number;
  oy: number;
  fontMM: number;
  xh: number;
  capH: number;
  R: number;
  missing: string[];
}

export interface CustomFont {
  name: string;
  bytes: ArrayBuffer;
  /** e.g. the variable-font note */
  notes: string[];
}

export type FindingCode =
  | 'thin-stroke' | 'breaks' | 'thin-joins' | 'merge' | 'counter' | 'tiny-part' | 'x-height' | 'too-big' | 'missing-glyph';
export interface Finding {
  level: 'FAIL' | 'WARN';
  code: FindingCode;
  part: 'text' | 'logo' | 'design';
  value?: number;
  limit?: number;
  count?: number;
  chars?: string;
  /** mm from the 100×60 box centre, y down */
  at?: { x: number; y: number }[];
  msg: string;
}

export interface EngineStatus { scene: 'loading' | 'ready' | 'failed' | 'lost'; checking: boolean }
export interface FlatOpts {
  pxPerMM: number;
  limitBox?: boolean;
  /** false: leave the cap colour out (transparent canvas), for ghost overlays */
  bg?: boolean;
  /** mm from the 100×60 box centre, y down (same as `Finding.at`) */
  rings?: { x: number; y: number }[];
}
export interface BundleFile { name: string; blob: Blob; main?: boolean }
export interface LogoBlob { bytes: ArrayBuffer; type: string; name: string }
export interface FontBlob { bytes: ArrayBuffer; name: string }
export interface Assets {
  logo: { asset: LogoAsset; blob: LogoBlob } | null;
  font: { font: CustomFont; blob: FontBlob } | null;
}

export interface CheckReport {
  findings: Finding[];
  inkW: number;
  inkH: number;
  pass: boolean;
}

export interface ExportsApi {
  svg(): Blob;
  png(): Promise<Blob>;
  pngOnBlack(): Promise<Blob>;
  specMd(): string;
  mockup(): Promise<Blob>;
  thumbnail(px?: number): Promise<Blob>;
  bundle(name: string): Promise<BundleFile[]>;
  specText(): string;
}

export interface Engine {
  set(patch: Partial<DesignState>): void;
  get(): DesignState;
  setLogo(a: LogoAsset | null): void;
  setCustomFont(f: CustomFont | null): Promise<void>;
  setView(v: ViewName): void;
  onReport(cb: (r: CheckReport) => void): void;
  onError(cb: (msg: string) => void): void;
  /** called at once with the current status */
  onStatus(cb: (s: EngineStatus) => void): void;
  getView(): ViewName;
  /** sizes `c` itself: 100 x 60 mm box x pxPerMM, cap colour background */
  drawFlat(c: HTMLCanvasElement, o: FlatOpts): void;
  /** mm; 0 x 0 when empty */
  inkSize(): { w: number; h: number };
  compare: CompareApi;
  exports: ExportsApi;
}

export type SlotApi = Pick<Engine, 'set' | 'get' | 'setLogo' | 'setCustomFont' | 'onReport' | 'onStatus' | 'drawFlat' | 'inkSize'> & {
  /** fires after the design is laid out and painted; redraw the artwork here */
  onChange(cb: () => void): () => void;
};

export interface CompareApi {
  start(b: { state: DesignState; logo: LogoAsset | null; font: CustomFont | null }): Promise<SlotApi>;
  /** drops B's callbacks, worker, textures */
  stop(): void;
  readonly b: SlotApi | null;
  setMode(m: 'wipe' | 'side' | 'ghost'): void;
  /** clamped 0..1 */
  setSplit(x: number): void;
  /** 0..1 */
  setGhost(o: number): void;
}

export interface DesignSummary {
  id: string;
  name: string;
  savedAt: number;
  thumb?: Blob;
  pass?: boolean;
}

/** App-level actions main.ts implements for the UI (uploads, saved designs, sharing). All reject with readable messages. */
export interface AppApi {
  uploadLogo(file: File): Promise<string[]>; // resolves with warnings
  removeLogo(): void;
  uploadFont(file: File): Promise<string[]>; // resolves with notes (e.g. variable font)
  removeFont(): void;
  hasLogo(): boolean;
  customFontName(): string | null;
  listDesigns(): Promise<DesignSummary[]>;
  /** stores thumb + pass from the current report; `opts.id` overwrites */
  saveDesign(name: string, opts?: { id?: string }): Promise<string>;
  renameDesign(id: string, name: string): Promise<void>;
  duplicateDesign(id: string): Promise<string>;
  /** does not apply */
  readDesign(id: string): Promise<{ state: DesignState; assets: Assets; warnings: string[] }>;
  storageStatus(): 'ok' | 'blocked' | 'quota';
  /** validate only, no apply */
  parseLogo(file: File): Promise<NonNullable<Assets['logo']>>;
  parseFont(file: File): Promise<NonNullable<Assets['font']>>;
  currentAssets(): Assets;
  /** engine + autosave, no re-parse */
  restoreAssets(a: Assets): Promise<void>;
  /** `<name>.cap.json`, for Web Share files */
  exportDesignFile(): Promise<File>;
  loadDesign(id: string): Promise<string[]>; // resolves with restore warnings
  deleteDesign(id: string): Promise<void>;
  exportDesign(): Promise<void>; // downloads the current design as <name>.cap.json
  exportAllDesigns(): Promise<void>; // downloads a backup
  importDesigns(file: File): Promise<DesignSummary[]>; // a single design is also opened
  shareLink(): string; // current URL with hash (no uploads)
  onDesignsChanged(cb: () => void): void;
}
