/** 24 generic thread colours (no brand codes): neutrals, warm, cool. */
export const PALETTE: readonly { name: string; hex: string }[] = [
  { name: 'White', hex: '#FFFFFF' }, { name: 'Cream', hex: '#F3EAD3' }, { name: 'Light grey', hex: '#C9C9C9' },
  { name: 'Grey', hex: '#808080' }, { name: 'Charcoal', hex: '#3A3A3C' }, { name: 'Black', hex: '#111111' },
  { name: 'Beige', hex: '#D8C3A5' }, { name: 'Gold', hex: '#D4A017' }, { name: 'Yellow', hex: '#F2D024' },
  { name: 'Orange', hex: '#E8731A' }, { name: 'Red', hex: '#C62828' }, { name: 'Burgundy', hex: '#7A1F2B' },
  { name: 'Pink', hex: '#E88FB0' }, { name: 'Brown', hex: '#6B4423' }, { name: 'Light blue', hex: '#8CC4E8' },
  { name: 'Teal', hex: '#1B8A8A' }, { name: 'Mint', hex: '#A8D5BA' }, { name: 'Green', hex: '#2E8B57' },
  { name: 'Forest', hex: '#1F4D2E' }, { name: 'Olive', hex: '#6B7A2A' }, { name: 'Navy', hex: '#1B2A4E' },
  { name: 'Royal blue', hex: '#2456B8' }, { name: 'Purple', hex: '#6A3FA0' }, { name: 'Lavender', hex: '#B9A6D9' },
];

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
/** WCAG contrast ratio, 1..21. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}
export const sameHex = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
export const paletteName = (hex: string): string | undefined => PALETTE.find((p) => sameHex(p.hex, hex))?.name;
/** Closest palette name by RGB distance (for "Light grey on white" copy). */
export function nearestName(hex: string): string {
  const c = rgb(hex);
  let best = PALETTE[0]!, d = Infinity;
  for (const p of PALETTE) {
    const q = rgb(p.hex), e = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2;
    if (e < d) { d = e; best = p; }
  }
  return best.name;
}
