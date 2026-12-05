import './artworkCompare.css';
import { h } from '../dom';
import { fitPxPerMM } from '../stage/stage';
import type { Ctx, SlotApi } from '../types';

/** Make pixels of exactly `hex` transparent, so B's design can sit on A's cap colour (ghost). */
function keyOut(cv: HTMLCanvasElement, hex: string): void {
  const g = cv.getContext('2d');
  if (!g) return;
  const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data;
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) if (p[i] === r && p[i + 1] === gr && p[i + 2] === b) p[i + 3] = 0;
  g.putImageData(d, 0, 0);
}

/** Artwork compare (04-ui U15): A and B drawn flat at one px/mm. Wipe clips B, ghost fades B, side stacks (portrait) or rows (landscape). Also the only view without WebGL. */
export function createArtworkCompare(ctx: Ctx, b: SlotApi) {
  const { engine, store } = ctx, stage = ctx.slots.stage;
  const cvA = h('canvas', { class: 'cmpart__cv' }), cvB = h('canvas', { class: 'cmpart__cv' });
  const sideB = h('div', { class: 'cmpart__side' }, cvB);
  const el = h('div', { class: 'cmpart', 'aria-hidden': 'true', hidden: true }, h('div', { class: 'cmpart__side' }, cvA), sideB);
  stage.insertBefore(el, ctx.slots.overlay);
  let raf = 0, dead = false;
  const fit = (): void => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
  function draw(): void {
    const c = store.get().compare;
    el.hidden = !c || dead || stage.dataset.mode !== 'artwork';
    if (el.hidden || !c) return;
    const r = stage.getBoundingClientRect(), stack = r.width < r.height, side = c.mode === 'side';
    const k = fitPxPerMM(side ? (stack ? r.width : r.width / 2) : r.width, side ? (stack ? r.height / 2 : r.height) : r.height, false);
    el.dataset.layout = side ? (stack ? 'stack' : 'row') : 'over';
    const px = k * (window.devicePixelRatio || 1);
    for (const [cv, s] of [[cvA, engine], [cvB, b]] as const) {
      s.drawFlat(cv, { pxPerMM: px });
      cv.style.width = `${100 * k}px`; cv.style.height = `${60 * k}px`;
    }
    if (c.mode === 'ghost') keyOut(cvB, b.get().capColor);
    sideB.style.clipPath = c.mode === 'wipe' ? `inset(0 0 0 ${c.split * 100}%)` : '';
    sideB.style.opacity = c.mode === 'ghost' ? String(c.ghost) : '';
  }
  const off = store.subscribe(fit);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
  ro?.observe(stage);
  (engine as unknown as { onChange(cb: () => void): void }).onChange(() => !dead && fit());
  b.onChange(() => !dead && fit());
  fit();
  return { el, destroy(): void { dead = true; cancelAnimationFrame(raf); off(); ro?.disconnect(); el.remove(); } };
}
