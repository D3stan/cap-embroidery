import {
  BufferGeometry, CanvasTexture, DirectionalLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping,
  PMREMGenerator, Color, PerspectiveCamera, PropertyBinding, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, Box3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ViewName } from './types';
import { clamp01, ghostMat, sideRects, sideZoom, wipeRects, type CompareMode, type Rect } from './slot';
import { buildMeridians, DESIGN_Y, type Meridian } from './wrap';

/** What one design needs from the scene; the primary slot and every compare slot have this. */
export interface SlotScene {
  setDecal(geo: BufferGeometry | null, color: HTMLCanvasElement, bump: HTMLCanvasElement): void;
  markTexturesDirty(): void;
  setCapColor(hex: string): void;
  /** Built once, on first call (about 1 s). */
  meridians(): Meridian[];
  maxTextureSize: number;
}

export interface SceneApi extends SlotScene {
  /** Compare slot B (own decal mesh and material). */
  addSlot(): SlotScene & { dispose(): void };
  /** null = single design: one pass, exactly as without compare. */
  setCompare(c: { mode: CompareMode; split: number; ghost: number } | null): void;
  /** yoff only matters for 'close' (the camera aims at the design centre). */
  setView(v: ViewName, yoff?: number): void;
  screenshot(): Promise<Blob>;
}

export const MOCKUP_BG = '#E4E2DC';
const CREDIT = 'Cap model: Baseball Cap by Scott VanArsdale, CC BY 4.0';
const VIEWS: Record<ViewName, [number, number, number]> = {
  front: [0, 0.15, 1], left: [-0.75, 0.55, 0.85], right: [0.75, 0.55, 0.85], close: [0, 0.08, 1],
};

