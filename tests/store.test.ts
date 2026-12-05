import { describe, expect, it, vi } from 'vitest';
import { createStore, INITIAL_UI } from '../src/ui/store';

describe('ui store', () => {
  it('starts from defaults, merged with init', () => {
    expect(createStore().get()).toEqual(INITIAL_UI);
    expect(createStore({ tool: 'check' }).get().tool).toBe('check');
  });
  it('set merges a patch and notifies with prev', () => {
    const s = createStore();
    const fn = vi.fn();
    s.subscribe(fn);
    s.set({ fails: 2 });
    expect(s.get().fails).toBe(2);
    expect(fn).toHaveBeenCalledOnce();
    expect(fn.mock.calls[0][1].fails).toBe(0);
  });
  it('does not notify when nothing changed', () => {
    const s = createStore();
    const fn = vi.fn();
    s.subscribe(fn);
    s.set({ tool: 'text' });
    s.set({});
    expect(fn).not.toHaveBeenCalled();
  });
  it('unsubscribe stops notifications; unsubscribing during notify is safe', () => {
    const s = createStore();
    const a = vi.fn();
    const off = s.subscribe(a);
    const b = vi.fn(() => off());
    s.subscribe(b);
    s.set({ kb: true });
    s.set({ kb: false });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});
