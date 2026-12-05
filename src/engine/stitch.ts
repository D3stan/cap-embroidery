import type { CheckReport, Finding } from './types';

export const PPM = 20;
export const MIN_STROKE = 0.9, HARD_MIN = 0.6, MIN_GAP = 0.8, MIN_COUNTER = 1.0, MIN_XH = 4.0, MIN_DOT = 1.2;
export const MAX_W = 100, MAX_H = 60;

export interface MaskIn { name: string; w: number; h: number; data: Uint8Array }

const INF = 1e20;

function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s: number;
    for (;;) {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k] && k > 0) k--; else break;
    }
    if (s <= z[k]) { /* k === 0, s <= -INF cannot happen with finite f */ }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Squared distance from each pixel where (mask === fg) to the nearest pixel where it isn't; 0 elsewhere. Exact. */
export function edtSq(mask: ArrayLike<number>, w: number, h: number, fg: 0 | 1 = 1): Float64Array {
  const out = new Float64Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = (mask[i] ? 1 : 0) === fg ? INF : 0;
  const m = Math.max(w, h);
  const f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = out[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = out[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[y * w + x] = d[x];
  }
  return out;
}

const thresh = (d: Float64Array, r: number, ge: boolean) => {
  const o = new Uint8Array(d.length), r2 = r * r;
  for (let i = 0; i < d.length; i++) o[i] = (ge ? d[i] >= r2 : d[i] <= r2) ? 1 : 0;
  return o;
};

export function opening(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const core = thresh(edtSq(m, w, h, 1), r, true);
  return thresh(edtSq(core, w, h, 0), r, false);
}

export function closing(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const dil = thresh(edtSq(m, w, h, 0), r, false);
  const d = edtSq(dil, w, h, 1), r2 = r * r, o = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i++) o[i] = d[i] > r2 ? 1 : 0;
  return o;
}

export interface Labels { lab: Int32Array; n: number; size: number[]; x0: number[]; x1: number[]; y0: number[]; y1: number[] }

/** 4-connected labeling of pixels equal to `fg`; labels 1..n, bbox inclusive. */
export function label(m: ArrayLike<number>, w: number, h: number, fg: 0 | 1 = 1): Labels {
  const lab = new Int32Array(w * h), size = [0], x0 = [0], x1 = [0], y0 = [0], y1 = [0];
  const stack = new Int32Array(w * h);
  let n = 0;
  for (let s = 0; s < w * h; s++) {
    if ((m[s] ? 1 : 0) !== fg || lab[s]) continue;
    n++; size.push(0); x0.push(w); x1.push(-1); y0.push(h); y1.push(-1);
    let sp = 0; stack[sp++] = s; lab[s] = n;
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p - x) / w;
      size[n]++;
      if (x < x0[n]) x0[n] = x; if (x > x1[n]) x1[n] = x;
      if (y < y0[n]) y0[n] = y; if (y > y1[n]) y1[n] = y;
      if (x > 0 && !lab[p - 1] && (m[p - 1] ? 1 : 0) === fg) { lab[p - 1] = n; stack[sp++] = p - 1; }
      if (x < w - 1 && !lab[p + 1] && (m[p + 1] ? 1 : 0) === fg) { lab[p + 1] = n; stack[sp++] = p + 1; }
      if (y > 0 && !lab[p - w] && (m[p - w] ? 1 : 0) === fg) { lab[p - w] = n; stack[sp++] = p - w; }
      if (y < h - 1 && !lab[p + w] && (m[p + w] ? 1 : 0) === fg) { lab[p + w] = n; stack[sp++] = p + w; }
    }
  }
  return { lab, n, size, x0, x1, y0, y1 };
}

export function ncomp(m: Uint8Array, w: number, h: number, minPx = 0): number {
  const L = label(m, w, h);
  if (!minPx) return L.n;
  let c = 0;
  for (let i = 1; i <= L.n; i++) if (L.size[i] >= minPx) c++;
  return c;
}

function maxFilter5(a: Float64Array, w: number, h: number): Float64Array {
  const t = new Float64Array(a.length), o = new Float64Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let b = -1;
    for (let k = Math.max(0, x - 2); k <= Math.min(w - 1, x + 2); k++) b = Math.max(b, a[y * w + k]);
    t[y * w + x] = b;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let b = -1;
    for (let k = Math.max(0, y - 2); k <= Math.min(h - 1, y + 2); k++) b = Math.max(b, t[k * w + x]);
    o[y * w + x] = b;
  }
  return o;
}

