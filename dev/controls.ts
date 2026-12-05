// Dev-only gallery for the U4 controls kit. Not part of the production build.
import '../src/ui/styles/tokens.css';
import '../src/ui/styles/base.css';
import { h } from '../src/ui/dom';
import { createSlider } from '../src/ui/components/slider';
import { createSegmented } from '../src/ui/components/segmented';
import { createChips } from '../src/ui/components/chips';
import { createSwatches } from '../src/ui/components/swatches';
import { createUpload } from '../src/ui/components/upload';

const log = h('output', { id: 'log', class: 'g-log' });
const say = (s: string): void => { log.textContent = s; };
const mm = (v: number): string => `${v.toFixed(1)} mm`;

const seg = createSegmented({ label: 'Logo source', value: 'star', onChange: (v) => say(`seg ${v}`),
  options: [{ value: 'star', label: 'Star' }, { value: 'logo', label: 'Your logo' }, { value: 'none', label: 'No logo' }] });
const glass = createSegmented({ label: 'Stage', value: '3d', glass: true, onChange: (v) => say(`glass ${v}`),
  options: [{ value: '3d', label: '3D', icon: 'cube' }, { value: 'artwork', label: 'Artwork' }] });
const chips = createChips({ label: 'Suggestions', value: 'a', onPick: (v) => say(`chip ${v}`),
  items: [{ value: 'a', label: 'Weekend Club' }, { value: 'b', label: 'Est. 2026' }, { value: 'c', label: 'Good Vibes' }, { value: 'd', label: 'Home Team' }, { value: 'e', label: 'Cap Co.' }] });
const height = createSlider({ label: 'Letter height', min: 4, max: 12, step: 0.1, value: 7.8, format: mm, steppers: true,
  valuetext: (v) => `Letter height ${v.toFixed(1)} millimetres`, onInput: (v) => say(`input ${v}`), onCommit: (v) => say(`commit ${v}`) });
const arc = createSlider({ label: 'Arc', min: -100, max: 100, step: 1, value: 0, format: (v) => `${v}%`, steppers: true, tick: { at: 0, label: 'Flat' },
  valuetext: (v) => `Arc ${v} percent`, onInput: (v) => say(`input ${v}`), onCommit: (v) => say(`commit ${v}`) });
const off = createSlider({ label: 'Logo size', min: 6, max: 30, step: 0.5, value: 12, format: mm, valuetext: (v) => `Logo size ${v} millimetres`, onInput() {}, onCommit() {} });
off.setDisabled(true);
let capHex = '#1B2A4E';
const cap = createSwatches({ label: 'Cap colour', value: capHex, onChange: (hex) => { capHex = hex; say(`cap ${hex}`); thread.refresh(); } });
const thread = createSwatches({ label: 'Thread colour', value: '#F3EAD3', onChange: (hex) => say(`thread ${hex}`), contrastWith: () => capHex });
const tile = createUpload({ title: 'Add your logo', help: 'SVG or PNG, up to 10 MB', accept: '.svg,.png,image/svg+xml,image/png', onFile: async (f) => { say(`file ${f.name}`); tile.setBusy(f.name); }, onRemove: () => tile.setDone(null) });
const font = createUpload({ title: 'Upload font', help: 'TTF or OTF', accept: '.ttf,.otf', compact: true, onFile: async (f) => say(`font ${f.name}`) });
const states = h('div', { class: 'g-row' },
  ...[['Idle', () => tile.setDone(null)], ['Busy', () => tile.setBusy('a-very-long-logo-file-name-final-v3.svg')],
    ['Done', () => tile.setDone({ name: 'weekend-club.svg', meta: 'SVG · 3 colours' })], ['Error', () => tile.setError('Use an SVG or a PNG under 10 MB')]]
    .map(([l, f]) => h('button', { type: 'button', class: 'g-btn', onclick: f as () => void }, l as string)));

const section = (title: string, ...kids: (Node | string)[]) => h('section', { class: 'g-sec' }, h('h2', null, title), ...kids);
const stage = h('div', { class: 'g-stage' }, glass.el);
document.getElementById('app')!.append(
  h('h1', null, 'Controls kit'),
  section('Segmented', seg.el, stage),
  section('Chips', chips.el),
  section('Sliders', height.el, arc.el, off.el),
  section('Swatches', cap.el, thread.el),
  section('Upload', tile.el, states, font.el),
  log,
);
const style = document.createElement('style');
style.textContent = `
body { padding: 16px max(16px, env(safe-area-inset-right)) 32px max(16px, env(safe-area-inset-left)); }
#app { max-width: 360px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
@media (min-width: 768px) { #app { max-width: 760px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 20px 32px; } #app > h1, #app > output { grid-column: 1 / -1; } }
h1 { margin: 0; font-size: var(--fs-headline); letter-spacing: var(--tracking-headline); }
.g-sec { display: flex; flex-direction: column; gap: 12px; padding: 16px; background: var(--surface); border-radius: var(--r-md); box-shadow: inset 0 0 0 1px var(--line); }
.g-sec h2 { margin: 0; font: var(--fw-semibold) var(--fs-small) / 1 var(--font-ui); color: var(--text-2); }
.g-stage { display: grid; place-items: center; height: 96px; border-radius: var(--r-sm); background: radial-gradient(var(--stage-hi), var(--stage)); }
.g-row { display: flex; gap: 8px; flex-wrap: wrap; }
.g-btn { min-height: 44px; padding: 0 14px; border-radius: var(--r-sm); border: 1px solid var(--line-strong); background: var(--surface-2); }
.g-log { font: var(--fs-caption) var(--font-mono); color: var(--text-2); min-height: 1.4em; }
`;
document.head.append(style);
