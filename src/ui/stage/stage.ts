import './stage.css';
import type { CheckReport, EngineStatus, ViewName } from '../../engine/types';
import { announce } from '../announce';
import { createSegmented } from '../components/segmented';
import { createSkeleton } from '../components/skeleton';
import { createSpinner } from '../components/spinner';
import { popover } from '../components/popover';
import { toast } from '../components/toast';
import { h } from '../dom';
import { icon } from '../icons';
import { nearestName, paletteName } from '../palette';
import type { Ctx } from '../types';

const BOX_W = 100, BOX_H = 60; // mm, the front embroidery area
const PAD = 24, RULER_H = 28;
const SLOW_MS = 8000, SPIN_MS = 300, RING_MS = 3000;
const VIEWS: { value: ViewName; label: string }[] = [
  { value: 'front', label: 'Front' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'close', label: 'Close-up' },
];
const viewLabel = (v: ViewName): string => VIEWS.find((x) => x.value === v)!.label;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type PillKind = 'empty' | 'checking' | 'ok' | 'notes' | 'fail';
/** What the status pill shows (04-ui §3.3). No content wins over everything; `checking` wins over the last result. */
export function pillState(s: { empty: boolean; checking: boolean; hasReport: boolean; fails: number; notes: number }): { kind: PillKind; text: string } {
  if (s.empty) return { kind: 'empty', text: 'Add text or a logo' };
  if (s.checking || !s.hasReport) return { kind: 'checking', text: 'Checking…' };
  if (s.fails) return { kind: 'fail', text: `${plural(s.fails, 'thing', 'things')} to fix` };
  if (s.notes) return { kind: 'notes', text: `Ready · ${plural(s.notes, 'note', 'notes')}` };
  return { kind: 'ok', text: 'Ready to stitch' };
}

/** px per mm so the 100 x 60 mm box (plus ruler) fits the stage minus padding. */
export function fitPxPerMM(w: number, h: number, ruler: boolean): number {
  return Math.max(0.5, Math.min((w - 2 * PAD) / BOX_W, (h - 2 * PAD - (ruler ? RULER_H : 0)) / BOX_H));
}

export function canvasLabel(c: { capColor: string; text: string; textColor: string }, view: ViewName): string {
  const name = (hex: string) => (paletteName(hex) ?? nearestName(hex)).toLowerCase();
  const t = c.text.trim();
  return `${name(c.capColor)} cap${t ? ` with ${t} in ${name(c.textColor)}` : ' with no text'}, ${viewLabel(view).toLowerCase()} view`;
}

const CAP_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 220"><path d="M50 150C50 70 105 22 170 22s120 48 120 128z"/><path d="M14 150h312c0 28-70 48-156 48S14 178 14 150z"/></svg>',
)}")`;

