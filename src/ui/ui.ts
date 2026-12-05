import './ui.css';
import { FONT_IDS, PRESETS } from '../state';
import { FONTS, hasItalic, weights } from '../engine/fonts';
import type { AppApi, CheckReport, DesignState, Engine, FontId, ViewName } from '../engine/types';

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium',
  600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
};
const ALL_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

type Attrs = Record<string, string>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
const fieldset = (legend: string, ...kids: Node[]) => {
  const f = el('fieldset');
  f.append(el('legend', {}, legend), ...kids);
  return f;
};
const labelled = (text: string, input: HTMLElement) => {
  const l = el('label');
  l.append(text + ' ', input);
  return l;
};
function button(text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', { type: 'button' }, text);
  b.addEventListener('click', onClick);
  return b;
}
function download(blob: Blob, name: string): void {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const SLIDERS: { key: 'capH' | 'tracking' | 'logoSize' | 'curve' | 'yoff'; label: string; min: number; max: number; step: number; unit: string }[] = [
  { key: 'capH', label: 'Cap-letter height', min: 3, max: 12, step: 0.1, unit: 'mm' },
  { key: 'tracking', label: 'Letter spacing', min: 0, max: 0.3, step: 0.01, unit: 'em' },
  { key: 'logoSize', label: 'Logo size (0 = off)', min: 0, max: 30, step: 0.5, unit: 'mm' },
  { key: 'curve', label: 'Curvature', min: -8, max: 12, step: 0.1, unit: 'mm' },
  { key: 'yoff', label: 'Height on cap', min: -15, max: 20, step: 0.5, unit: 'mm' },
];
const COLORS = [
  { key: 'capColor', label: 'Cap colour' },
  { key: 'textColor', label: 'Text thread colour' },
  { key: 'logoColor', label: 'Logo colour' },
] as const;
const VIEWS: [ViewName, string][] = [['front', 'Front'], ['left', 'Left'], ['right', 'Right'], ['close', 'Close-up']];

export function mountUI(root: HTMLElement, engine: Engine, app: AppApi): void {
  const banner = el('div', { class: 'banner', role: 'alert' });
  banner.hidden = true;
  const status = el('div', { role: 'status', class: 'hint' });
  const showError = (msg: string) => { banner.textContent = msg; banner.hidden = false; };
  /** run an action; errors go to the banner, string[] results (warnings/notes) to the status line */
  const run = async (p: () => Promise<unknown> | unknown, after?: () => void) => {
    banner.hidden = true;
    status.textContent = '';
    try {
      const r = await p();
      if (Array.isArray(r) && r.length && typeof r[0] === 'string') status.textContent = r.join(' '); // warnings only (import returns objects)
      after?.();
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e));
    }
  };
  engine.onError(showError);

  // --- text
  const text = el('input', { type: 'text', maxlength: '40' });
  text.addEventListener('input', () => engine.set({ text: text.value }));
  const presets = el('div', { class: 'row' });
  for (const p of PRESETS) presets.append(button(p, () => { engine.set({ text: p }); refresh(); }));

  // --- font
  const font = el('select');
  for (const id of FONT_IDS) font.append(el('option', { value: id }, id === 'custom' ? 'Uploaded font' : FONTS[id].label));
  font.addEventListener('change', () => { engine.set({ fontId: font.value as DesignState['fontId'] }); refresh(); });
  const weight = el('select');
  weight.addEventListener('change', () => { engine.set({ weight: Number(weight.value) }); refresh(); });
  const italic = el('input', { type: 'checkbox' });
  italic.addEventListener('change', () => engine.set({ italic: italic.checked }));

  // --- sliders
  const sliders = SLIDERS.map((s) => {
    const input = el('input', { type: 'range', min: String(s.min), max: String(s.max), step: String(s.step) });
    const out = el('output');
    input.addEventListener('input', () => { engine.set({ [s.key]: Number(input.value) }); out.textContent = `${input.value} ${s.unit}`; });
    const l = labelled(s.label, input);
    l.append(' ', out);
    return { s, input, out, l };
  });

  // --- colours
  const colors = COLORS.map((c) => {
    const input = el('input', { type: 'color' });
    input.addEventListener('input', () => engine.set({ [c.key]: input.value }));
    return { c, input, l: labelled(c.label, input) };
  });

  // --- logo
  const logoFile = el('input', { type: 'file', accept: '.png,.svg,image/png,image/svg+xml' });
  logoFile.addEventListener('change', () => {
    const f = logoFile.files?.[0];
    if (f) void run(() => app.uploadLogo(f), refresh);
    logoFile.value = '';
  });
  const logoOriginal = el('input', { type: 'checkbox' });
  logoOriginal.addEventListener('change', () => engine.set({ logoOriginal: logoOriginal.checked }));
  const logoBox = fieldset('Logo',
    labelled('Upload logo (PNG or SVG)', logoFile),
    button('Remove logo', () => { app.removeLogo(); refresh(); }),
    labelled('Keep original logo colours', logoOriginal),
    el('p', { class: 'hint' }, "The link doesn't include your uploaded logo."));

  // --- custom font
  const fontFile = el('input', { type: 'file', accept: '.ttf,.otf,.woff' });
  fontFile.addEventListener('change', () => {
    const f = fontFile.files?.[0];
    if (f) void run(() => app.uploadFont(f), refresh);
    fontFile.value = '';
  });
  const fontName = el('p', { class: 'hint' });
  const fontBox = fieldset('Your own font',
    labelled('Upload font (TTF, OTF or WOFF)', fontFile),
    button('Remove font', () => { app.removeFont(); refresh(); }),
    fontName,
    el('p', { class: 'hint' }, 'Only upload fonts whose licence allows embroidery and use on a product. The file stays in this browser and is not uploaded anywhere, but it is included in "Export this design".'));

  // --- views
  const views = el('div', { class: 'row' });
  for (const [v, label] of VIEWS) views.append(button(label, () => engine.setView(v)));

  // --- report
  const stats = el('p');
  const findings = el('ul', { 'aria-live': 'polite' });
  engine.onReport((r: CheckReport) => {
    stats.textContent = `Stitched area ${r.inkW.toFixed(1)} x ${r.inkH.toFixed(1)} mm. Embroidery check: ${r.pass ? 'pass' : 'fail'}.`;
    findings.replaceChildren(...r.findings.map((f) => el('li', { class: f.level }, `${f.level}: ${f.msg}`)));
  });

  // --- exports
  const ex = engine.exports;
  const exportBox = fieldset('Export',
    button('SVG', () => void run(() => download(ex.svg(), 'cap-embroidery.svg'))),
    button('PNG', () => void run(async () => download(await ex.png(), 'cap-embroidery.png'))),
    button('PNG on black', () => void run(async () => download(await ex.pngOnBlack(), 'cap-embroidery-black.png'))),
    button('Spec (.md)', () => void run(() => download(new Blob([ex.specMd()], { type: 'text/markdown' }), 'cap-embroidery-spec.md'))),
    button('Copy spec', () => void run(async () => { await navigator.clipboard.writeText(ex.specMd()); status.textContent = 'Spec copied.'; })),
    button('Mockup PNG', () => void run(async () => download(await ex.mockup(), 'cap-embroidery-mockup.png'))),
    button('Copy link', () => void run(async () => { await navigator.clipboard.writeText(app.shareLink()); status.textContent = 'Link copied.'; })));

  // --- my designs
  const designName = el('input', { type: 'text', maxlength: '60' });
  const list = el('ul');
  const refreshList = async () => {
    let items;
    try { items = await app.listDesigns(); } catch (e) { showError(e instanceof Error ? e.message : String(e)); return; }
    list.replaceChildren(...items.map((d) => {
      const li = el('li');
      const name = el('span', {}, `${d.name} (${new Date(d.savedAt).toLocaleString()}) `); // textContent: names are user data
      li.append(name,
        button('Load', () => void run(() => app.loadDesign(d.id), refresh)),
        button('Delete', () => { if (confirm(`Delete "${d.name}"?`)) void run(() => app.deleteDesign(d.id)); }));
      return li;
    }));
    if (!items.length) list.replaceChildren(el('li', {}, 'No saved designs yet.'));
  };
  const importFile = el('input', { type: 'file', accept: '.json,application/json' });
  importFile.addEventListener('change', () => {
    const f = importFile.files?.[0];
    if (f) void run(() => app.importDesigns(f), refresh);
    importFile.value = '';
  });
  const save = async () => {
    const name = designName.value.trim();
    if (!name) return showError('Enter a name for the design.');
    const hit = (await app.listDesigns().catch(() => [])).find((d) => d.name === name);
    if (hit && !confirm(`Overwrite "${name}"?`)) return;
    await run(async () => { await app.saveDesign(name, hit && { id: hit.id }); status.textContent = `Saved "${name}".`; });
  };
  const designsBox = fieldset('My designs',
    labelled('Save as', designName),
    button('Save', () => void save()),
    list,
    button('Export this design', () => void run(() => app.exportDesign())),
    button('Export all', () => void run(() => app.exportAllDesigns())),
    labelled('Import (.cap.json)', importFile),
    el('p', { class: 'hint' }, 'Designs are saved in this browser only and can be cleared by the browser. Export a backup to keep them.'));
  app.onDesignsChanged(() => void refreshList());

  // --- sync controls from engine state (the engine may clamp or snap values)
  function refresh(): void {
    const s = engine.get();
    text.value = s.text;
    font.value = s.fontId;
    const custom = s.fontId === 'custom';
    const ws = custom ? ALL_WEIGHTS : weights(s.fontId as FontId);
    weight.replaceChildren(...ws.map((w) => el('option', { value: String(w) }, `${w} ${WEIGHT_NAMES[w]}`)));
    weight.value = String(s.weight);
    weight.disabled = custom;
    italic.checked = s.italic;
    italic.disabled = custom ? false : !hasItalic(s.fontId as FontId);
    for (const x of sliders) { x.input.value = String(s[x.s.key]); x.out.textContent = `${s[x.s.key]} ${x.s.unit}`; }
    for (const x of colors) x.input.value = s[x.c.key];
    logoOriginal.checked = s.logoOriginal;
    const cf = app.customFontName();
    fontName.textContent = cf ? `Uploaded font: ${cf}` : 'No uploaded font.';
  }

  // --- credits
  const credits = root.ownerDocument.getElementById('credits') ?? root.appendChild(el('div'));
  const link = (href: string, t: string) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t);
  credits.replaceChildren(
    'Cap model: ', link('https://sketchfab.com/3d-models/baseball-cap-1c1d34d73fd94e6b9e8f82b1eb7194a0', '"Baseball Cap"'),
    ' by Scott VanArsdale (vanart) on Sketchfab, ', link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
    ', modified. Fonts: Charis SIL, Montserrat, Bitter and Pacifico, all SIL OFL 1.1. Embroidery check is a guide, not a guarantee.');

  root.replaceChildren(
    banner, status,
    fieldset('Text', labelled('Text', text), presets, labelled('Font', font), labelled('Weight', weight), labelled('Italic', italic)),
    fieldset('Size and position', ...sliders.map((x) => x.l)),
    fieldset('Colours', ...colors.map((x) => x.l)),
    logoBox, fontBox,
    fieldset('View', views),
    fieldset('Check', stats, findings),
    exportBox, designsBox);
  refresh();
  void refreshList();
}
