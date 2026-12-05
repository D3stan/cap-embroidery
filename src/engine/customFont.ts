import opentype from 'opentype.js';
import type { CustomFont } from './types';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_WOFF_INFLATED = 32 * 1024 * 1024;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const tag = (u: Uint8Array, o = 0) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);

/** Validates untrusted font bytes (upload, restore from storage, import) and parses them. Throws Error with a user-readable message. */
export async function loadCustomFontFile(
  file: File | Blob | ArrayBuffer,
): Promise<{ font: CustomFont; parsed: opentype.Font }> {
  const size = file instanceof ArrayBuffer ? file.byteLength : file.size;
  if (size > MAX_BYTES) throw new Error('Font file is too large (max 10 MB).');
  const bytes = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('Font file is too large (max 10 MB).');
  const u = new Uint8Array(bytes);

  const magic = tag(u);
  const isTtf = (u[0] === 0 && u[1] === 1 && u[2] === 0 && u[3] === 0) || magic === 'true';
  if (magic === 'wOF2') throw new Error("WOFF2 isn't supported yet; convert to TTF or OTF.");
  if (magic === 'ttcf') throw new Error("Font collections (.ttc) aren't supported; extract one font.");
  if (magic === 'wOFF') {
    if (u.length < 44) throw new Error('Not a font file.');
    const flavor = tag(u, 4);
    if (!(flavor === 'OTTO' || flavor === 'true' || flavor === '\0\x01\0\0')) throw new Error('Not a font file.');
    const dv = new DataView(bytes);
    const n = dv.getUint16(12);
    if (44 + n * 20 > u.length) throw new Error('Font file is corrupt.');
    let total = 0;
    for (let i = 0; i < n; i++) total += dv.getUint32(44 + i * 20 + 12);
    // opentype.parse allocates origLength per table unchecked, so refuse before parsing
    if (total > MAX_WOFF_INFLATED) throw new Error('Font file is corrupt or too large when decompressed.');
  } else if (!isTtf && magic !== 'OTTO') {
    throw new Error('Not a font file.');
  }

  let parsed: opentype.Font;
  try {
    parsed = opentype.parse(bytes);
    // glyphs parse lazily: force them now so a malformed glyph fails here, not mid-layout
    parsed.getPath(LETTERS + '0', 0, 0, 72);
    for (const c of LETTERS) {
      if (parsed.charToGlyphIndex(c) <= 0) throw new Error(`Font has no glyph for "${c}"; it needs A-Z and a-z.`);
    }
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    if (/needs A-Z/.test(m)) throw e;
    if (/TrueType or CFF outlines/.test(m))
      throw new Error("Variable OTF (CFF2) fonts aren't supported; use a static TTF/OTF.");
    throw new Error("Couldn't read this font file; it may be damaged.");
  }

  const names = parsed.names as unknown as Record<string, Record<string, string> | undefined>;
  const fileName = file instanceof ArrayBuffer || !('name' in file) ? '' : String(file.name);
  const name =
    (names.fullName?.en || names.fontFamily?.en || fileName.replace(/\.[^.]*$/, '') || '').trim().slice(0, 60) ||
    'Custom font';

  const notes: string[] = [];
  if ((parsed.tables as Record<string, unknown>).fvar)
    notes.push('Variable font: showing its default style only. For bold, upload the static Bold file.');

  return { font: { name, bytes, notes }, parsed };
}
