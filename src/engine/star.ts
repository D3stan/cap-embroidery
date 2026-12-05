import type { PathCmd } from './types';

/**
 * 5-point star filling the unit box (y down): one closed contour, no self-overlap.
 * Inner corners are rounded with a quadratic through the vertex.
 */
export function starPath(innerRatio = 0.45, round = 0.15): PathCmd[] {
  const raw: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? innerRatio : 1, a = -Math.PI / 2 + (i * Math.PI) / 5;
    raw.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  // bounds of the sharp star: x in [-cos18, cos18], y in [-1, cos36]
  const x1 = Math.cos(Math.PI / 10), y1 = Math.cos(Math.PI / 5);
  const P = raw.map(([x, y]): [number, number] => [(x + x1) / (2 * x1), (y + 1) / (y1 + 1)]);
  const mix = (a: [number, number], b: [number, number]) => ({ x: a[0] + (b[0] - a[0]) * round, y: a[1] + (b[1] - a[1]) * round });
  const cmds: PathCmd[] = [];
  P.forEach((p, i) => {
    if (i % 2) {
      const s = mix(p, P[i - 1]!), e = mix(p, P[(i + 1) % 10]!);
      cmds.push({ type: 'L', ...s }, { type: 'Q', x1: p[0], y1: p[1], ...e });
    } else cmds.push({ type: i ? 'L' : 'M', x: p[0], y: p[1] });
  });
  cmds.push({ type: 'Z' });
  return cmds;
}
