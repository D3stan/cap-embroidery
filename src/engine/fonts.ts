import opentype from 'opentype.js';
import type { FontId } from './types';

export interface FontInfo {
  id: FontId;
  label: string;
  /** file names under public/fonts/<id>/; no `italic` means the family has none */
  files: { normal: string; italic?: string };
  license: string;
  url: string;
  /** @fontsource package version the files were copied from */
  version: string;
}

const OFL = 'SIL OFL 1.1';

export const FONTS: Record<FontId, FontInfo> = {
  charis: {
    id: 'charis', label: 'Charis SIL',
    files: { normal: 'charis-sil-latin-700-normal.woff', italic: 'charis-sil-latin-700-italic.woff' },
    license: OFL, url: 'https://software.sil.org/charis/', version: '5.3.0',
  },
  montserrat: {
    id: 'montserrat', label: 'Montserrat',
    files: { normal: 'montserrat-latin-700-normal.woff', italic: 'montserrat-latin-700-italic.woff' },
    license: OFL, url: 'https://github.com/JulietaUla/Montserrat', version: '5.3.0',
  },
  slab: {
    id: 'slab', label: 'Roboto Slab',
    files: { normal: 'roboto-slab-latin-700-normal.woff' },
    license: 'Apache-2.0', url: 'https://github.com/googlefonts/robotoslab', version: '5.3.0',
  },
  pacifico: {
    id: 'pacifico', label: 'Pacifico',
    files: { normal: 'pacifico-latin-400-normal.woff' },
    license: OFL, url: 'https://github.com/googlefonts/Pacifico', version: '5.3.0',
  },
};

export const FONT_IDS = Object.keys(FONTS) as FontId[];

export const hasItalic = (id: FontId): boolean => !!FONTS[id].files.italic;

/** Path of the font file relative to public/fonts/. Falls back to upright when italic is unsupported. */
export function fontPath(id: FontId, italic: boolean): string {
  const f = FONTS[id].files;
  return `${id}/${italic && f.italic ? f.italic : f.normal}`;
}

const cache = new Map<string, Promise<opentype.Font>>();

export function loadFont(id: FontId, italic: boolean): Promise<opentype.Font> {
  const path = fontPath(id, italic);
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
