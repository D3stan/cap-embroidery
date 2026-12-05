export type FontId = 'charis' | 'montserrat' | 'slab' | 'pacifico';
export type ViewName = 'front' | 'left' | 'right' | 'close';

export interface DesignState {
  text: string;
  fontId: FontId;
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
  setView(v: ViewName): void;
  onReport(cb: (r: CheckReport) => void): void;
  onError(cb: (msg: string) => void): void;
  exports: ExportsApi;
}
