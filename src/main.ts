import { createApp, loadSaved } from './app';
import { createEngine } from './engine/controller';
import { clamp, DEFAULTS, fromHash, startupPlan, toHash } from './state';
import { saveDesign } from './storage';

async function main() {
  const uiModule = import('./ui/index'); // start the download now, in parallel with storage
  const saved = await loadSaved('current');
  const plan = startupPlan(location.hash, saved?.state ?? null);
  if (plan.saveCurrentAsUnsaved && saved) {
    // a shared link must not silently overwrite autosaved work
    await saveDesign(`Unsaved work ${new Date().toLocaleString()}`, saved.state, saved.logo?.blob, saved.font?.blob).catch(() => {});
  }
  const restore = plan.use === 'current' ? saved : null;
  const initial = restore ? restore.state : plan.use === 'hash' ? clamp(fromHash(location.hash)) : DEFAULTS;

  const root = document.getElementById('app')!;
  root.replaceChildren();
  const ui = (await uiModule).createUI(root);
  const engine = await createEngine(ui.view, initial);
  // restored before the first animation frame, so a saved custom font is there for the first layout
  if (restore?.logo) engine.setLogo(restore.logo.asset);
  if (restore?.font) await engine.setCustomFont(restore.font.font).catch((e) => engine.reportError(String(e?.message ?? e)));
  const app = createApp(engine, { logo: restore?.logo?.blob, font: restore?.font?.blob });
  void ui.mount(engine, app);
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
