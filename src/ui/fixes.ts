import { FACES } from '../engine/faces';
import type { CheckReport, DesignState, Finding, FindingCode } from '../engine/types';
import { clamp } from '../state';

/** One tap = one `design().set(patch)` (or navigation to the font row). */
export interface Fix { id: string; label: string; msg: string; patch?: Partial<DesignState>; nav?: 'font' }
export interface FixInfo { title: string; why: string; fixes: Fix[]; hint?: string }

export const ORDER: FindingCode[] = ['too-big', 'missing-glyph', 'x-height', 'thin-stroke', 'breaks', 'tiny-part', 'counter', 'merge', 'thin-joins'];
export const BOX = { w: 100, h: 60 };
const HINT_TEXT = 'Shorten the text, remove the logo, or pick a bolder font';
const HINT_LOGO = 'Simplify your logo file (thicker lines, fewer small details)';

// 1e-6 slack so 8.2 * 1.0 style float noise never bumps a value by 0.1
const up = (n: number) => Math.ceil(n * 10 - 1e-6) / 10;
const down = (n: number) => Math.floor(n * 10 + 1e-6) / 10;
const fmt = (n: number, d = 2) => String(+n.toFixed(d)); // 2 dp for measured values, trailing zeros trimmed

/** Patch limited to the keys that change after clamping to state.ts ranges; null when nothing would change. */
function clamped(state: DesignState, patch: Partial<DesignState>): Partial<DesignState> | null {
  const full = clamp({ ...state, ...patch });
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(patch) as (keyof DesignState)[]) if (full[k] !== state[k]) out[k] = full[k];
  return Object.keys(out).length ? (out as Partial<DesignState>) : null;
}

