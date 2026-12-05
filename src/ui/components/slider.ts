import { h } from '../dom';
import { icon } from '../icons';
import './slider.css';

let uid = 0;
const HOLD_DELAY = 400, HOLD_EVERY = 80, ERROR_MS = 3000;

export function createSlider(o: {
  label: string; min: number; max: number; step: number; value: number; format(v: number): string; valuetext(v: number): string;
  onInput(v: number): void; onCommit(v: number): void; steppers?: boolean; tick?: { at: number; label: string };
}): { el: HTMLElement; set(v: number): void; setDisabled(d: boolean): void; destroy(): void } {
  const id = `slider-${++uid}`, dp = (String(o.step).split('.')[1] ?? '').length;
  const snap = (v: number): number => +(Math.min(o.max, Math.max(o.min, Math.round((v - o.min) / o.step) * o.step + o.min))).toFixed(dp);
  let cur = snap(o.value), disabled = false, editing = false, errTimer = 0;

  const range = h('input', { type: 'range', class: 'slider__range', min: o.min, max: o.max, step: o.step, 'aria-labelledby': `${id}-l` });
  const lab = h('span', { class: 'slider__label', id: `${id}-l` }, o.label);
  const val = h('button', { type: 'button', class: 'slider__value' });
  const head = h('div', { class: 'slider__head' }, lab, val);
  const stepBtn = (dir: 1 | -1) => h('button', { type: 'button', class: 'slider__step', 'aria-label': `${dir > 0 ? 'Increase' : 'Decrease'} ${o.label.toLowerCase()}` });
  const dec = stepBtn(-1), inc = stepBtn(1);
  dec.innerHTML = icon('minus'); inc.innerHTML = icon('plus');
  const ctl = h('div', { class: 'slider__ctl' }, range);
  if (o.tick) {
    const f = (o.tick.at - o.min) / (o.max - o.min);
    ctl.append(h('span', { class: 'slider__tick', 'aria-hidden': 'true', style: `--p:${f}` }, h('span', null, o.tick.label)));
  }
  const el = h('div', { class: 'slider' }, head, h('div', { class: 'slider__row' }, o.steppers === false ? null : dec, ctl, o.steppers === false ? null : inc));

  const paint = (): void => {
    range.value = String(cur);
    range.style.setProperty('--p', String((cur - o.min) / (o.max - o.min)));
    range.setAttribute('aria-valuetext', o.valuetext(cur));
    if (!editing) val.textContent = o.format(cur);
    val.setAttribute('aria-label', `${o.label} ${o.format(cur)}, edit`); // visible text stays in the name (WCAG 2.5.3)
    dec.disabled = inc.disabled = disabled;
    // at a bound: aria-disabled keeps focus (a native disabled button would drop it mid-hold)
    dec.setAttribute('aria-disabled', String(cur <= o.min)); inc.setAttribute('aria-disabled', String(cur >= o.max));
  };

  // Native range: input per move, change at the end of the gesture (one undo step).
  range.addEventListener('input', () => { cur = snap(+range.value); paint(); o.onInput(cur); });
  range.addEventListener('change', () => o.onCommit(cur));
  range.addEventListener('keydown', (e) => { // PageUp/Down = x10
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
    e.preventDefault();
    const next = snap(cur + (e.key === 'PageUp' ? 10 : -10) * o.step);
    if (next === cur) return;
    cur = next; paint(); o.onInput(cur); o.onCommit(cur);
  });

  // Steppers: click once, or hold (repeat after 400 ms every 80 ms); one commit per hold.
  let hold = 0, repeat = 0, moved = false;
  const stop = (): void => {
    clearTimeout(hold); clearInterval(repeat); hold = repeat = 0;
    if (moved) { moved = false; o.onCommit(cur); }
  };
  const nudge = (dir: 1 | -1): boolean => {
    if (disabled) return false;
    const next = snap(cur + dir * o.step);
    if (next === cur) return false;
    cur = next; moved = true; paint(); o.onInput(cur);
    return true;
  };
  for (const [btn, dir] of [[dec, -1], [inc, 1]] as const) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;
      nudge(dir);
      hold = window.setTimeout(() => { repeat = window.setInterval(() => { if (!nudge(dir)) stop(); }, HOLD_EVERY); }, HOLD_DELAY);
    });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) btn.addEventListener(t, stop);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => { if (e.detail === 0 && nudge(dir)) stop(); }); // keyboard / assistive tech
  }

  // Typed value.
  const clearErr = (): void => { clearTimeout(errTimer); msg?.remove(); msg = null; };
  let msg: HTMLElement | null = null, field: HTMLInputElement | null = null;
  const endEdit = (refocus = true): void => {
    editing = false; clearErr(); field = null;
    head.querySelector('.slider__edit')?.remove(); val.hidden = false; paint(); if (refocus) val.focus();
  };
  const commitEdit = (refocus = true): void => {
    if (!field) return;
    const n = parseFloat(field.value.replace(',', '.'));
    if (Number.isNaN(n)) { // error: message for 3 s, then back to the current value
      field.setAttribute('aria-invalid', 'true');
      if (!msg) { msg = h('p', { class: 'slider__error', role: 'alert' }, `Enter a number from ${o.min} to ${o.max}`); el.append(msg); }
      clearTimeout(errTimer); errTimer = window.setTimeout(() => endEdit(refocus), ERROR_MS);
      return;
    }
    const next = snap(n); // clamps
    const changed = next !== cur;
    cur = next; endEdit(refocus);
    if (changed) { o.onInput(cur); o.onCommit(cur); }
  };
  val.addEventListener('click', () => {
    if (disabled || editing) return;
    editing = true; val.hidden = true;
    const m = /^(-?[\d.,]+)\s*(.*)$/.exec(o.format(cur));
    field = h('input', { type: 'text', class: 'slider__input', inputmode: 'decimal', enterkeyhint: 'done', autocomplete: 'off', 'aria-label': o.label, value: m ? m[1] : String(cur) });
    head.append(h('span', { class: 'slider__edit' }, field, m?.[2] ? h('span', { class: 'slider__unit' }, m[2]) : null));
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endEdit(); }
    });
    field.addEventListener('blur', () => { if (editing && !msg) commitEdit(false); });
    field.focus(); field.select();
  });

  paint();
  return {
    el,
    set(v) { cur = snap(v); paint(); },
    setDisabled(d) { disabled = d; el.dataset.disabled = String(d); range.disabled = d; val.disabled = d; paint(); },
    destroy() { stop(); clearErr(); el.remove(); },
  };
}