export function mount(ctx: Ctx): void {
  const { engine, store, cmd } = ctx;
  const stage = ctx.slots.stage;
  const view = stage.querySelector<HTMLElement>('#view')!;
  let hasReport = false;

  // ---- artwork layer
  const canvas = h('canvas', { class: 'art__canvas', role: 'img', 'aria-hidden': 'true' });
  const empty = h('div', { class: 'art__empty' }, h('span', null, 'Add text or a logo'));
  const ruler = h('div', { class: 'art__ruler', 'aria-hidden': 'true' },
    h('span', { class: 'art__ticks' }), h('span', { style: 'left:0' }, '0'), h('span', { style: 'left:50%' }, '50'), h('span', { style: 'left:100%' }, '100 mm'));
  const rings = h('div', { class: 'art__rings', 'aria-hidden': 'true' });
  const art = h('div', { class: 'art' }, canvas, empty, rings, ruler);
  const skel = createSkeleton({ radius: '0' });
  skel.el.classList.add('stage__skel');
  skel.el.style.setProperty('--cap-mask', CAP_MASK);
  stage.insertBefore(h('div', { class: 'stage__art' }, skel.el, art), ctx.slots.overlay);

  // ---- overlays
  const seg = createSegmented<'3d' | 'artwork'>({
    label: 'Preview', glass: true, value: store.get().stage, onChange: (v) => store.set({ stage: v }),
    options: [{ value: '3d', label: '3D' }, { value: 'artwork', label: 'Artwork' }],
  });
  const iconSlot = h('span', { class: 'pill__icon' });
  const pillText = h('span', { class: 'pill__text' });
  const dot = h('span', { class: 'pill__dot', 'aria-hidden': 'true' });
  const pill = h('button', { type: 'button', class: 'pill', onclick: () => { if (pill.getAttribute('aria-disabled') !== 'true') cmd.emit('open-check'); } }, iconSlot, pillText, dot);
  const viewText = h('span');
  const viewChev = h('span', { class: 'pill__chev', 'aria-hidden': 'true' });
  viewChev.innerHTML = icon('chev', 16);
  const viewBtn = h('button', { type: 'button', class: 'pill pill--view', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, viewText, viewChev);
  viewBtn.addEventListener('click', () => {
    popover.open(viewBtn, VIEWS.map((v) => ({ label: v.label, checked: v.value === engine.getView(), run: () => setView(v.value) })));
  });
  const viewSeg = createSegmented<ViewName>({ label: 'Camera view', glass: true, value: engine.getView(), options: VIEWS, onChange: (v) => setView(v) });
  const note = h('p', { class: 'stage__note', hidden: true });
  ctx.slots.overlay.append(h('div', { class: 'stov' },
    h('div', { class: 'stov__tl' }, seg.el), h('div', { class: 'stov__tr' }, viewSeg.el), h('div', { class: 'stov__notes' }, note),
    h('div', { class: 'stov__bl' }, pill), h('div', { class: 'stov__br' }, viewBtn)));

  function setView(v: ViewName): void {
    engine.setView(v);
    syncView();
  }
  function syncView(): void {
    const v = engine.getView();
    viewText.textContent = viewLabel(v);
    viewBtn.setAttribute('aria-label', `View: ${viewLabel(v)}`);
    viewSeg.set(v);
    label();
  }
  const label = () => {
    const l = canvasLabel(engine.get(), engine.getView());
    view.setAttribute('aria-label', l);
    canvas.setAttribute('aria-label', l);
  };
  view.setAttribute('role', 'img');

  // double-tap re-applies the current view preset
  let last = { t: 0, x: 0, y: 0 };
  view.addEventListener('pointerup', (e) => {
    const near = Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30;
    if (e.timeStamp - last.t < 350 && near) { engine.setView(engine.getView()); last = { t: 0, x: 0, y: 0 }; } else last = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  });

  // ---- pill
  let spinTimer = 0, announced = '', iconKind: PillKind | null = null;
  const setIcon = (kind: PillKind): void => {
    if (kind === 'checking') iconSlot.replaceChildren(createSpinner().el);
    else if (kind === 'empty') iconSlot.replaceChildren();
    else iconSlot.innerHTML = icon(kind === 'fail' ? 'bad' : 'ok', 16);
    iconSlot.dataset.kind = kind;
    iconKind = kind;
  };
  function renderPill(): void {
    const s = store.get();
    const st = pillState({ empty: engine.inkSize().w === 0, checking: s.checking, hasReport, fails: s.fails, notes: s.notes });
    pillText.textContent = st.text;
    pill.dataset.kind = st.kind;
    dot.hidden = st.kind !== 'notes';
    pill.setAttribute('aria-disabled', String(st.kind === 'empty'));
    clearTimeout(spinTimer);
    if (st.kind !== 'checking') setIcon(st.kind); // icon swaps instantly
    else if (iconKind === null || iconKind === 'empty') setIcon('checking'); // nothing earlier worth keeping
    else spinTimer = window.setTimeout(() => setIcon('checking'), SPIN_MS); // quick checks never flash a spinner
    if (st.kind !== 'checking' && st.kind !== 'empty' && st.text !== announced) { announced = st.text; announce(st.text); }
  }

  // ---- stage mode, skeleton, notes
  let slowTimer = 0, slow = false;
  const mode = (): 'artwork' | 'skel' | '3d' => {
    const s = store.get();
    return s.scene === 'failed' || s.kb || s.stage === 'artwork' ? 'artwork' : s.scene === 'loading' ? 'skel' : '3d';
  };
  function renderStage(): void {
    const s = store.get(), m = mode();
    stage.dataset.mode = m;
    stage.dataset.scene = s.scene;
    seg.set(m === 'artwork' ? 'artwork' : '3d');
    canvas.setAttribute('aria-hidden', String(m !== 'artwork'));
    const msg = s.scene === 'failed' ? "3D preview isn't available in this browser. Everything else works."
      : s.scene === 'lost' ? '3D paused, trying to recover'
      : s.scene === 'loading' && slow ? 'Still loading the 3D cap… you can keep editing.' : '';
    note.textContent = msg;
    note.hidden = !msg;
    note.dataset.kind = s.scene === 'lost' ? 'glass' : 'plain';
    fit();
  }

  // ---- artwork drawing (coalesced to one per frame)
  let raf = 0;
  function fit(): void {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }
  function draw(): void {
    const m = mode();
    if (m === '3d') { renderPill(); label(); return; }
    const r = stage.getBoundingClientRect();
    let k: number;
    if (m === 'skel') { // artwork on the silhouette's front panel
      const sw = Math.min(r.width * 0.86, r.height * 1.5, 420);
      stage.style.setProperty('--skel-w', `${sw}px`);
      k = (sw * 0.4) / BOX_W;
    } else k = fitPxPerMM(r.width, r.height, r.height >= 200);
    ruler.hidden = m === 'skel' || r.height < 200;
    stage.dataset.ruler = ruler.hidden ? 'off' : 'on';
    engine.drawFlat(canvas, { pxPerMM: k * (window.devicePixelRatio || 1), limitBox: true });
    art.style.width = `${BOX_W * k}px`;
    art.style.height = `${BOX_H * k}px`;
    empty.hidden = engine.inkSize().w > 0;
    renderPill();
    label();
  }
  (engine as unknown as { onChange(cb: () => void): void }).onChange(fit); // EngineX: fires once a change is laid out and painted
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(stage);

  // ---- show me: Artwork + pulsing rings for 3 s
  let ringTimer = 0;
  cmd.on('show-me', (at) => {
    const pts = Array.isArray(at) ? (at as { x: number; y: number }[]) : [];
    store.set({ stage: 'artwork' });
    rings.replaceChildren(...pts.map((p) => h('i', { class: 'art__ring', style: `left:${50 + (p.x / BOX_W) * 100}%;top:${50 + (p.y / BOX_H) * 100}%` })));
    clearTimeout(ringTimer);
    ringTimer = window.setTimeout(() => rings.replaceChildren(), RING_MS);
  });

  const armSlow = () => { slow = false; clearTimeout(slowTimer); slowTimer = window.setTimeout(() => { slow = true; renderStage(); }, SLOW_MS); };
  store.subscribe((s, prev) => {
    if (s.scene !== prev.scene) {
      clearTimeout(slowTimer); slow = false;
      if (s.scene === 'loading') armSlow();
    }
    if (s.scene !== prev.scene || s.stage !== prev.stage || s.kb !== prev.kb || !!s.compare !== !!prev.compare || s.compare?.mode !== prev.compare?.mode || s.compare?.editing !== prev.compare?.editing) renderStage();
    if (s.checking !== prev.checking || s.fails !== prev.fails || s.notes !== prev.notes) renderPill();
  });
  if (store.get().scene === 'loading') armSlow();
  // Subscribed last: the engine replays status/report synchronously, and the callbacks need every element above.
  engine.onStatus((s: EngineStatus) => store.set({ scene: s.scene, checking: s.checking }));
  engine.onReport((r: CheckReport) => {
    hasReport = true;
    store.set({ fails: r.findings.filter((f) => f.level === 'FAIL').length, notes: r.findings.filter((f) => f.level === 'WARN').length });
    renderPill();
  });
  engine.onError((msg) => { if (store.get().scene !== 'failed') toast.show({ msg, alert: true }); }); // failed 3D has its own note
  syncView();
  renderStage();
}
