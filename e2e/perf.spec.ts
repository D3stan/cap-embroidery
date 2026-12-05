import { gzipSync } from 'node:zlib';
import { test, expect } from '@playwright/test';

// Budgets (04-ui §6, 03-ux §11): entry JS <= 110 KB gz, three.js lazy; mid-range Android on Fast 4G / 4x CPU:
// shell < 1 s, 3D < 4 s, check < 1 s after an edit. Only the deterministic ones fail the test; timings are logged
// (SwiftShader and a loaded machine make them an upper bound, not a gate).
test.setTimeout(240_000);

test('performance: entry JS under budget, three.js lazy; timings under 4x CPU and Fast 4G', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-light', 'Chromium CDP throttling, one project is enough');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });

  // marks in the page's own clock (same origin as Resource Timing): first shell node, first canvas
  await page.addInitScript(() => {
    const w = window as unknown as { __marks: Record<string, number> };
    w.__marks = {};
    (w as unknown as { __long: number[][] }).__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (w as unknown as { __long: number[][] }).__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
    new MutationObserver(() => {
      if (!w.__marks.shell && document.querySelector('.shell')) w.__marks.shell = performance.now();
      if (!w.__marks.canvas && document.querySelector('#view canvas')) w.__marks.canvas = performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  await expect(page.locator('#view canvas')).toBeVisible({ timeout: 120_000 });
  const { shell, canvas, fcp, res } = await page.evaluate(() => {
    const m = (window as unknown as { __marks: Record<string, number> }).__marks;
    const res = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => /\.js(\?|$)/.test(e.name)).map((e) => ({ url: e.name.split('/').pop()!, start: e.startTime, end: e.responseEnd }));
    return { shell: m.shell!, canvas: m.canvas!, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1, res };
  });
  const js = [];
  for (const r of res) js.push({ ...r, gz: gzipSync(await (await page.request.get(`/assets/${r.url}`)).body()).length / 1024 });

  const tap = await page.evaluate(async () => {
    const t = performance.now(); // first input responds: a tab switch commits within a couple of frames
    document.querySelector<HTMLElement>('#tab-colours')!.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t;
  });
  // check latency after an edit (first onReport call replays the last report)
  const check = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const e = (window as unknown as { __capEngine: { set(p: object): void; onReport(cb: () => void): void } }).__capEngine;
        let replay = true;
        const t = performance.now();
        setTimeout(() => resolve(-1), 60_000);
        e.onReport(() => { if (replay) return; resolve(performance.now() - t); });
        replay = false;
        e.set({ text: 'Perf' });
      }),
  );

  console.log('long tasks [start, ms]:', JSON.stringify(await page.evaluate(() => (window as unknown as { __long: number[][] }).__long)));
  const kb = (l: { gz: number }[]) => l.reduce((a, j) => a + j.gz, 0);
  const before = js.filter((j) => j.end <= shell);
  console.log('JS (gz KB, request start -> end ms):', js.map((j) => `${j.url} ${j.gz.toFixed(1)} ${Math.round(j.start)}->${Math.round(j.end)}`).join(' | '));
  console.log(`FCP ${Math.round(fcp)} ms | shell in DOM ${Math.round(shell)} ms | 3D canvas ${Math.round(canvas)} ms | tab tap -> 2 frames ${Math.round(tap)} ms | check after edit ${Math.round(check)} ms`);
  console.log(`JS gz: arrived before the shell ${kb(before).toFixed(1)} KB, total ${kb(js).toFixed(1)} KB`);

  const scene = js.find((j) => /^scene-/.test(j.url));
  expect(scene, 'three.js is its own chunk').toBeTruthy();
  expect(scene!.start, 'three.js chunk is requested after the shell is in the DOM').toBeGreaterThanOrEqual(shell - 50); // the observer fires a tick after the DOM write
  const entry = js.filter((j) => /^(main|ui)-/.test(j.url)).reduce((a, j) => a + j.gz, 0);
  expect(entry, 'entry JS (main + ui) gz KB').toBeLessThanOrEqual(110);
});
