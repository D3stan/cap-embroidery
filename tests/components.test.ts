// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSlider } from '../src/ui/components/slider';
import { createSegmented } from '../src/ui/components/segmented';
import { createChips } from '../src/ui/components/chips';
import { createSwatches } from '../src/ui/components/swatches';
import { createUpload } from '../src/ui/components/upload';
import { PALETTE, contrastRatio, nearestName } from '../src/ui/palette';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

const key = (el: Element, k: string): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};
const fire = (el: Element, type: string): void => { el.dispatchEvent(new Event(type, { bubbles: true })); };

function slider(over: Partial<Parameters<typeof createSlider>[0]> = {}) {
  const log: string[] = [];
  const s = createSlider({
    label: 'Letter height', min: 4, max: 12, step: 0.1, value: 7.8, format: (v) => `${v.toFixed(1)} mm`,
    valuetext: (v) => `Letter height ${v.toFixed(1)} millimetres`,
    onInput: (v) => log.push(`i${v}`), onCommit: (v) => log.push(`c${v}`), ...over,
  });
  document.body.append(s.el);
  const q = <T extends Element>(sel: string) => s.el.querySelector<T>(sel)!;
  return { s, log, q, range: q<HTMLInputElement>('input[type=range]'), val: q<HTMLButtonElement>('.slider__value'), dec: q<HTMLButtonElement>('.slider__step:first-child'), inc: q<HTMLButtonElement>('.slider__step:last-of-type') };
}

