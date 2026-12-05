import './table.css';
import type { CheckReport, DesignState } from '../../engine/types';
import { h } from '../dom';
import { cardsFor } from '../fixes';
import { icon } from '../icons';

type Side = 'a' | 'b';
const rep: Record<Side, { r: CheckReport | null; state: () => DesignState } | null> = { a: null, b: null };
const subs: (() => void)[] = [];

/** Compare feeds each side's latest report here; the Check panel and the desktop aside render `compareTable()`. */
export function feed(side: Side, r: CheckReport | null, state: () => DesignState): void {
  rep[side] = { r, state };
  subs.forEach((cb) => cb());
}
export const clearSide = (side: Side): void => { rep[side] = null; subs.forEach((cb) => cb()); };
export const onTable = (cb: () => void): void => void subs.push(cb);
export const failCount = (side: Side): number | null => {
  const s = rep[side];
  return s?.r ? s.r.findings.filter((f) => f.level === 'FAIL').length : null;
};

const cell = (kind: 'ok' | 'bad' | null, text: string, best: boolean): HTMLElement => {
  const ic = h('span', { class: 'cmptbl__i', 'data-kind': kind, 'aria-hidden': 'true' });
  if (kind) ic.innerHTML = icon(kind === 'ok' ? 'ok' : 'x', 16);
  return h('td', { class: 'cmptbl__c', 'data-best': best }, kind && ic, text, best && h('span', { class: 'sr-only' }, ' (better)'));
};

/** A vs B (04-ui §3.15): Overall, Size, one row per check failing on either side; the better cell is bold. */
export function compareTable(): HTMLElement {
  const rows: HTMLElement[] = [];
  const row = (label: string, a: HTMLElement, b: HTMLElement) => rows.push(h('tr', null, h('th', { scope: 'row' }, label), a, b));
  const [A, B] = [rep.a?.r ?? null, rep.b?.r ?? null];
  const wait = () => cell(null, 'Checking…', false);
  const nA = failCount('a'), nB = failCount('b');
  const overall = (n: number | null, other: number | null) => n === null ? wait() : cell(n ? 'bad' : 'ok', n ? `${n} to fix` : 'Ready', other !== null && n < other);
  row('Overall', overall(nA, nB), overall(nB, nA));
  const size = (r: CheckReport | null) => r ? cell(null, `${+r.inkW.toFixed(1)} × ${+r.inkH.toFixed(1)} mm`, false) : wait();
  row('Size', size(A), size(B));
  const fails = (s: Side) => new Map((rep[s]?.r ? cardsFor(rep[s]!.r!.findings, 'FAIL', rep[s]!.state(), rep[s]!.r!) : []).map((c) => [c.finding.code, c.info.title]));
  const fa = fails('a'), fb = fails('b');
  for (const [code, title] of new Map([...fa, ...fb])) {
    const [x, y] = [fa.has(code), fb.has(code)];
    const c = (bad: boolean, r: CheckReport | null, best: boolean) => r ? cell(bad ? 'bad' : 'ok', bad ? 'Fails' : 'OK', best) : wait();
    row(title, c(x, A, !x && y), c(y, B, !y && x));
  }
  return h('table', { class: 'cmptbl' },
    h('caption', { class: 'sr-only' }, 'Embroidery check, A compared with B'),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Check')), h('th', { scope: 'col' }, 'A'), h('th', { scope: 'col' }, 'B'))),
    h('tbody', null, rows));
}
