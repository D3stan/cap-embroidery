import type { FontId } from './types';

/** Which static faces ship in public/fonts (single source for state.ts and fonts.ts). Weights < 400 are too thin to stitch. */
/** `script`: connected letters, so tracking pulls the joins apart instead of opening gaps. */
export const FACES: Record<FontId, { weights: number[]; italic: boolean; script?: boolean }> = {
  charis: { weights: [400, 700], italic: true },
  montserrat: { weights: [400, 500, 600, 700, 800, 900], italic: true },
  slab: { weights: [400, 500, 600, 700, 800, 900], italic: true }, // Bitter
  pacifico: { weights: [400], italic: false, script: true },
};
