// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { loadLogoFile, pngSize, sanitizeSvg } from '../src/engine/logo';

const wrap = (inner: string, attrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 20" ${attrs}>${inner}</svg>`;
const bad = [/script/i, /onload|onclick|onerror/i, /foreignobject/i, /javascript/i, /http:\/\/(?!www\.w3\.org)/i, /@import/i, /<style/i, /<set/i, /<image/i, /<a[ >]/i, /<animate/i, /entity/i];

describe('sanitizeSvg', () => {
  test('keeps clean paths and sets size', () => {
    const out = sanitizeSvg(wrap('<path d="M0 0L10 20" fill="#f00"/>'));
    expect(out).toContain('d="M0 0L10 20"');
    expect(out).toContain('fill="#f00"');
    expect(out).toContain('width="10"');
    expect(out).toContain('height="20"');
  });
  const attacks: Record<string, string> = {
    script: wrap('<script>alert(1)</script><path d="M0 0"/>'),
    upperScript: wrap('<SCRIPT>alert(1)</SCRIPT><path d="M0 0"/>'),
    onload: wrap('<path d="M0 0" onclick="x()"/>', 'onload="alert(1)"'),
    foreignObject: wrap('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'),
    image: wrap('<image href="http://evil/x.png"/>'),
    useHttp: wrap('<use href="http://evil/x.svg#a"/>'),
    useXlink: wrap('<use xlink:href="http://evil/x.svg#a"/>'),
    useJs: wrap('<use href="javascript:alert(1)"/>'),
    useEntityJs: wrap('<use href="&#106;avascript:alert(1)"/>'),
    useEntityJsXlink: wrap('<use xlink:href="&#x6A;avascript:alert(1)"/>'),
    styleAttr: wrap('<path d="M0 0" style="fill:url(http://evil/x)"/>'),
    fillUrl: wrap('<path d="M0 0" fill="url(http://evil/x)"/>'),
    fillUrlJs: wrap('<path d="M0 0" fill="url(&#106;avascript:1)"/>'),
    styleBlock: wrap('<style>@import url(http://evil/x.css);</style><path d="M0 0"/>'),
    setHref: wrap('<path d="M0 0"><set attributeName="href" to="javascript:alert(1)"/></path>'),
    animate: wrap('<path d="M0 0"><animate attributeName="href" values="javascript:alert(1)"/></path>'),
  };
  for (const [name, svg] of Object.entries(attacks)) {
    test(`strips ${name}`, () => {
      let out: string;
      try {
        out = sanitizeSvg(svg);
      } catch {
        return;
      }
      for (const re of bad) expect(out).not.toMatch(re);
      expect(out).not.toMatch(/\son\w+=/i);
    });
  }
  test('rejects DOCTYPE/ENTITY', () => {
    expect(() => sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]>' + wrap('<path d="M0 0"/>'))).toThrow();
    expect(() => sanitizeSvg(wrap('<path d="M0 0"/>').replace('<svg', '<!ENTITY a "b"><svg'))).toThrow();
  });
  test('rejects malformed and non-svg root', () => {
    expect(() => sanitizeSvg('<svg><path')).toThrow();
    expect(() => sanitizeSvg('<html xmlns="http://www.w3.org/1999/xhtml"></html>')).toThrow();
  });
  test('keeps internal refs', () => {
    const out = sanitizeSvg(
      wrap('<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect width="1" height="1" fill="url(#g)"/><use href="#g"/>'),
    );
    expect(out).toContain('url(#g)');
    expect(out).toContain('href="#g"');
  });
});

describe('png + files', () => {
  const ihdr = (w: number, h: number) => {
    const b = new Uint8Array(33);
    b.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    new DataView(b.buffer).setUint32(16, w);
    new DataView(b.buffer).setUint32(20, h);
    return b;
  };
  test('IHDR', () => {
    expect(pngSize(ihdr(300, 200))).toEqual({ w: 300, h: 200 });
    expect(() => pngSize(ihdr(5000, 10))).toThrow(/too large/);
    expect(() => pngSize(new Uint8Array(40))).toThrow();
  });
  test('rejects wrong type, oversize, huge png', async () => {
    await expect(loadLogoFile(new File(['hello'], 'a.png', { type: 'image/png' }))).rejects.toThrow(/Unsupported/);
    await expect(loadLogoFile(new File(['<svg>' + 'x'.repeat(1024 * 1024)], 'a.svg'))).rejects.toThrow(/too large/);
    await expect(loadLogoFile(new File([ihdr(5000, 10)], 'a.png'))).rejects.toThrow(/too large/);
  });
});
