import type { Store, UiState } from './types';

export const INITIAL_UI: UiState = {
  tool: 'text', detent: 'compact', stage: '3d', kb: false,
  scene: 'loading', checking: false, fails: 0, notes: 0, canUndo: false, canRedo: false, compare: null,
};

export function createStore(init: Partial<UiState> = {}): Store {
  let s: UiState = { ...INITIAL_UI, ...init };
  const subs = new Set<(s: UiState, prev: UiState) => void>();
  return {
    get: () => s,
    set(p) {
      const changed = (Object.keys(p) as (keyof UiState)[]).some((k) => !Object.is(p[k], s[k]));
      if (!changed) return;
      const prev = s;
      s = { ...s, ...p };
      for (const fn of [...subs]) fn(s, prev);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}