/** Fixes, title and why-line for one finding (03-ux §7.4.1). Pure: same input, same output. */
export function fixesFor(f: Finding, state: DesignState, report: Pick<CheckReport, 'inkW' | 'inkH'>): FixInfo {
  const logo = f.part === 'logo';
  const v = f.value, lim = f.limit;
  const mm = (n: number | undefined) => `${fmt(n ?? 0)} mm`;
  const face = state.fontId === 'custom' ? null : FACES[state.fontId];
  const weights = face?.weights ?? [];
  const heavier = weights.find((w) => w > state.weight);
  const lighter = [...weights].reverse().find((w) => w < state.weight);
  const key = logo ? 'logoSize' : 'capH';
  const cur = state[key];
  const bigLabel = logo ? 'Make logo bigger' : 'Make letters bigger';

  // enlarging is hidden when the linear size estimate would leave the 100 x 60 mm box
  const bigger = (label: string, target: number | null): Fix | null => {
    if (target == null || !Number.isFinite(target) || cur <= 0) return null;
    const patch = clamped(state, { [key]: up(target) });
    if (!patch) return null;
    const factor = (patch[key] as number) / cur;
    if (factor > 1 && (report.inkW * factor > BOX.w || report.inkH * factor > BOX.h)) return null;
    return { id: 'bigger', label, msg: `Made ${logo ? 'logo' : 'letters'} bigger`, patch };
  };
  const heavy = (): Fix | null => (heavier == null || logo ? null : { id: 'bolder', label: 'Make bolder', msg: 'Made letters bolder', patch: { weight: heavier } });
  const light = (): Fix | null => (lighter == null || logo ? null : { id: 'lighter', label: 'Make lighter', msg: 'Made letters lighter', patch: { weight: lighter } });
  // last resort for holes and close parts: only shown when fewer than 2 real fixes remain (e.g. Pacifico at max size)
  const font = (): Fix | null => (logo ? null : { id: 'font', label: 'Choose another font', msg: '', nav: 'font' });
  const make = (title: string, why: string, ...fx: (Fix | null)[]): FixInfo => {
    const fixes = fx.filter((x): x is Fix => !!x).slice(0, 2);
    return { title, why, fixes, hint: fixes.length ? undefined : logo ? HINT_LOGO : HINT_TEXT };
  };

  switch (f.code) {
    case 'too-big': {
      const { inkW: w, inkH: h } = report;
      const k = Math.min(BOX.w / (w || 1), BOX.h / (h || 1)) * 0.97;
      const patch = clamped(state, { capH: down(state.capH * k), ...(state.logoSize > 0 ? { logoSize: down(state.logoSize * k) } : {}) });
      return {
        title: `Bigger than the ${BOX.w} × ${BOX.h} mm front area: ${fmt(w, 1)} × ${fmt(h, 1)} mm`,
        why: 'Part of it would fall outside the area the cap can be stitched.',
        fixes: patch && k < 1 ? [{ id: 'shrink', label: 'Shrink to fit', msg: 'Shrunk to fit', patch }] : [],
        hint: 'Or shorten the text.',
      };
    }
    case 'missing-glyph': {
      const chars = [...new Set([...(f.chars ?? '')])].map((c) => `‘${c}’`).join(' ');
      return {
        title: chars ? `This font has no ${chars}` : 'This font is missing some letters',
        why: 'Those characters would be left out of the stitching.',
        fixes: [{ id: 'font', label: 'Choose another font', msg: '', nav: 'font' }],
      };
    }
    case 'x-height': {
      const need = lim ?? 4, upper = state.text.toUpperCase();
      return make(`Small letters are ${mm(v)} tall, need ${fmt(need)} mm`, 'Lower-case letters are too small to stitch cleanly.',
        v ? bigger('Make letters bigger', cur * need / v * 1.02) : null,
        upper !== state.text ? { id: 'caps', label: 'Use capitals', msg: 'Switched to capitals', patch: { text: upper } } : null);
    }
    case 'thin-stroke':
      return logo
        ? make('Lines in your logo are too thin', `Lines are ${mm(v)} wide, need ${fmt(lim ?? 0.9)} mm.`, v ? bigger(bigLabel, cur * 0.9 / v * 1.05) : null)
        : make(`Letters are too thin: ${mm(v)}, need ${fmt(lim ?? 0.9)} mm`, 'Thin strokes can disappear in the stitching.',
          heavy(), v ? bigger(bigLabel, cur * 0.9 / v * 1.05) : null);
    case 'breaks':
      return make('Thin parts will break or vanish', 'Very thin parts do not hold together when stitched.',
        heavy(), bigger(logo ? bigLabel : 'Make bigger', cur * 1.2));
    case 'tiny-part':
      return make(`Some parts are tiny: ${mm(v)}, need ${fmt(lim ?? 1.2)} mm${logo ? '' : ' (dots, full stops)'}`,
        'Tiny parts are hard to stitch and may be left out.', v ? bigger(bigLabel, cur * (lim ?? 1.2) / v * 1.05) : null);
    case 'counter': {
      const n = f.count ?? 0;
      return make(logo ? 'Small holes in your logo will fill in' : (n === 1 ? 'Hole in 1 letter will fill in' : `Holes in ${n || 'some'} letters will fill in`),
        v == null ? `Like the hole in e, a or o: they need to be at least ${fmt(lim ?? 1.2)} mm wide.` : `Like the hole in e, a or o: ${mm(v)}, need ${fmt(lim ?? 1.2)} mm.`, bigger(bigLabel, cur * 1.2), light(), font());
    }
    case 'merge': {
      const spacing = logo || face?.script ? null : clamped(state, { tracking: Math.round((state.tracking + 0.04) * 1000) / 1000 });
      return make(logo ? 'Parts of your logo are too close' : 'Letters are too close and will run together', 'They may stitch into one blob.',
        logo ? bigger(bigLabel, cur * 1.2) : spacing && { id: 'spacing', label: 'More letter spacing', msg: 'Added letter spacing', patch: spacing },
        light(), font());
    }
    case 'thin-joins':
      return { title: logo ? 'Fine details in your logo are thin' : 'Serifs and joins are thin',
        why: 'The digitizer will widen them, so the stitched result may look slightly different.', fixes: [] };
    default:
      return { title: f.msg, why: '', fixes: [] };
  }
}

export interface Card { key: string; finding: Finding; info: FixInfo }

/** One card per code + part, worst first. */
export function cardsFor(findings: Finding[], level: Finding['level'], state: DesignState, report: CheckReport): Card[] {
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const f of findings) {
    const key = `${f.code}:${f.part}`;
    if (f.level !== level || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, finding: f, info: fixesFor(f, state, report) });
  }
  return out.sort((a, b) => ORDER.indexOf(a.finding.code) - ORDER.indexOf(b.finding.code));
}