describe('slider', () => {
  it('is a native range with labelled value text in units', () => {
    const { range, val, s } = slider();
    expect(range.type).toBe('range');
    expect(range.getAttribute('aria-valuetext')).toBe('Letter height 7.8 millimetres');
    expect(document.getElementById(range.getAttribute('aria-labelledby')!)!.textContent).toBe('Letter height');
    expect(val.textContent).toBe('7.8 mm');
    s.set(9.04);
    expect(range.value).toBe('9');
    expect(range.getAttribute('aria-valuetext')).toBe('Letter height 9.0 millimetres');
    expect(range.style.getPropertyValue('--p')).toBe(String((9 - 4) / 8));
  });
  it('input per move, one commit at the end of the gesture', () => {
    const { range, log } = slider();
    range.value = '8.5'; fire(range, 'input');
    range.value = '9.2'; fire(range, 'input');
    fire(range, 'change');
    expect(log).toEqual(['i8.5', 'i9.2', 'c9.2']);
  });
  it('PageUp/PageDown move by 10 steps and clamp', () => {
    const { range, log } = slider();
    expect(key(range, 'PageUp').defaultPrevented).toBe(true);
    expect(log).toEqual(['i8.8', 'c8.8']);
    for (let i = 0; i < 5; i++) key(range, 'PageUp');
    expect(range.value).toBe('12');
  });
  it('value button name contains its visible text', () => {
    const { val, s } = slider();
    expect(val.getAttribute('aria-label')).toBe('Letter height 7.8 mm, edit');
    s.set(9);
    expect(val.getAttribute('aria-label')).toBe('Letter height 9.0 mm, edit');
  });
  it('steppers: aria-label, click, disabled at the bounds', () => {
    const { dec, inc, log, s, range } = slider({ value: 11.9 });
    expect(inc.getAttribute('aria-label')).toBe('Increase letter height');
    expect(dec.getAttribute('aria-label')).toBe('Decrease letter height');
    inc.click();
    expect(log).toEqual(['i12', 'c12']);
    expect(inc.getAttribute('aria-disabled')).toBe('true');
    expect(inc.disabled).toBe(false); // stays focusable
    inc.click();
    expect(log).toEqual(['i12', 'c12']);
    s.set(4);
    expect(dec.getAttribute('aria-disabled')).toBe('true');
    expect(range.value).toBe('4');
  });
  it('holding a stepper repeats after 400 ms every 80 ms and commits once', () => {
    vi.useFakeTimers();
    const { inc, log } = slider({ step: 1, value: 5, format: String, valuetext: String });
    fire(inc, 'pointerdown');
    expect(log).toEqual(['i6']);
    vi.advanceTimersByTime(399);
    expect(log).toEqual(['i6']);
    vi.advanceTimersByTime(1 + 80 * 3);
    expect(log).toEqual(['i6', 'i7', 'i8', 'i9']);
    fire(inc, 'pointerup');
    vi.advanceTimersByTime(1000);
    expect(log).toEqual(['i6', 'i7', 'i8', 'i9', 'c9']);
  });
  it('a hold stops at the bound and commits', () => {
    vi.useFakeTimers();
    const { inc, log } = slider({ step: 1, value: 10, format: String, valuetext: String });
    fire(inc, 'pointerdown');
    vi.advanceTimersByTime(400 + 80 * 5);
    expect(log).toEqual(['i11', 'i12', 'c12']);
  });
  it('value button edits inline: Enter commits clamped, shows the clamped value', () => {
    const { val, log, q, s } = slider();
    val.click();
    const f = q<HTMLInputElement>('.slider__input');
    expect(f.inputMode).toBe('decimal');
    expect(f.value).toBe('7.8');
    expect(q('.slider__unit').textContent).toBe('mm');
    f.value = '99'; key(f, 'Enter');
    expect(log).toEqual(['i12', 'c12']);
    expect(val.textContent).toBe('12.0 mm');
    expect(s.el.querySelector('.slider__input')).toBeNull();
  });
  it('accepts a decimal comma; Escape cancels without a change', () => {
    const { val, log, q } = slider();
    val.click(); let f = q<HTMLInputElement>('.slider__input');
    f.value = '5,5'; key(f, 'Enter');
    expect(log).toEqual(['i5.5', 'c5.5']);
    val.click(); f = q<HTMLInputElement>('.slider__input');
    f.value = '9'; key(f, 'Escape');
    expect(log).toHaveLength(2);
    expect(val.textContent).toBe('5.5 mm');
  });
  it('blur commits', () => {
    const { val, log, q } = slider();
    val.click(); const f = q<HTMLInputElement>('.slider__input');
    f.value = '6'; f.dispatchEvent(new Event('blur'));
    expect(log).toEqual(['i6', 'c6']);
  });
  it('invalid text shows an alert for 3 s, then reverts', () => {
    vi.useFakeTimers();
    const { val, log, q, s } = slider();
    val.click(); const f = q<HTMLInputElement>('.slider__input');
    f.value = 'abc'; key(f, 'Enter');
    expect(f.getAttribute('aria-invalid')).toBe('true');
    expect(q('[role=alert]').textContent).toContain('4 to 12');
    vi.advanceTimersByTime(3000);
    expect(s.el.querySelector('[role=alert]')).toBeNull();
    expect(val.textContent).toBe('7.8 mm');
    expect(log).toEqual([]);
  });
  it('disabled blocks everything; optional tick and no steppers', () => {
    const { s, range, val, inc } = slider();
    s.setDisabled(true);
    expect(range.disabled && val.disabled && inc.disabled).toBe(true);
    const t = slider({ steppers: false, tick: { at: 8, label: 'Flat' } });
    expect(t.s.el.querySelector('.slider__step')).toBeNull();
    expect(t.s.el.querySelector('.slider__tick')!.textContent).toBe('Flat');
  });
});

describe('segmented', () => {
  const mk = (glass = false) => {
    const log: string[] = [];
    const s = createSegmented({ label: 'Source', value: 'star', glass, onChange: (v) => log.push(v),
      options: [{ value: 'star', label: 'Star' }, { value: 'logo', label: 'Your logo', icon: 'logo' }, { value: 'none', label: 'No logo' }] });
    document.body.append(s.el);
    return { s, log, radios: [...s.el.querySelectorAll<HTMLElement>('[role=radio]')] };
  };
  it('radiogroup with roving tabindex', () => {
    const { s, radios } = mk();
    expect(s.el.getAttribute('role')).toBe('radiogroup');
    expect(s.el.getAttribute('aria-label')).toBe('Source');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios[1]!.querySelector('svg')).not.toBeNull();
  });
  it('arrows move focus and select, wrapping; Home/End', () => {
    const { log, radios } = mk();
    radios[0]!.focus();
    key(radios[0]!, 'ArrowRight');
    expect(document.activeElement).toBe(radios[1]);
    key(radios[1]!, 'ArrowLeft'); key(radios[0]!, 'ArrowLeft');
    expect(document.activeElement).toBe(radios[2]);
    key(radios[2]!, 'Home');
    expect(log).toEqual(['logo', 'star', 'none', 'star']);
  });
  it('click selects once; set() does not call onChange; indicator index follows', () => {
    const { s, log, radios } = mk(true);
    radios[2]!.click(); radios[2]!.click();
    expect(log).toEqual(['none']);
    expect(s.el.style.getPropertyValue('--i')).toBe('2');
    s.set('logo');
    expect(log).toEqual(['none']);
    expect(radios[1]!.getAttribute('aria-checked')).toBe('true');
    expect(s.el.dataset.glass).toBe('true');
  });
});

