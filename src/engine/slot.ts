/** Pure helpers for the compare renderer (rects are CSS px, y up from the bottom edge, like three's viewport). */
export type CompareMode = 'wipe' | 'side' | 'ghost';
export interface Rect { x: number; y: number; w: number; h: number }

export const SIDE_FIT = 1.4;
export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** three folds opacity into the alpha test, so a fixed 0.35 would hide B below 35 %. */
export const ghostMat = (o: number): { opacity: number; alphaTest: number } => {
  const opacity = clamp01(o);
  return { opacity, alphaTest: Math.max(0.01, 0.35 * opacity) };
};

/** The divider is snapped to a device pixel so the two scissors never leave a seam or overlap. */
export const wipeRects = (w: number, h: number, split: number, dpr = 1): [Rect, Rect] => {
  const x = Math.round(clamp01(split) * w * dpr) / dpr;
  return [{ x: 0, y: 0, w: x, h }, { x, y: 0, w: w - x, h }];
};

/** A left of B on wide stages, A above B on portrait ones. */
export const sideRects = (w: number, h: number): [Rect, Rect] =>
  w >= h
    ? [{ x: 0, y: 0, w: w / 2, h }, { x: w / 2, y: 0, w: w / 2, h }]
    : [{ x: 0, y: h / 2, w, h: h / 2 }, { x: 0, y: 0, w, h: h / 2 }];

/** Zoom out so the cap fits a half; never zoom in. */
export const sideZoom = (r: Rect, w: number, h: number): number =>
  Math.min(1, (SIDE_FIT * (r.w / r.h)) / (w / h));
