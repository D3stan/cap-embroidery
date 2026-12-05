import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { Mesh, PropertyBinding, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildMeridians, decalGeometry, DESIGN_Y, type Meridian } from '../src/engine/wrap';

// d0 from the ORIGINAL algorithm (configurator/index.html buildMeridians + placeDecal, copied verbatim into a Node
// script and run on the uncompressed CAP_GLB decode, since no browser is available): yoff 0 / 10 / -10.
const ORIGINAL_D0 = { 0: 32.44260555768879, 10: 43.994093523802995, '-10': 21.241269259120802 };

let mer: Meridian[];

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const buf = readFileSync(process.env.CAP_GLB_PATH ?? 'public/models/cap.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  const crown = gltf.scene.getObjectByName(PropertyBinding.sanitizeNodeName('baseballCap.003')) as Mesh;
  expect(crown, 'crown node baseballCap.003').toBeTruthy();
  const g = crown.geometry, pos = g.attributes.position!;
  const world = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) new Vector3().fromBufferAttribute(pos, i).applyMatrix4(crown.matrixWorld).toArray(world, 3 * i);
  const axis = new Vector3(0, 1, 0).transformDirection(crown.matrixWorld);
  mer = buildMeridians(world, g.index ? Array.from(g.index.array) : null, axis);
}, 60_000);

test('57 meridians', () => {
  expect(mer.length).toBe(57);
});

test('decal 90x30: finite, centred on DESIGN_Y, placementMM matches the original', () => {
  const r = decalGeometry(mer, 90, 30, 0)!;
  expect(r).toBeTruthy();
  const p = r.geo.attributes.position!;
  for (let i = 0; i < p.array.length; i++) expect(Number.isFinite(p.array[i]!)).toBe(true);
  const nu = 91, nv = 31, c = (nv >> 1) * nu + (nu >> 1);
  expect(Math.abs(p.getY(c) - DESIGN_Y)).toBeLessThan(2);
  console.log('placementMM yoff 0:', r.placementMM, 'original:', ORIGINAL_D0[0]);
  expect(Math.abs(r.placementMM - ORIGINAL_D0[0])).toBeLessThan(1);
  for (const yoff of [10, -10] as const) {
    const o = decalGeometry(mer, 90, 30, yoff)!;
    console.log(`placementMM yoff ${yoff}:`, o.placementMM, 'original:', ORIGINAL_D0[yoff]);
    expect(Math.abs(o.placementMM - ORIGINAL_D0[yoff])).toBeLessThan(1);
  }
});
