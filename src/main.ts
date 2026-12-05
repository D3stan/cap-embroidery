import { createApp, loadSaved } from './app';
import { createEngine } from './engine/controller';
import { clamp, DEFAULTS, fromHash, startupPlan, toHash } from './state';
import type { AppApi, Engine } from './engine/types';
import { saveDesign } from './storage';

async function main() {
  const next = new URLSearchParams(location.search).has('next'); // new UI, until it replaces the legacy one
  const uiModule = next ? import('./ui/index') : import('./ui/ui'); // start the download now, in parallel with storage
  const saved = await loadSaved('current');
  const plan = startupPlan(location.hash, saved?.state ?? null);
  if (plan.saveCurrentAsUnsaved && saved) {
    // a shared link must not silently overwrite autosaved work
    await saveDesign(`Unsaved work ${new Date().toLocaleString()}`, saved.state, saved.logo?.blob, saved.font?.blob).catch(() => {});
  }
  const restore = plan.use === 'current' ? saved : null;
  const initial = restore ? restore.state : plan.use === 'hash' ? clamp(fromHash(location.hash)) : DEFAULTS;

  let view: HTMLElement, flat: HTMLElement | undefined, mount: (e: Engine, a: AppApi) => void;
  if (next) {
    const root = document.getElementById('app')!;
    root.replaceChildren();
    const ui = (await uiModule as typeof import('./ui/index')).createUI(root);
    view = ui.view;
    mount = (e, a) => void ui.mount(e, a);
  } else {
    const { mountUI } = await uiModule as typeof import('./ui/ui');
    view = document.getElementById('view')!;
    flat = document.getElementById('flat')!;
    mount = (e, a) => mountUI(document.getElementById('controls')!, e, a);
  }
  const engine = await createEngine(view, initial, flat);
  // restored before the first animation frame, so a saved custom font is there for the first layout
  if (restore?.logo) engine.setLogo(restore.logo.asset);
  if (restore?.font) await engine.setCustomFont(restore.font.font).catch((e) => engine.reportError(String(e?.message ?? e)));
  const app = createApp(engine, { logo: restore?.logo?.blob, font: restore?.font?.blob });
  mount(engine, app);
  restore?.warnings.forEach((w) => engine.reportError(w));

  let t: ReturnType<typeof setTimeout> | undefined;
  engine.onChange(() => {
    clearTimeout(t);
    t = setTimeout(() => {
      const h = toHash(engine.get());
      history.replaceState(null, '', location.pathname + location.search + (h ? '#' + h : ''));
    }, 300);
  });
}

void main();
