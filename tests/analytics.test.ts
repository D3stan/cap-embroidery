import { describe, expect, it } from 'vitest';
import { initAnalytics } from '../src/analytics';

function fakeDoc() {
  const added: any[] = [];
  const doc = {
    createElement: () => ({ attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; } }),
    head: { appendChild: (e: any) => added.push(e) },
  } as unknown as Document;
  return { doc, added };
}

describe('analytics gate', () => {
  it('injects beacon on prod host with token', () => {
    const { doc, added } = fakeDoc();
    expect(initAnalytics('tok', 'cap.0xpuddu.com', doc)).toBe(true);
    expect(added[0].src).toBe('https://static.cloudflareinsights.com/beacon.min.js');
    expect(added[0].defer).toBe(true);
    expect(added[0].attrs['data-cf-beacon']).toBe('{"token":"tok"}');
  });
  it.each([
    ['tok', 'localhost'],
    ['tok', 'user.github.io'],
    ['', 'cap.0xpuddu.com'],
    [undefined, 'cap.0xpuddu.com'],
  ])('does nothing for token=%s host=%s', (token, host) => {
    const { doc, added } = fakeDoc();
    expect(initAnalytics(token, host, doc)).toBe(false);
    expect(added).toHaveLength(0);
  });
});