function median(v: number[]): number {
  v.sort((p, q) => p - q);
  const n = v.length;
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

/**
 * Port of build_logo.check_mask. `m`: 1 = thread, already padded by 2 mm. `at` points are in mask mm
 * (pixel / PPM, padding included); the controller maps them to artwork coordinates.
 */
export function checkMask(m: Uint8Array, w: number, h: number, name: string): Finding[] {
  const out: Finding[] = [], a = PPM * PPM, N = w * h;
  const part: Finding['part'] = name === 'logo' ? 'logo' : 'text';
  // 1a. median stroke width along the ridge of the distance transform
  const dt = edtSq(m, w, h, 1);
  for (let i = 0; i < N; i++) dt[i] = Math.sqrt(dt[i]);
  const mx = maxFilter5(dt, w, h), ridge: number[] = [];
  for (let i = 0; i < N; i++) if (m[i] && mx[i] === dt[i] && dt[i] > 1) ridge.push(dt[i]);
  if (ridge.length) {
    const med = (2 * median(ridge)) / PPM;
    if (med < MIN_STROKE)
      out.push({ level: 'FAIL', code: 'thin-stroke', part, value: med, limit: MIN_STROKE, msg: `${name}: main strokes are ${med.toFixed(2)} mm wide (min ${MIN_STROKE})` });
  }
  // 1b. nothing thinner than HARD_MIN: opening must not break or delete a part
  const n0 = ncomp(m, w, h);
  const n1 = ncomp(opening(m, w, h, (HARD_MIN / 2) * PPM), w, h, Math.trunc(0.05 * a));
  if (n1 !== n0)
    out.push({ level: 'FAIL', code: 'breaks', part, limit: HARD_MIN, count: Math.abs(n1 - n0), msg: `${name}: strokes under ${HARD_MIN} mm break or vanish (${n0} parts -> ${n1})` });
  // 1c. hairlines between HARD_MIN and MIN_STROKE
  const op = opening(m, w, h, (MIN_STROKE / 2) * PPM);
  let lost = 0;
  for (let i = 0; i < N; i++) if (m[i] && !op[i]) lost++;
  // thin-joins: value is an area in mm², limit a width in mm
  if (lost)
    out.push({ level: 'WARN', code: 'thin-joins', part, value: lost / a, limit: MIN_STROKE, msg: `${name}: ${(lost / a).toFixed(2)} mm² of serifs/crossbars/joins are ${HARD_MIN}-${MIN_STROKE} mm, digitizer will widen` });
  // 2. gaps between separate parts
  if (ncomp(closing(m, w, h, (MIN_GAP / 2) * PPM), w, h) < n0)
    out.push({ level: 'FAIL', code: 'merge', part, limit: MIN_GAP, msg: `${name}: some parts are closer than ${MIN_GAP} mm and will merge` });
  // 3. counters, grouped into one finding
  const cl = closing(m, w, h, (MIN_COUNTER / 2) * PPM);
  const bg = label(m, w, h, 0), border = new Set<number>();
  for (let x = 0; x < w; x++) { border.add(bg.lab[x]); border.add(bg.lab[(h - 1) * w + x]); }
  for (let y = 0; y < h; y++) { border.add(bg.lab[y * w]); border.add(bg.lab[y * w + w - 1]); }
  const sumX = new Float64Array(bg.n + 1), sumY = new Float64Array(bg.n + 1), unfilled = new Uint8Array(bg.n + 1);
  for (let i = 0; i < N; i++) {
    const l = bg.lab[i];
    if (!l) continue;
    sumX[l] += i % w;
    sumY[l] += Math.floor(i / w);
    if (!cl[i]) unfilled[l] = 1;
  }
  const at: { x: number; y: number }[] = [];
  for (let i = 1; i <= bg.n; i++) {
    if (border.has(i) || bg.size[i] < 0.05 * a || unfilled[i]) continue;
    at.push({ x: (sumX[i] / bg.size[i] + 0.5) / PPM, y: (sumY[i] / bg.size[i] + 0.5) / PPM });
  }
  if (at.length)
    out.push({ level: 'FAIL', code: 'counter', part, limit: MIN_COUNTER, count: at.length, at,
      msg: `${name}: ${at.length} counter${at.length > 1 ? 's' : ''} narrower than ${MIN_COUNTER.toFixed(1)} mm will fill in (first at x=${(at[0]!.x - 2).toFixed(1)} mm)` });
  // 4. smallest part (dots)
  const fgL = label(m, w, h);
  let tiny = 0, small = Infinity, best = 0;
  for (let i = 1; i <= fgL.n; i++) {
    const m2 = Math.min(fgL.y1[i] - fgL.y0[i] + 1, fgL.x1[i] - fgL.x0[i] + 1) / PPM;
    if (m2 < MIN_DOT) { tiny++; if (m2 < small) { small = m2; best = i; } }
  }
  if (tiny)
    out.push({ level: 'FAIL', code: 'tiny-part', part, value: small, limit: MIN_DOT, count: tiny,
      at: [{ x: (fgL.x0[best]! + fgL.x1[best]! + 1) / 2 / PPM, y: (fgL.y0[best]! + fgL.y1[best]! + 1) / 2 / PPM }],
      msg: `${name}: a part is only ${small.toFixed(2)} mm across (min ${MIN_DOT})` });
  return out;
}

export function checkDesign(i: { masks: MaskIn[]; xh: number; inkW: number; inkH: number }): CheckReport {
  const findings: Finding[] = [];
  for (const k of i.masks) findings.push(...checkMask(k.data, k.w, k.h, k.name));
  if (i.xh < MIN_XH)
    findings.push({ level: 'FAIL', code: 'x-height', part: 'design', value: i.xh, limit: MIN_XH, msg: `x-height ${i.xh.toFixed(2)} mm < ${MIN_XH}` });
  if (i.inkW > MAX_W || i.inkH > MAX_H)
    findings.push({ level: 'FAIL', code: 'too-big', part: 'design', value: Math.max(i.inkW / MAX_W, i.inkH / MAX_H), limit: 1,
      msg: "larger than the seller's 100 x 60 mm front area" });
  return { findings, inkW: i.inkW, inkH: i.inkH, pass: !findings.some((f) => f.level === 'FAIL') };
}
