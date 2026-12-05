import { describe, expect, it } from 'vitest';
import opentype from 'opentype.js';
import { loadCustomFontFile } from '../src/engine/customFont';

const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function glyphs(chars: string) {
  const out = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 600, path: new opentype.Path() })];
  for (const c of chars) {
    const p = new opentype.Path();
    p.moveTo(100, 0); p.lineTo(100, 700); p.lineTo(500, 700); p.lineTo(500, 0); p.close();
    out.push(new opentype.Glyph({ name: c, unicode: c.charCodeAt(0), advanceWidth: 600, path: p }));
  }
  return out;
}

function makeFont(chars = LET, cff = false, family = 'Test Sans'): opentype.Font {
  const f = new opentype.Font({
    familyName: family, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: glyphs(chars),
  });
  if (cff) (f as unknown as { outlinesFormat: string }).outlinesFormat = 'cff';
  return f;
}

// Wraps sfnt tables uncompressed (compLength === origLength means stored in WOFF)
function toWoff(sfnt: ArrayBuffer, fakeOrigLength?: number): ArrayBuffer {
  const s = new DataView(sfnt);
  const n = s.getUint16(4);
  const recs = Array.from({ length: n }, (_, i) => {
    const o = 12 + i * 16;
    return { rec: o, off: s.getUint32(o + 8), len: s.getUint32(o + 12), sum: s.getUint32(o + 4) };
  });
  let pos = 44 + n * 20;
  const offs = recs.map((r) => { const p = pos; pos += (r.len + 3) & ~3; return p; });
  const out = new Uint8Array(pos);
  const d = new DataView(out.buffer);
  out.set([0x77, 0x4f, 0x46, 0x46], 0);
  out.set(new Uint8Array(sfnt, 0, 4), 4);
  d.setUint32(8, pos); d.setUint16(12, n); d.setUint32(16, sfnt.byteLength);
  recs.forEach((r, i) => {
    const e = 44 + i * 20;
    out.set(new Uint8Array(sfnt, r.rec, 4), e);
    d.setUint32(e + 4, offs[i]); d.setUint32(e + 8, r.len);
    d.setUint32(e + 12, fakeOrigLength ?? r.len); d.setUint32(e + 16, r.sum);
    out.set(new Uint8Array(sfnt, r.off, r.len), offs[i]);
  });
  return out.buffer;
}

const bytesOf = (...b: number[]) => { const u = new Uint8Array(64); u.set(b); return u.buffer; };

describe('loadCustomFontFile', () => {
  it('accepts TTF', async () => {
    const r = await loadCustomFontFile(makeFont().toArrayBuffer());
    expect(r.font.name).toContain('Test Sans');
    expect(r.font.notes).toEqual([]);
    expect(r.parsed.charToGlyphIndex('A')).toBeGreaterThan(0);
  });
  it('accepts OTF (CFF) from a File', async () => {
    const r = await loadCustomFontFile(new File([makeFont(LET, true).toArrayBuffer()], 'x.otf'));
    expect(r.parsed.outlinesFormat).toBe('cff');
  });
  it('accepts WOFF from a Blob', async () => {
    const r = await loadCustomFontFile(new Blob([toWoff(makeFont().toArrayBuffer())]));
    expect(r.parsed.charToGlyphIndex('z')).toBeGreaterThan(0);
  });
  it('rejects WOFF2, ttcf, random bytes', async () => {
    await expect(loadCustomFontFile(bytesOf(0x77, 0x4f, 0x46, 0x32))).rejects.toThrow(/WOFF2 isn't supported/);
    await expect(loadCustomFontFile(bytesOf(0x74, 0x74, 0x63, 0x66))).rejects.toThrow(/collections/);
    await expect(loadCustomFontFile(bytesOf(1, 2, 3, 4))).rejects.toThrow(/Not a font file/);
  });
  it('rejects 11 MB', async () => {
    await expect(loadCustomFontFile(new ArrayBuffer(11 * 1024 * 1024))).rejects.toThrow(/too large/);
  });
  it('rejects a WOFF claiming 1 GB origLength before parsing', async () => {
    await expect(loadCustomFontFile(toWoff(makeFont().toArrayBuffer(), 1 << 30))).rejects.toThrow(
      /too large when decompressed/,
    );
  });
  it('rejects a font missing "a"', async () => {
    await expect(loadCustomFontFile(makeFont(LET.replace('a', '')).toArrayBuffer())).rejects.toThrow(/glyph for "a"/);
  });
  it('rejects truncated data readably', async () => {
    await expect(loadCustomFontFile(makeFont().toArrayBuffer().slice(0, 200))).rejects.toThrow(/Couldn't read/);
  });
  it('adds the variable-font note when fvar is present', async () => {
    // append a minimal fvar table (header only, 0 axes) to a generated TTF
    const src = makeFont().toArrayBuffer();
    const sv = new DataView(src);
    const n = sv.getUint16(4);
    const body = new Uint8Array(src, 12 + n * 16);
    const fvar = new Uint8Array([0, 1, 0, 0, 0, 16, 0, 2, 0, 0, 0, 20, 0, 0, 0, 4]);
    const out = new Uint8Array(12 + (n + 1) * 16 + body.length + fvar.length);
    const d = new DataView(out.buffer);
    out.set(new Uint8Array(src, 0, 12));
    d.setUint16(4, n + 1);
    for (let i = 0; i < n; i++) {
      out.set(new Uint8Array(src, 12 + i * 16, 16), 12 + i * 16);
      d.setUint32(12 + i * 16 + 8, sv.getUint32(12 + i * 16 + 8) + 16);
    }
    const e = 12 + n * 16; // tag 'fvar' sorts after... order is not enforced by the parser
    out.set([0x66, 0x76, 0x61, 0x72], e);
    d.setUint32(e + 8, 12 + (n + 1) * 16 + body.length);
    d.setUint32(e + 12, fvar.length);
    out.set(body, 12 + (n + 1) * 16);
    out.set(fvar, 12 + (n + 1) * 16 + body.length);
    const r = await loadCustomFontFile(out.buffer);
    expect(r.font.notes[0]).toMatch(/Variable font/);
  });
});
