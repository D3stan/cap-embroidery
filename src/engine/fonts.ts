import opentype from 'opentype.js';
import { FACES } from './faces';
import type { FontId } from './types';

export interface FontInfo {
  id: FontId;
  label: string;
  /** file name prefix: public/fonts/<id>/<file>-latin-<weight>-<normal|italic>.woff */
  file: string;
  license: string;
  url: string;
  /** @fontsource package version the files were copied from */
  version: string;
}

const OFL = 'SIL OFL 1.1';

export const FONTS: Record<FontId, FontInfo> = {
  charis: { id: 'charis', label: 'Charis SIL', file: 'charis-sil', license: OFL, url: 'https://software.sil.org/charis/', version: '5.3.0' },
  montserrat: { id: 'montserrat', label: 'Montserrat', file: 'montserrat', license: OFL, url: 'https://github.com/JulietaUla/Montserrat', version: '5.3.0' },
  slab: { id: 'slab', label: 'Bitter', file: 'bitter', license: OFL, url: 'https://github.com/solmatas/BitterPro', version: '5.3.0' },
  pacifico: { id: 'pacifico', label: 'Pacifico', file: 'pacifico', license: OFL, url: 'https://github.com/googlefonts/Pacifico', version: '5.3.0' },
};

export const FONT_IDS = Object.keys(FONTS) as FontId[];

export const hasItalic = (id: FontId): boolean => FACES[id].italic;

export const weights = (id: FontId): number[] => FACES[id].weights;

/** Path relative to public/fonts/. Weight snaps to the nearest shipped one (ties go up); italic falls back to upright. */
export function fontPath(id: FontId, weight: number, italic: boolean): string {
  const w = weights(id).reduce((best, c) => {
    const d = Math.abs(c - weight), bd = Math.abs(best - weight);
    return d < bd || (d === bd && c > best) ? c : best;
  });
  return `${id}/${FONTS[id].file}-latin-${w}-${italic && hasItalic(id) ? 'italic' : 'normal'}.woff`;
}

const custom = new Map<object, opentype.Font>();
const MAIN = {};
/** The user-supplied font (T13), used when fontId is 'custom'. Keyed by slot so design B never sees A's font. */
export const registerCustomFont = (font: opentype.Font | null, slot: object = MAIN): void => {
  if (font) custom.set(slot, font); else custom.delete(slot);
};
export const getCustomFont = (slot: object = MAIN): opentype.Font | null => custom.get(slot) ?? null;

const cache = new Map<string, Promise<opentype.Font>>();

export function loadFont(id: FontId, weight: number, italic: boolean): Promise<opentype.Font> {
  const path = fontPath(id, weight, italic);
  let p = cache.get(path);
  if (!p) {
    p = (async () => {
      const url = `${import.meta.env.BASE_URL}fonts/${path}`;
      const res = await fetch(url).catch((e: unknown) => {
        throw new Error(`Could not load font ${FONTS[id].label}: ${e}`);
      });
      if (!res.ok) throw new Error(`Could not load font ${FONTS[id].label} (HTTP ${res.status})`);
      return opentype.parse(await res.arrayBuffer());
    })();
    cache.set(path, p);
    p.catch(() => cache.delete(path)); // allow retry after a failure
  }
  return p;
}
