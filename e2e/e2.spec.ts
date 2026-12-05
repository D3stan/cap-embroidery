import { test, expect, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

// The dev-only hooks (`window.__capEngine`, `window.__cap.draw`) do not exist in the production build that the
// shared webServer serves, so this spec runs its own Vite dev server (random port, one per worker).
let server: ViteDevServer, url = '';
test.beforeAll(async () => {
  server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'silent' });
  await server.listen();
  url = `http://localhost:${(server.httpServer!.address() as { port: number }).port}/`;
});
test.afterAll(async () => { await server.close(); });

const B = { capColor: '#c8102e', text: 'Cap B', textColor: '#00ff55', logoColor: '#00ff55' };

async function setup(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__capEngine && (window as any).__cap, null, { timeout: 60_000 });
  // pixel probes read the WebGL canvas in the same task as a render (no preserveDrawingBuffer)
  await page.evaluate(() => {
    const w = window as any;
    w.__snap = () => {
      w.__cap.draw();
      const src = w.__cap.renderer.domElement as HTMLCanvasElement;
      const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(src, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    };
    // pixels strongly green (B's thread colour) inside a fraction rect of the canvas
    w.__green = (im: ImageData, x0: number, y0: number, x1: number, y1: number) => {
      let n = 0;
      for (let y = Math.floor(y0 * im.height); y < y1 * im.height; y++)
        for (let x = Math.floor(x0 * im.width); x < x1 * im.width; x++) {
          const i = (y * im.width + x) * 4, d = im.data;
          if (d[i + 3]! > 200 && d[i + 1]! > 120 && d[i + 1]! > d[i]! * 1.8 && d[i + 1]! > d[i + 2]! * 1.8) n++;
        }
      return n;
    };
    // B's cap colour (red): the wipe must cut ONE full-size cap at the divider, not squeeze a cap into each half
    w.__red = (im: ImageData, x0: number, x1: number) => {
      let n = 0;
      for (let y = 0; y < im.height; y++)
        for (let x = Math.floor(x0 * im.width); x < x1 * im.width; x++) {
          const i = (y * im.width + x) * 4, d = im.data;
          if (d[i + 3]! > 200 && d[i]! > 120 && d[i]! > d[i + 1]! * 2.5 && d[i]! > d[i + 2]! * 2) n++;
        }
      return n;
    };
    w.__diff = (a: ImageData, b: ImageData) => {
      let n = 0;
      for (let i = 0; i < a.data.length; i += 4)
        if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 1]! - b.data[i + 1]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 24) n++;
      return n;
    };
  });
  await page.evaluate(async (b) => {
    const e = (window as any).__capEngine;
    e.setView('front');
    await e.compare.start({ state: { ...e.get(), ...b }, logo: null, font: null });
  }, B);
  // let both slots lay out, paint and push their decals
  await page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
  return errors;
}
const mode = (page: Page, m: string, extra = '') =>
  page.evaluate(`(() => { const c = window.__capEngine.compare; c.setMode('${m}'); ${extra}; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);

test('wipe: A left of the divider, B right', async ({ page }, info) => {
  const errors = await setup(page);
  await mode(page, 'wipe', 'c.setSplit(0.5)');
  const [l, r] = await page.evaluate(() => {
    const w = window as any, im = w.__snap();
    return [w.__green(im, 0, 0, 0.5, 1), w.__green(im, 0.5, 0, 1, 1)];
  });
  expect(l).toBe(0);
  expect(r).toBeGreaterThan(50);
  const edge = await page.evaluate(() => (window as any).__red((window as any).__snap(), 0.5, 0.52));
  expect(edge).toBeGreaterThan(20); // the cap is cut at the divider
  await mode(page, 'wipe', 'c.setSplit(1)');
  expect(await page.evaluate(() => (window as any).__green((window as any).__snap(), 0, 0, 1, 1))).toBe(0); // B fully wiped away
  await mode(page, 'wipe', 'c.setSplit(0.5)');
  await page.screenshot({ path: `shots/e2-wipe-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('side by side: B only in its own half', async ({ page }, info) => {
  const errors = await setup(page);
  await mode(page, 'side');
  const [a, b] = await page.evaluate(() => {
    const w = window as any, im = w.__snap(), tall = im.height > im.width; // portrait: A above B
    return tall ? [w.__green(im, 0, 0, 1, 0.5), w.__green(im, 0, 0.5, 1, 1)] : [w.__green(im, 0, 0, 0.5, 1), w.__green(im, 0.5, 0, 1, 1)];
  });
  expect(a).toBe(0);
  expect(b).toBeGreaterThan(50);
  await page.screenshot({ path: `shots/e2-side-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('ghost: B shows over A at 0.1 / 0.5 / 0.9, stable, no z-fight, monotonic', async ({ page }, info) => {
  const errors = await setup(page);
  // baseline = B invisible (ghost 0): every opacity must differ from it, and more opacity = more change
  await mode(page, 'ghost', 'c.setGhost(0)');
  await page.evaluate(() => { (window as any).__base = (window as any).__snap(); });
  const diffs: number[] = [];
  for (const o of [0.1, 0.5, 0.9]) {
    await mode(page, 'ghost', `c.setGhost(${o})`);
    const [d, stable] = await page.evaluate(() => {
      const w = window as any, a = w.__snap(), b = w.__snap();
      return [w.__diff(w.__base, a), w.__diff(a, b)];
    });
    expect(stable, `ghost ${o} must not flicker between identical frames`).toBe(0);
    diffs.push(d!);
    await page.screenshot({ path: `shots/e2-ghost-${String(o).replace('.', '')}-${info.project.name}.png` });
  }
  expect(diffs[0]).toBeGreaterThan(20);
  expect(diffs[1]).toBeGreaterThanOrEqual(diffs[0]!);
  expect(diffs[2]).toBeGreaterThanOrEqual(diffs[1]!);
  expect(errors).toEqual([]);
});

test('screenshot renders A alone and matches single mode; frame timings', async ({ page }) => {
  const errors = await setup(page);
  const sig = (p: Page) => p.evaluate(async () => {
    const buf = await (await (window as any).__capEngine.exports.mockup()).arrayBuffer();
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
  });
  const ms = (p: Page) => p.evaluate(() => {
    const w = window as any, gl = w.__cap.renderer.getContext(), px = new Uint8Array(4);
    const t = performance.now();
    for (let i = 0; i < 20; i++) { w.__cap.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - t) / 20;
  });
  const t: Record<string, number> = {};
  await mode(page, 'wipe');
  const inCompare = await sig(page);
  t.wipe = await ms(page);
  await mode(page, 'side'); t.side = await ms(page);
  await mode(page, 'ghost'); t.ghost = await ms(page);
  await page.evaluate(() => (window as any).__capEngine.compare.stop());
  await page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
  t.off = await ms(page);
  expect(await sig(page)).toBe(inCompare);
  const line = `draw ms (SwiftShader, indicative): ${JSON.stringify(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, +v.toFixed(1)])))}`;
  console.log(line);
  test.info().annotations.push({ type: 'timings', description: line });
  expect(errors).toEqual([]);
});