/** Rejects with a readable message when WebGL or the model is unavailable. `onMessage` reports context loss/restore. */
export async function initScene(
  el: HTMLElement,
  onMessage: (msg: string) => void = () => {},
  onContext: (lost: boolean) => void = () => {},
): Promise<SceneApi> {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true }); // transparent: the stage colour comes from CSS
  } catch {
    throw new Error('3D preview needs WebGL');
  }
  const maxDpr = matchMedia('(pointer:coarse)').matches ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(devicePixelRatio, maxDpr));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.9; // keeps thread colours true
  el.prepend(renderer.domElement);

  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const sun = new DirectionalLight(0xffffff, 1.3);
  sun.position.set(-300, 400, 350);
  scene.add(sun);
  const camera = new PerspectiveCamera(32, 1, 1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 90;
  controls.maxDistance = 900;

  const capMat = new MeshPhysicalMaterial({ color: 0x1d1d1f, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, sheenColor: 0x2e2e2e });
  interface Slot { mat: MeshStandardMaterial; mesh: Mesh | null; cap: Color; sizeOf: WeakMap<HTMLCanvasElement, string> }
  const newSlot = (): Slot => ({
    mat: new MeshStandardMaterial({
      transparent: true, alphaTest: 0.35, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    }),
    mesh: null, cap: new Color(0x1d1d1f), sizeOf: new WeakMap(),
  });
  const slots: Slot[] = [newSlot()];
  let cmp: { mode: CompareMode; split: number; ghost: number } | null = null;

  let gltfScene;
  try {
    const url = import.meta.env.BASE_URL + 'models/cap.glb';
    gltfScene = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene;
  } catch (e) {
    throw new Error('Could not load the cap model: ' + (e instanceof Error ? e.message : String(e)));
  }
  // GLTFLoader sanitizes names (strips '.'), so the crown is 'baseballCap003' at runtime
  const crown = gltfScene.getObjectByName(PropertyBinding.sanitizeNodeName('baseballCap.003')) as Mesh | undefined;
  if (!crown?.isMesh) throw new Error('Could not load the cap model: crown mesh "baseballCap.003" not found');
  gltfScene.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).material = capMat; });
  scene.add(gltfScene);
  gltfScene.updateMatrixWorld(true);
  const center = new Box3().setFromObject(gltfScene).getCenter(new Vector3());

  // frame on demand: controls 'change' (and damping, which keeps firing it) schedules one render
  let queued = false;
  const size = new Vector2();
  const showOnly = (s: Slot | null) => { for (const o of slots) if (o.mesh) o.mesh.visible = !s || o === s; };
  /** `r` scissors; `viewport` also maps the whole view into r (side by side). Wipe keeps the full viewport. */
  const pass = (s: Slot | null, r?: Rect, viewport = false) => {
    showOnly(s);
    capMat.color.copy((s ?? slots[0]!).cap);
    if (r) { if (viewport) renderer.setViewport(r.x, r.y, r.w, r.h); renderer.setScissor(r.x, r.y, r.w, r.h); }
    renderer.render(scene, camera);
  };
  /** One pass without compare (or while only A exists); two scissored passes in wipe/side; ghost is one pass. */
  const draw = () => {
    const B = slots[1];
    if (!cmp || !B) { pass(slots[0]!); return; }
    const { x: w, y: h } = renderer.getSize(size);
    // ghost keeps A's cap colour: B contributes only its decal
    if (cmp.mode === 'ghost') { const a = ghostMat(cmp.ghost); B.mat.opacity = a.opacity; B.mat.alphaTest = a.alphaTest; showOnly(null); capMat.color.copy(slots[0]!.cap); renderer.render(scene, camera); return; }
    B.mat.opacity = 1; B.mat.alphaTest = 0.35;
    const rects = cmp.mode === 'wipe' ? wipeRects(w, h, cmp.split, renderer.getPixelRatio()) : sideRects(w, h);
    const aspect = camera.aspect;
    renderer.setScissorTest(true);
    rects.forEach((r, i) => {
      if (r.w <= 0 || r.h <= 0) return;
      if (cmp!.mode === 'side') { camera.aspect = r.w / r.h; camera.zoom = sideZoom(r, w, h); camera.updateProjectionMatrix(); }
      pass(slots[i]!, r, cmp!.mode === 'side');
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    camera.aspect = aspect; camera.zoom = 1; camera.updateProjectionMatrix();
    showOnly(null);
  };
  const frame = () => {
    queued = false;
    if (document.hidden) return;
    controls.update(); // fires 'change' while damping, which queues the next frame
    draw();
  };
  const requestRender = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  controls.addEventListener('change', requestRender);
  document.addEventListener('visibilitychange', requestRender);

  const resize = () => {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  };
  new ResizeObserver(resize).observe(el);
  resize();

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onMessage('3D preview lost its graphics context; trying to recover');
    onContext(true);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    onMessage('3D preview recovered');
    onContext(false);
    markTexturesDirty();
  });

  let mer: Meridian[] | null = null;
  const meridians = () => {
    if (!mer) {
      // world positions into a fresh Float32Array: the geometry may be quantized (never read .array / applyMatrix4 it)
      const pos = crown.geometry.attributes.position!;
      const world = new Float32Array(pos.count * 3);
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(crown.matrixWorld).toArray(world, 3 * i);
      const axis = new Vector3(0, 1, 0).transformDirection(crown.matrixWorld);
      mer = buildMeridians(world, crown.geometry.index?.array ?? null, axis);
    }
    return mer;
  };

  const dirty = (s: Slot) => {
    if (s.mat.map) s.mat.map.needsUpdate = true;
    if (s.mat.bumpMap) s.mat.bumpMap.needsUpdate = true;
    requestRender();
  };
  const markTexturesDirty = () => slots.forEach(dirty);

  const setView = (name: ViewName, yoff = 0) => {
    const d = new Vector3(...VIEWS[name]).normalize();
    const target = name === 'close' ? new Vector3(0, DESIGN_Y + yoff, center.z) : center.clone();
    camera.position.copy(target).addScaledVector(d, name === 'close' ? 190 : 560);
    controls.target.copy(target);
    controls.update();
    requestRender();
  };
  setView('left');
  if (import.meta.env.DEV || import.meta.env.VITE_DEV_PAGES) Object.assign(window, { __cap: { renderer, camera, controls, center, scene, draw } });

  const slotApi = (s: Slot, dead: () => boolean = () => false): SlotScene => ({
    maxTextureSize: renderer.capabilities.maxTextureSize,
    meridians,
    setCapColor(hex) { if (dead()) return; s.cap.set(hex); requestRender(); },
    markTexturesDirty: () => { if (!dead()) dirty(s); },
    setDecal(geo, color, bump) {
      if (dead()) return; // a step of a stopped slot may still be in flight
      if (s.mesh) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
      // reuse textures while the canvases keep their size; a resized canvas needs a new texture
      const key = `${color.width}x${color.height}`;
      if (!s.mat.map || s.mat.map.image !== color || s.sizeOf.get(color) !== key || s.mat.bumpMap?.image !== bump) {
        s.mat.map?.dispose();
        s.mat.bumpMap?.dispose();
        s.mat.map = new CanvasTexture(color);
        s.mat.map.colorSpace = SRGBColorSpace;
        s.mat.map.anisotropy = 8;
        s.mat.bumpMap = new CanvasTexture(bump); // stays linear (NoColorSpace)
        s.mat.bumpScale = 4;
        s.mat.needsUpdate = true;
        s.sizeOf.set(color, key);
      } else dirty(s);
      if (geo) {
        s.mesh = new Mesh(geo, s.mat);
        if (s !== slots[0]) s.mesh.renderOrder = 1; // ghost: B over A by order, not depth
        scene.add(s.mesh);
      }
      requestRender();
    },
  });

  return {
    ...slotApi(slots[0]!),
    setView,
    addSlot() {
      const s = newSlot();
      let dead = false;
      slots.push(s);
      return {
        ...slotApi(s, () => dead),
        dispose() {
          dead = true;
          if (s.mesh) { scene.remove(s.mesh); s.mesh.geometry.dispose(); }
          s.mat.map?.dispose(); s.mat.bumpMap?.dispose(); s.mat.dispose();
          slots.splice(slots.indexOf(s), 1);
          requestRender();
        },
      };
    },
    setCompare(c) {
      cmp = c && { mode: c.mode, split: clamp01(c.split), ghost: clamp01(c.ghost) };
      if (!c && slots[1]) { slots[1].mat.opacity = 1; slots[1].mat.alphaTest = 0.35; }
      requestRender();
    },
    screenshot() {
      // one synchronous block (no preserveDrawingBuffer): nothing paints between render and drawImage
      const cv = renderer.domElement, oldPr = renderer.getPixelRatio();
      const w = el.clientWidth, h = el.clientHeight;
      const pr = Math.min(2048 / Math.max(w, h), renderer.capabilities.maxTextureSize / Math.max(w, h));
      renderer.setPixelRatio(pr);
      pass(slots[0]!); // A alone, full viewport
      const out = document.createElement('canvas');
      out.width = cv.width; out.height = cv.height;
      const g = out.getContext('2d')!;
      g.fillStyle = MOCKUP_BG; // the stage background is a CSS gradient on a parent, so the canvas would be transparent
      g.fillRect(0, 0, out.width, out.height);
      g.drawImage(cv, 0, 0);
      const fs = Math.max(12, out.width / 90);
      g.font = `${fs}px sans-serif`;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.textBaseline = 'bottom';
      g.fillText(CREDIT, fs * 0.6, out.height - fs * 0.5);
      renderer.setPixelRatio(oldPr);
      draw();
      return new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the mockup image'))), 'image/png'));
    },
  };
}
