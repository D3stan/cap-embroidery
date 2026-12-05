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

export type Finding = { level: 'FAIL' | 'WARN'; msg: string };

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
}

export interface Engine {
  set(patch: Partial<DesignState>): void;
  get(): DesignState;
  setLogo(a: LogoAsset | null): void;
  setCustomFont(f: CustomFont | null): Promise<void>;
  setView(v: ViewName): void;
  onReport(cb: (r: CheckReport) => void): void;
  onError(cb: (msg: string) => void): void;
  exports: ExportsApi;
}

export interface DesignSummary {
  id: string;
  name: string;
  savedAt: number;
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
  saveDesign(name: string): Promise<void>; // same name overwrites; UI confirms first
  loadDesign(id: string): Promise<string[]>; // resolves with restore warnings
  deleteDesign(id: string): Promise<void>;
  exportDesign(): Promise<void>; // downloads the current design as <name>.cap.json
  exportAllDesigns(): Promise<void>; // downloads a backup
  importDesigns(file: File): Promise<DesignSummary[]>; // a single design is also opened
  shareLink(): string; // current URL with hash (no uploads)
  onDesignsChanged(cb: () => void): void;
}
