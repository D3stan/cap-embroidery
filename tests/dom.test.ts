// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { h } from '../src/ui/dom';
import { icon, ICON_NAMES } from '../src/ui/icons';

describe('h', () => {
  it('sets class, attributes, dataset and omits false/null', () => {
    const el = h('button', { class: 'a b', 'aria-pressed': false, hidden: true, title: null, dataset: { x: 1 } }, 'Go');
    expect(el.className).toBe('a b');
    expect(el.getAttribute('aria-pressed')).toBe('false');
    expect(el.hasAttribute('title')).toBe(false);
    expect(el.getAttribute('hidden')).toBe('');
    expect(el.dataset.x).toBe('1');
    expect(el.textContent).toBe('Go');
  });
  it('keeps false and true for aria-expanded / aria-selected', () => {
    const el = h('div', { 'aria-expanded': false, 'aria-selected': true });
    expect(el.getAttribute('aria-expanded')).toBe('false');
    expect(el.getAttribute('aria-selected')).toBe('true');
  });
  it('wires on* handlers and flattens/skips kids', () => {
    const fn = vi.fn();
    const el = h('div', { onclick: fn }, [h('span', null, 'a'), null, false, 'b', 3]);
    el.click();
    expect(fn).toHaveBeenCalledOnce();
    expect(el.textContent).toBe('ab3');
  });
});

describe('icons', () => {
  it('renders 24 viewBox svg at the requested size, hidden from AT', () => {
    expect(ICON_NAMES.length).toBeGreaterThan(20);
    const s = icon('undo', 20);
    expect(s).toContain('width="20"');
    expect(s).toContain('viewBox="0 0 24 24"');
    expect(s).toContain('aria-hidden="true"');
  });
});
