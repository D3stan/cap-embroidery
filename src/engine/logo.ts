import type { LogoAsset } from './types';

const MAX_SVG = 1024 * 1024;
const MAX_PNG = 5 * 1024 * 1024;
const MAX_PX = 4096;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

const ELEMENTS = new Set(
  'svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask use title'.split(' '),
);
const ATTRS = new Set(
  ('d x y width height cx cy r rx ry x1 y1 x2 y2 fx fy points transform fill stroke stroke-width stroke-linecap ' +
    'stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset opacity fill-opacity stroke-opacity ' +
    'fill-rule clip-rule clip-path mask id viewBox preserveAspectRatio offset stop-color stop-opacity gradientUnits ' +
    'gradientTransform spreadMethod clipPathUnits maskUnits maskContentUnits display visibility version').split(' '),
);

/** Allowlist sanitizer: unknown elements are dropped with their subtree, unknown attributes dropped. */
export function sanitizeSvg(text: string): string {
  if (/<!\s*(doctype|entity)/i.test(text)) throw new Error('SVG rejected: DOCTYPE/ENTITY declarations are not allowed.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== SVG_NS || doc.getElementsByTagName('parsererror').length)
    throw new Error('SVG rejected: not a valid SVG file.');

  const clean = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (child.namespaceURI !== SVG_NS || !ELEMENTS.has(child.localName)) child.remove();
      else clean(child);
    }
    for (const a of Array.from(el.attributes)) {
      // the parser has already decoded entities, so this sees the real value
      const v = a.value.replace(/[\s\x00-\x20]+/g, '').toLowerCase();
      const isHref = a.name === 'href' || (a.name === 'xlink:href' && a.namespaceURI === XLINK_NS);
      const ok = isHref
        ? v.startsWith('#') && el.localName === 'use'
        : !a.namespaceURI && ATTRS.has(a.name) && !/javascript:|data:|vbscript:|@import|expression\(/.test(v) && !/url\((?!['"]?#)/.test(v);
      if (!ok) el.removeAttributeNode(a);
    }
  };
  clean(root);

  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const num = (n: string | null) => (n && /^[\d.]+(px)?$/.test(n.trim()) ? parseFloat(n) : NaN);
  let w = num(root.getAttribute('width'));
  let h = num(root.getAttribute('height'));
  if (!(w > 0 && h > 0)) {
    if (vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) [w, h] = [vb[2]!, vb[3]!];
    else throw new Error('SVG rejected: it needs a viewBox or width and height.');
  }
  if (vb.length !== 4 || vb.some(isNaN)) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  root.setAttribute('xmlns', SVG_NS);
  return new XMLSerializer().serializeToString(root);
}

/** Read width/height from the PNG IHDR chunk without decoding. */
export function pngSize(b: Uint8Array): { w: number; h: number } {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v) || String.fromCharCode(...b.subarray(12, 16)) !== 'IHDR')
    throw new Error('Not a valid PNG file.');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = dv.getUint32(16);
  const h = dv.getUint32(20);
  if (!w || !h) throw new Error('Not a valid PNG file.');
  if (w > MAX_PX || h > MAX_PX) throw new Error(`Image is too large (${w} x ${h}). Maximum is ${MAX_PX} px per side.`);
  return { w, h };
}

export async function loadLogoFile(file: File): Promise<LogoAsset> {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  if (head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71) {
    if (file.size > MAX_PNG) throw new Error('PNG is too large (maximum 5 MB).');
    const { w, h } = pngSize(new Uint8Array(await file.arrayBuffer()));
    let image: ImageBitmap;
    try {
      image = await createImageBitmap(file);
    } catch {
      throw new Error('Could not decode this PNG.');
    }
    return { kind: 'png', aspect: w / h, image, png: file, warnings: [] };
  }
  const start = new TextDecoder().decode(head).replace(/^﻿/, '');
  if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(start)) throw new Error('Unsupported file type. Use a PNG or SVG logo.');
  if (file.size > MAX_SVG) throw new Error('SVG is too large (maximum 1 MB).');
  const svg = sanitizeSvg(await file.text());
  const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const w = parseFloat(el.getAttribute('width')!);
  const h = parseFloat(el.getAttribute('height')!);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image(w, h);
    await new Promise<void>((res, rej) => {
      image.onload = () => res();
      image.onerror = () => rej(new Error('Could not decode this SVG.'));
      image.src = url;
    });
    return { kind: 'svg', aspect: w / h, image, svg, warnings: [] };
  } finally {
    URL.revokeObjectURL(url);
  }
}
