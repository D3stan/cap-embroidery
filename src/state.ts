import type { DesignState, FontId } from './engine/types';

// Duplicated from fonts.ts (parallel task) to keep state.ts dependency-free.
export const FONT_IDS: readonly FontId[] = ['charis', 'montserrat', 'slab', 'pacifico'];
export const ITALIC_FONTS: readonly FontId[] = ['charis', 'montserrat'];

export const DEFAULTS: DesignState = {
  text: 'Weekend Club',
  fontId: 'charis',
  italic: true,
  capH: 5.9,
  tracking: 0.08,
  logoSize: 8,
  curve: 3.3,
  yoff: 0,
  logoOriginal: false,
  logoColor: '#d4a73a',
  textColor: '#f4f2ec',
  capColor: '#1f2a44',
};

export const PRESETS: readonly string[] = ['Weekend Club', 'Est. 2026', 'Good Vibes', 'Home Team'];

const RANGES = {
  capH: [3, 12],
  tracking: [0, 0.3],
  logoSize: [0, 30],
  curve: [-8, 12],
  yoff: [-15, 20],
} as const;
type NumKey = keyof typeof RANGES;
const NUM_KEYS = Object.keys(RANGES) as NumKey[];
const HEX = /^#[0-9a-f]{6}$/i;
const MAX_TEXT = 40;

const inRange = (k: NumKey, v: number) => Number.isFinite(v) && v >= RANGES[k][0] && v <= RANGES[k][1];

/** Full valid state from a partial one: bad values fall back to defaults, numbers are clamped to range. */
export function clamp(s: Partial<DesignState>): DesignState {
  const out: DesignState = { ...DEFAULTS };
  if (typeof s.text === 'string') out.text = s.text.slice(0, MAX_TEXT);
  if (s.fontId && FONT_IDS.includes(s.fontId)) out.fontId = s.fontId;
  for (const k of NUM_KEYS) {
    const v = s[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], v));
  }
  for (const k of ['logoColor', 'textColor', 'capColor'] as const) {
    const v = s[k];
    if (typeof v === 'string' && HEX.test(v)) out[k] = v.toLowerCase();
  }
  if (typeof s.logoOriginal === 'boolean') out.logoOriginal = s.logoOriginal;
  const wantItalic = typeof s.italic === 'boolean' ? s.italic : DEFAULTS.italic;
  out.italic = wantItalic && ITALIC_FONTS.includes(out.fontId);
  return out;
}

const NUM_HASH: Record<NumKey, string> = { capH: 'h', tracking: 'k', logoSize: 's', curve: 'v', yoff: 'y' };
const COLOR_HASH = { logoColor: 'lc', textColor: 'tc', capColor: 'cc' } as const;

/** Only non-default fields; colours without '#'. Empty string for the default design. */
export function toHash(state: DesignState): string {
  const s = clamp(state);
  const p: string[] = [];
  const add = (k: string, v: string) => p.push(`${k}=${encodeURIComponent(v)}`);
  if (s.text !== DEFAULTS.text) add('t', s.text);
  if (s.fontId !== DEFAULTS.fontId) add('f', s.fontId);
  // italic is only written when it differs from what clamp() would pick for this font.
  if (s.italic !== clamp({ fontId: s.fontId }).italic) add('i', s.italic ? '1' : '0');
  for (const k of NUM_KEYS) if (s[k] !== DEFAULTS[k]) add(NUM_HASH[k], String(+s[k].toFixed(3)));
  if (s.logoOriginal) add('o', '1');
  for (const k of Object.keys(COLOR_HASH) as (keyof typeof COLOR_HASH)[])
    if (s[k] !== DEFAULTS[k]) add(COLOR_HASH[k], s[k].slice(1));
  return p.join('&');
}

/** Parses untrusted input; invalid or out-of-range entries are dropped, never clamped. */
export function fromHash(h: string): Partial<DesignState> {
  const out: Partial<DesignState> = {};
  for (const part of h.replace(/^#/, '').split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    let key: string, val: string;
    try {
      key = decodeURIComponent(part.slice(0, eq));
      val = decodeURIComponent(part.slice(eq + 1));
    } catch {
      continue;
    }
    if (key === 't') {
      if (val.length <= MAX_TEXT) out.text = val;
    } else if (key === 'f') {
      if (FONT_IDS.includes(val as FontId)) out.fontId = val as FontId;
    } else if (key === 'i' || key === 'o') {
      if (val === '0' || val === '1') out[key === 'i' ? 'italic' : 'logoOriginal'] = val === '1';
    } else if (key === 'lc' || key === 'tc' || key === 'cc') {
      const c = '#' + val;
      if (HEX.test(c)) out[({ lc: 'logoColor', tc: 'textColor', cc: 'capColor' } as const)[key]] = c.toLowerCase();
    } else {
      const nk = NUM_KEYS.find((k) => NUM_HASH[k] === key);
      const n = val.trim() === '' ? NaN : Number(val);
      if (nk && inRange(nk, n)) out[nk] = n;
    }
  }
  return out;
}
