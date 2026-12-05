import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

// Design centre height in model WORLD mm for public/models/cap.glb and its node transforms (three.js y).
// Valid only for this GLB; a re-exported model needs a new value.
export const DESIGN_Y = 55.18;

const PHI_STEP = 2.5, PHI_MAX = 70;

export interface Meridian { pts: Vector3[]; s: number[]; dir: Vector3; ax: Vector3; B: Vector3 }

// Cap-frame model. The machine stitches by distance around the crown (u) and distance up from the
// brim seam (v). Each meridian is the crown cut by a plane through the crown axis, sampled from the seam upward.
// worldPos: xyz triples already in world space; axis: crown axis in world space.
export function buildMeridians(worldPos: Float32Array, index: ArrayLike<number> | null, axis: Vector3): Meridian[] {
  const cnt = worldPos.length / 3;
  const V: Vector3[] = [];
  for (let i = 0; i < cnt; i++) V.push(new Vector3(worldPos[3 * i]!, worldPos[3 * i + 1]!, worldPos[3 * i + 2]!));
  const ax = axis.clone().normalize();
  let B = V[0]!;
  for (const v of V) if (v.dot(ax) > B.dot(ax)) B = v; // the button
  const side = new Vector3().crossVectors(ax, new Vector3(0, 0, 1)).normalize();
  const fwd = new Vector3().crossVectors(side, ax);
  const n = index ? index.length : cnt, at = (k: number) => (index ? index[k]! : k);
  const out: Meridian[] = [];
  for (let a = -PHI_MAX; a <= PHI_MAX + 1e-6; a += PHI_STEP) {
    const phi = (a * Math.PI) / 180;
    const dir = fwd.clone().multiplyScalar(Math.cos(phi)).addScaledVector(side, Math.sin(phi));
    const nrm = new Vector3().crossVectors(ax, dir), off = nrm.dot(B);
    type Pt = { q: Vector3; h: number; r: number };
    const seg: Pt[][] = []; // the cut: one segment per crossed triangle
    for (let k = 0; k < n; k += 3) {
      const t = [V[at(k)]!, V[at(k + 1)]!, V[at(k + 2)]!], sd = t.map((q) => nrm.dot(q) - off), hits: Vector3[] = [];
      for (let e = 0; e < 3; e++) {
        const a0 = sd[e]!, a1 = sd[(e + 1) % 3]!;
        if (a0 > 0 !== a1 > 0) hits.push(t[e]!.clone().lerp(t[(e + 1) % 3]!, a0 / (a0 - a1)));
      }
      if (hits.length === 2) seg.push(hits.map((q) => { const d = q.clone().sub(B); return { q, h: d.dot(ax), r: d.dot(dir) }; }));
    }
    // outer envelope: at each height (0.5 mm), the outermost point of any segment (the shell has an inner layer too)
    const best = new Map<number, { r: number; q: Vector3 }>();
    for (const [p0, p1] of seg as [Pt, Pt][]) {
      if (p0.r <= 0 && p1.r <= 0) continue;
      const lo = Math.ceil(Math.min(p0.h, p1.h) * 2), hi = Math.floor(Math.max(p0.h, p1.h) * 2);
      for (let h = lo; h <= hi; h++) {
        const f = (h / 2 - p0.h) / (p1.h - p0.h || 1), r = p0.r + f * (p1.r - p0.r), cur = best.get(h);
        if (r > 0 && (!cur || r > cur.r)) best.set(h, { r, q: p0.q.clone().lerp(p1.q, f) });
      }
    }
    const pts = [...best.keys()].sort((x, y) => x - y).map((h) => best.get(h)!.q), s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!));
    out.push({ pts, s, dir, ax, B });
  }
  // the mesh's lower edge is jagged, so where each meridian 'starts' jitters by up to ~1 mm.
  // A real seam is smooth: shift each meridian so its height at the design band follows a smoothed curve across phi.
  const D = 32, h = out.map((m) => along(m, D).sub(B).dot(ax));
  let sm = h;
  for (let pass = 0; pass < 3; pass++) {
    const prev = sm;
    sm = prev.map((v, i) => (prev[Math.max(i - 1, 0)]! + 2 * v + prev[Math.min(i + 1, prev.length - 1)]!) / 4);
  }
  out.forEach((m, i) => {
    const slope = along(m, D + 1).sub(B).dot(ax) - h[i]!;
    if (slope > 0.05) m.s = m.s.map((v) => v + (h[i]! - sm[i]!) / slope);
  });
  return out;
}

// point d mm up the meridian from the seam
export function along({ pts, s }: Pick<Meridian, 'pts' | 's'>, d: number): Vector3 {
  let lo = 0, hi = s.length - 1;
  d = Math.min(Math.max(d, 0), s[hi]!);
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid]! <= d) lo = mid; else hi = mid; }
  return pts[lo]!.clone().lerp(pts[hi]!, (d - s[lo]!) / (s[hi]! - s[lo]! || 1));
}

// Decal mesh W x H mm, centred where the middle meridian reaches DESIGN_Y + yoff. placementMM = d0 (mm up from the seam).
export function decalGeometry(mer: Meridian[], W: number, H: number, yoff: number): { geo: BufferGeometry; placementMM: number } | null {
  if (!mer.length) return null;
  const c = (mer.length - 1) / 2, mid = mer[c]!, y = DESIGN_Y + yoff;
  let d0: number | null = null; // design centre: where the middle meridian reaches the chosen height
  for (let i = 1; i < mid.pts.length && d0 === null; i++) {
    const a = mid.pts[i - 1]!.y, b = mid.pts[i]!.y;
    if (a <= y && b > y) d0 = mid.s[i - 1]! + ((y - a) / (b - a)) * (mid.s[i]! - mid.s[i - 1]!);
  }
  if (d0 === null) return null;
  const nu = Math.max(2, Math.ceil(W) + 1), nv = Math.max(2, Math.ceil(H) + 1), P: number[] = [], UV: number[] = [], I: number[] = [];
  for (let j = 0; j < nv; j++) {
    const t = j / (nv - 1), ring = mer.map((m) => along(m, d0! + (t - 0.5) * H)), Ls = [0];
    for (let k = 1; k < ring.length; k++) Ls.push(Ls[k - 1]! + ring[k]!.distanceTo(ring[k - 1]!));
    for (let i = 0; i < nu; i++) {
      const s = i / (nu - 1), u = Ls[c]! + (s - 0.5) * W; // arc length around the crown is kept
      let k = 0;
      while (k < Ls.length - 2 && Ls[k + 1]! < u) k++;
      const f = (u - Ls[k]!) / (Ls[k + 1]! - Ls[k]! || 1);
      const q = ring[k]!.clone().lerp(ring[k + 1]!, f).addScaledVector(mer[k]!.dir.clone().lerp(mer[k + 1]!.dir, f), 0.3); // 0.3 mm proud of the fabric
      P.push(q.x, q.y, q.z); UV.push(s, t);
    }
  }
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const a = j * nu + i; I.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(UV, 2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return { geo, placementMM: d0 };
}
