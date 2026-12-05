import { announce } from './announce';
import type { Assets, Ctx, DesignState, DesignTarget } from './types';

const CAP = 50;
const BURST_MS = 1000;

interface Snap { state: DesignState; assets: Assets }
export type Side = 'a' | 'b';

/** Undo/redo stacks for one side. Pure data, no DOM. */
export function createStack(cap = CAP, now: () => number = Date.now) {
  let undo: Snap[] = [], redo: Snap[] = [];
  let lastKey = '', lastAt = 0;
  return {
    /** `before` is the snapshot taken before a change. Same `key` within 1 s is one step (slider drag, typing burst). */
    record(before: Snap, key: string) {
      const t = now(), merge = key !== '' && key === lastKey && t - lastAt < BURST_MS && undo.length > 0;
      lastKey = key; lastAt = t;
      if (merge) return;
      undo.push(before);
      if (undo.length > cap) undo.shift();
      redo = [];
    },
    undo(cur: Snap): Snap | undefined {
      const s = undo.pop();
      if (s) redo.push(cur);
      lastKey = '';
      return s;
    },
    redo(cur: Snap): Snap | undefined {
      const s = redo.pop();
      if (s) undo.push(cur);
      lastKey = '';
      return s;
    },
    clear() { undo = []; redo = []; lastKey = ''; },
    canUndo: () => undo.length > 0,
    canRedo: () => redo.length > 0,
  };
}

type Stack = ReturnType<typeof createStack>;
const stacks: Record<Side, Stack> = { a: createStack(), b: createStack() };

/** One history per compared side; U15 uses this to clear or inspect B. */
export const history = { forSide: (s: Side): Stack => stacks[s] };

const textLike = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  if (!e) return false;
  if (e.isContentEditable || e.tagName === 'TEXTAREA') return true;
  return e.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((e as HTMLInputElement).type);
};

let offKey: (() => void) | undefined;

export function mount(ctx: Ctx): void {
  const { store } = ctx;
  const current = ctx.design.bind(ctx); // A, or B while comparing
  const side = (): Side => (store.get().compare?.editing === 'b' ? 'b' : 'a');
  const snap = (t: DesignTarget): Snap => ({ state: t.get(), assets: t.assets() });
  const sync = () => store.set({ canUndo: stacks[side()].canUndo(), canRedo: stacks[side()].canRedo() });

  // Tools call ctx.design().set / setAssets; record the state from before each call.
  const wrapped = new WeakMap<DesignTarget, DesignTarget>();
  const wrap = (t: DesignTarget): DesignTarget => {
    let w = wrapped.get(t);
    if (!w) {
      w = {
        ...t,
        set: (p) => {
          stacks[side()].record(snap(t), Object.keys(p).sort().join());
          t.set(p);
          sync();
        },
        setAssets: (p) => {
          stacks[side()].record(snap(t), '');
          const r = t.setAssets(p);
          sync();
          return r;
        },
      };
      wrapped.set(t, w);
    }
    return w;
  };
  ctx.design = () => wrap(current());

  let busy = false;
  const apply = async (dir: 'undo' | 'redo') => {
    if (busy) return;
    const t = current(), s = stacks[side()][dir](snap(t));
    if (!s) return;
    busy = true;
    try {
      const cur = t.assets();
      if (s.assets.logo !== cur.logo || s.assets.font !== cur.font) await t.setAssets(s.assets);
      t.set(s.state);
    } finally { busy = false; sync(); }
    announce(dir === 'undo' ? 'Undone' : 'Redone');
  };

  ctx.cmd.on('undo', () => void apply('undo'));
  ctx.cmd.on('redo', () => void apply('redo'));
  offKey?.(); // mounted again (tests): drop the old listener
  const onKey = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'z' || textLike(e.target)) return;
    e.preventDefault();
    ctx.cmd.emit(e.shiftKey ? 'redo' : 'undo');
  };
  addEventListener('keydown', onKey);
  offKey = () => removeEventListener('keydown', onKey);
  store.subscribe((s) => {
    if (!s.compare) stacks.b.clear(); // B is gone
    sync();
  });
  sync();
  if (import.meta.env.VITE_DEV_PAGES) (window as unknown as { __ctx: Ctx }).__ctx = ctx; // e2e only
}
