// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { mountUI } from '../src/ui/ui';
import { DEFAULTS } from '../src/state';
import type { AppApi, DesignState, Engine } from '../src/engine/types';

function setup(designs = [{ id: '1', name: 'x', savedAt: 0 }]) {
  document.body.innerHTML = '<div id="controls"></div><div id="credits"></div>';
  let state: DesignState = { ...DEFAULTS };
  const engine = {
    set: vi.fn((p: Partial<DesignState>) => { state = { ...state, ...p }; }),
    get: () => state,
    setLogo() {}, setCustomFont: async () => {}, setView: vi.fn(),
    onReport() {}, onError() {},
    exports: {},
  } as unknown as Engine;
  const app = {
    listDesigns: async () => designs, onDesignsChanged() {}, customFontName: () => null,
  } as unknown as AppApi;
  mountUI(document.getElementById('controls')!, engine, app);
  return { engine };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ui', () => {
  it('mounts and text/slider/colour controls call engine.set', () => {
    const { engine } = setup();
    const c = document.getElementById('controls')!;
    expect(c.querySelectorAll('input[type=range]').length).toBe(5);
    const t = c.querySelector('input[type=text]') as HTMLInputElement;
    t.value = 'Hi'; t.dispatchEvent(new Event('input'));
    expect(engine.set).toHaveBeenLastCalledWith({ text: 'Hi' });
    const r = c.querySelector('input[type=range]') as HTMLInputElement;
    r.value = '7'; r.dispatchEvent(new Event('input'));
    expect(engine.set).toHaveBeenLastCalledWith({ capH: 7 });
    const col = c.querySelector('input[type=color]') as HTMLInputElement;
    col.value = '#112233'; col.dispatchEvent(new Event('input'));
    expect(engine.set).toHaveBeenLastCalledWith({ capColor: '#112233' });
    expect(document.getElementById('credits')!.textContent).toContain('SIL OFL 1.1');
  });

  it('weight options follow the font', () => {
    const { engine } = setup();
    const [font, weight] = document.querySelectorAll('select');
    const opts = () => [...weight.options].map((o) => o.value).join(',');
    expect(opts()).toBe('400,700');
    font.value = 'montserrat'; font.dispatchEvent(new Event('change'));
    expect(engine.set).toHaveBeenLastCalledWith({ fontId: 'montserrat' });
    expect(opts()).toBe('400,500,600,700,800,900');
    font.value = 'pacifico'; font.dispatchEvent(new Event('change'));
    expect(opts()).toBe('400');
    weight.value = '400'; weight.dispatchEvent(new Event('change'));
    expect(engine.set).toHaveBeenLastCalledWith({ weight: 400 });
  });

  it('renders design names as text', async () => {
    setup([{ id: '1', name: '<img src=x onerror=alert(1)>', savedAt: 0 }]);
    await flush();
    const c = document.getElementById('controls')!;
    expect(c.querySelector('li img')).toBeNull();
    expect(c.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