describe('chips', () => {
  it('radiogroup, optional selection, pick on click and arrows', () => {
    const log: string[] = [];
    const c = createChips({ label: 'Suggestions', items: [{ value: 'a', label: 'Weekend Club' }, { value: 'b', label: 'Est. 2026', style: 'font-weight:700' }], onPick: (v) => log.push(v) });
    document.body.append(c.el);
    const r = [...c.el.querySelectorAll<HTMLElement>('[role=radio]')];
    expect(c.el.getAttribute('role')).toBe('radiogroup');
    expect(r.map((x) => x.getAttribute('aria-checked'))).toEqual(['false', 'false']);
    expect(r.map((x) => x.tabIndex)).toEqual([0, -1]);
    r[0]!.click();
    key(r[0]!, 'ArrowRight');
    expect(log).toEqual(['a', 'b']);
    expect(r[1]!.getAttribute('aria-checked')).toBe('true');
    expect(r[1]!.querySelector('span')!.getAttribute('style')).toContain('700');
    c.set(undefined);
    expect(r[1]!.getAttribute('aria-checked')).toBe('false');
  });
});

describe('palette', () => {
  it('has 24 unique named colours and sane contrast maths', () => {
    expect(PALETTE).toHaveLength(24);
    expect(new Set(PALETTE.map((p) => p.hex)).size).toBe(24);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(nearestName('#fefefe')).toBe('White');
  });
});

