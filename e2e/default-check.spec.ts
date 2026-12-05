import { test, expect } from '@playwright/test';

test.setTimeout(90_000);

// The check runs on painted masks in a worker; unit tests with happy-dom can't prove the default design passes it.
test('default design has no FAIL findings', async ({ page }) => {
  await page.goto('/?next');
  await page.waitForFunction(() => (window as any).__capEngine, null, { timeout: 60_000 });
  const findings = await page.evaluate(() => new Promise<unknown[]>((res) => {
    const e = (window as any).__capEngine;
    let checking = true;
    e.onStatus((st: any) => { checking = st.checking; });
    // deliver() clears `checking` before it fires the report callbacks, so a report with checking=false is the settled one
    e.onReport((r: any) => { if (!checking) res(r.findings); });
  }));
  expect((findings as { level: string }[]).filter((f) => f.level === 'FAIL')).toEqual([]);
});
