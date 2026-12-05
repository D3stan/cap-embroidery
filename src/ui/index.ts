import './styles/tokens.css';
import './styles/base.css';
import type { AppApi, Engine } from '../engine/types';
import { mount as mountCompare } from './compare/compare';
import { mount as mountHistory } from './history';
import { createShell } from './shell';
import { mount as mountGetFiles } from './sheets/getFiles';
import { mount as mountMyDesigns } from './sheets/myDesigns';
import { mount as mountStage } from './stage/stage';
import { createStore } from './store';
import { mount as mountTabs } from './tabs';
import { mount as mountTopbar } from './topbar';
import { mount as mountChecks } from './tools/check';
import { mount as mountColours } from './tools/colours';
import { mount as mountLayout } from './tools/layout';
import { mount as mountLogo } from './tools/logo';
import { mount as mountText } from './tools/text';
import type { Cmd, Ctx, DesignTarget } from './types';
import { initViewport } from './viewport';

/** Step 1: the empty shell (main.ts needs `view` before the engine exists). Step 2: wire everything to the engine. */
export function createUI(root: HTMLElement) {
  const sh = createShell(root);
  if (matchMedia('(pointer: coarse)').matches && ((navigator as { deviceMemory?: number }).deviceMemory ?? 99) <= 4) {
    document.documentElement.dataset.lowend = '';
  }
  return {
    view: sh.view,
    mount(engine: Engine, app: AppApi): Ctx {
      const store = createStore();
      const handlers = new Map<Cmd, ((arg?: unknown) => void)[]>();
      const a: DesignTarget = {
        set: (p) => engine.set(p), get: () => engine.get(),
        onReport: (cb) => engine.onReport(cb), drawFlat: (c, o) => engine.drawFlat(c, o), inkSize: () => engine.inkSize(),
        assets: () => app.currentAssets(), setAssets: (p) => app.restoreAssets({ ...app.currentAssets(), ...p }),
      };
      let target: DesignTarget | null = null;
      const ctx: Ctx = {
        engine, app, store,
        cmd: {
          on: (c, fn) => void handlers.set(c, [...(handlers.get(c) ?? []), fn]),
          emit: (c, arg) => (handlers.get(c) ?? []).forEach((fn) => fn(arg)),
        },
        slots: { topbar: sh.topbar, stage: sh.stage, overlay: sh.overlay, compareStrip: sh.compareStrip,
          panelHeader: sh.panelHeader, panels: sh.panels, aside: sh.aside },
        design: () => target ?? a,
        setTarget: (t) => void (target = t),
      };
      initViewport(sh.el);
      mountTopbar(ctx);
      mountTabs(ctx, sh);
      store.subscribe((s) => { sh.compareStrip.hidden = !s.compare; });
      for (const m of [mountStage, mountText, mountLogo, mountColours, mountLayout, mountChecks, mountGetFiles, mountMyDesigns, mountCompare, mountHistory]) m(ctx);
      return ctx;
    },
  };
}