describe('swatches', () => {
  const mk = (value = '#1B2A4E', cap = '#FFFFFF') => {
    const log: string[] = [];
    const s = createSwatches({ label: 'Thread colour', value, onChange: (h) => log.push(h), contrastWith: () => cap });
    document.body.append(s.el);
    const grid = s.el.querySelector<HTMLElement>('[role=radiogroup]')!;
    return { s, log, grid, radios: [...grid.querySelectorAll<HTMLElement>('[role=radio]')], name: s.el.querySelector('.swatches__name')!, note: s.el.querySelector<HTMLElement>('.swatches__note')! };
  };
  it('radiogroup of 24 named swatches plus Custom; shows the current name', () => {
    const { grid, radios, name } = mk();
    expect(grid.getAttribute('aria-label')).toBe('Thread colour');
    expect(radios).toHaveLength(25);
    expect(radios.find((r) => r.getAttribute('aria-checked') === 'true')!.getAttribute('aria-label')).toBe('Navy');
    expect(name.textContent).toBe('Navy');
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
  });
  it('click and arrows pick in reading order', () => {
    const { radios, log, name } = mk();
    radios[0]!.click();
    expect(log).toEqual(['#FFFFFF']);
    expect(name.textContent).toBe('White');
    key(radios[0]!, 'ArrowRight');
    expect(log).toEqual(['#FFFFFF', '#F3EAD3']);
  });
  it('custom colour: the hidden colour input drives it; name shows the hex', () => {
    const { s, radios, log, name } = mk();
    const picker = s.el.querySelector<HTMLInputElement>('input[type=color]')!;
    picker.value = '#a1b2c3'; fire(picker, 'change');
    expect(log).toEqual(['#A1B2C3']);
    expect(name.textContent).toBe('Custom #A1B2C3');
    const custom = radios[24]!;
    expect(custom.getAttribute('aria-checked')).toBe('true');
    expect(custom.getAttribute('aria-label')).toBe('Custom #A1B2C3');
  });
  it('arrowing onto Custom only focuses it; Enter/Space click opens the picker', () => {
    const { s, radios, log } = mk();
    const picker = s.el.querySelector<HTMLInputElement>('input[type=color]')!;
    const open = vi.spyOn(picker, 'click');
    radios[23]!.focus(); key(radios[23]!, 'ArrowRight');
    expect(document.activeElement).toBe(radios[24]);
    expect(open).not.toHaveBeenCalled();
    expect(log).toEqual([]);
    radios[24]!.click();
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('warns when thread and cap are too close', () => {
    const { note, s } = mk('#F3EAD3', '#FFFFFF');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe('Cream on white will be hard to see.');
    s.set('#1B2A4E');
    expect(note.hidden).toBe(true);
  });
});

describe('upload', () => {
  const mk = (onFile = async (_f: File) => {}) => {
    const u = createUpload({ title: 'Add your logo', help: 'SVG or PNG, up to 10 MB', accept: '.svg,.png', onFile, onRemove: () => { u.setDone(null); } });
    document.body.append(u.el);
    return { u, input: u.el.querySelector<HTMLInputElement>('input[type=file]')!, tile: u.el.querySelector<HTMLLabelElement>('label')! };
  };
  const file = new File(['x'], 'logo.svg', { type: 'image/svg+xml' });
  it('tile is a label for a hidden file input with accept', () => {
    const { input, tile, u } = mk();
    expect(tile.htmlFor).toBe(input.id);
    expect(input.accept).toBe('.svg,.png');
    expect(input.classList.contains('sr-only')).toBe(true);
    expect(u.el.dataset.state).toBe('idle');
  });
  it('drop on the tile passes the file; drag-over state toggles', async () => {
    const onFile = vi.fn(async () => {});
    const { tile } = mk(onFile);
    tile.dispatchEvent(new Event('dragenter', { bubbles: true, cancelable: true }));
    expect(tile.hasAttribute('data-drag')).toBe(true);
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    tile.dispatchEvent(drop);
    expect(tile.hasAttribute('data-drag')).toBe(false);
    expect(onFile).toHaveBeenCalledWith(file);
  });
  it('busy sets aria-busy; done shows name, meta, Replace and Remove; error is an alert', () => {
    const { u } = mk();
    u.setBusy('a-very-long-file-name-for-a-logo.svg');
    expect(u.el.getAttribute('aria-busy')).toBe('true');
    expect(u.el.querySelector('.upload__tail')!.textContent).toBe('logo.svg');
    u.setDone({ name: 'logo.svg', meta: 'SVG · 3 colours' });
    expect(u.el.hasAttribute('aria-busy')).toBe(false);
    expect(u.el.dataset.state).toBe('done');
    const btns = [...u.el.querySelectorAll('.upload__btn')].map((b) => b.textContent);
    expect(btns).toEqual(['Replace', 'Remove']);
    (u.el.querySelectorAll('.upload__btn')[1] as HTMLElement).click();
    expect(u.el.dataset.state).toBe('idle');
    u.setError('Use an SVG or a PNG under 10 MB');
    expect(u.el.querySelector('[role=alert]')!.textContent).toBe('Use an SVG or a PNG under 10 MB');
    expect(u.el.dataset.state).toBe('error');
    u.setError(null);
    expect(u.el.dataset.state).toBe('idle');
  });
  it('a failed Replace keeps the done view, adding only the message and fail border', () => {
    const { u } = mk();
    u.setDone({ name: 'logo.svg', meta: 'SVG' });
    expect(u.el.querySelector('.upload__btn')!.getAttribute('aria-label')).toBe('Replace logo');
    expect(u.el.querySelectorAll('.upload__btn')[1]!.getAttribute('aria-label')).toBe('Remove logo');
    u.setError('Use an SVG or a PNG under 10 MB');
    expect(u.el.dataset.state).toBe('done');
    expect(u.el.hasAttribute('data-error')).toBe(true);
    expect(u.el.querySelector('[role=alert]')!.textContent).toContain('10 MB');
    u.setError(null);
    expect(u.el.hasAttribute('data-error')).toBe(false);
    expect(u.el.dataset.state).toBe('done');
  });
  it('a rejecting onFile surfaces as an error instead of an unhandled rejection', async () => {
    const { u, input } = mk(async () => { throw new Error('Too big'); });
    Object.defineProperty(input, 'files', { value: [file] });
    fire(input, 'change');
    await vi.waitFor(() => expect(u.el.dataset.state).toBe('error'));
    expect(u.el.querySelector('[role=alert]')!.textContent).toBe('Too big');
  });
});
