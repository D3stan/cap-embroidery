import './artworkCompare.css';
import { h } from '../dom';
import { BOX } from '../fixes';
import { fitPxPerMM } from '../stage/stage';
import type { Ctx, SlotApi } from '../types';

/** Artwork compare (04-ui U15): A and B drawn flat at one px/mm. Wipe clips B, ghost fades B, side stacks (portrait) or rows (landscape). Also the only view without WebGL. */
export function createArtworkCompare(ctx: Ctx, b: SlotApi) {
  const { engine, store } = ctx, stage = ctx.slots.stage;
  const cvA = h('canvas', { class: 'cmpart__cv' }), cvB = h('canvas', { class: 'cmpart__cv' });
  const sideB = h('div', { class: 'cmpart__side' }, cvB);
  const el = h('div', { class: 'cmpart', 'aria-hidden': 'true', hidden: true }, h('div', { class: 'cmpart__side' }, cvA), sideB);
  stage.insertBefore(el, ctx.slots.overlay);
  let raf = 0, dead = false;
  const fit = (): void => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
  /** Cheap part: the divider and ghost sliders only move a clip and an opacity. */
  function style(): void {
    const c = store.get().compare;
    el.hidden = !c || dead || stage.dataset.mode !== 'artwork';
    if (!c) return;
    sideB.style.clipPath = c.mode === 'wipe' ? `inset(0 0 0 ${c.split * 100}%)` : '';
    sideB.style.opacity = c.mode === 'ghost' ? String(c.ghost) : '';
  }
  function draw(): void {
    style();
    const c = store.get().compare;
    if (el.hidden || !c) return;
    const r = stage.getBoundingClientRect(), stack = r.width < r.height, side = c.mode === 'side';
    const k = fitPxPerMM(side ? (stack ? r.width : r.width / 2) : r.width, side ? (stack ? r.height / 2 : r.height) : r.height, false);
    el.dataset.layout = side ? (stack ? 'stack' : 'row') : 'over';
    const px = k * (window.devicePixelRatio || 1);
    engine.drawFlat(cvA, { pxPerMM: px });
    b.drawFlat(cvB, { pxPerMM: px, bg: c.mode !== 'ghost' }); // ghost: B's design only, on A's cap colour
    for (const cv of [cvA, cvB]) { cv.style.width = `${BOX.w * k}px`; cv.style.height = `${BOX.h * k}px`; }
  }
  const key = (): string => `${store.get().compare?.mode}|${stage.dataset.mode}`;
  let last = key();
  const off = store.subscribe(() => { // split and ghost changes restyle only; a mode or stage change redraws
    const now = key();
    if (now !== last) { last = now; fit(); } else style();
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
  ro?.observe(stage);
  const offs = [(engine as unknown as { onChange(cb: () => void): () => void }).onChange(fit), b.onChange(fit)];
  fit();
  return { el, destroy(): void { dead = true; cancelAnimationFrame(raf); off(); ro?.disconnect(); offs.forEach((f) => f?.()); el.remove(); } };
}
