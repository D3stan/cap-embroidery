import {
  BufferGeometry, CanvasTexture, DirectionalLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping,
  PMREMGenerator, PerspectiveCamera, PropertyBinding, Scene, SRGBColorSpace, Vector3, WebGLRenderer, Box3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ViewName } from './types';
import { buildMeridians, DESIGN_Y, type Meridian } from './wrap';

export interface SceneApi {
  setDecal(geo: BufferGeometry | null, color: HTMLCanvasElement, bump: HTMLCanvasElement): void;
  markTexturesDirty(): void;
  setCapColor(hex: string): void;
  /** yoff only matters for 'close' (the camera aims at the design centre). */
  setView(v: ViewName, yoff?: number): void;
  /** Built once, on first call (about 1 s). */
  meridians(): Meridian[];
  maxTextureSize: number;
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
  const decalMat = new MeshStandardMaterial({
    transparent: true, alphaTest: 0.35, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
  });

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
  let queued = false, decal: Mesh | null = null;
  const frame = () => {
    queued = false;
    if (document.hidden) return;
    controls.update(); // fires 'change' while damping, which queues the next frame
    renderer.render(scene, camera);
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

  const sizeOf = new WeakMap<HTMLCanvasElement, string>();
  const markTexturesDirty = () => {
    if (decalMat.map) decalMat.map.needsUpdate = true;
    if (decalMat.bumpMap) decalMat.bumpMap.needsUpdate = true;
    requestRender();
  };

  const setView = (name: ViewName, yoff = 0) => {
    const d = new Vector3(...VIEWS[name]).normalize();
    const target = name === 'close' ? new Vector3(0, DESIGN_Y + yoff, center.z) : center.clone();
    camera.position.copy(target).addScaledVector(d, name === 'close' ? 190 : 560);
    controls.target.copy(target);
    controls.update();
    requestRender();
  };
  setView('left');
  if (import.meta.env.DEV) Object.assign(window, { __cap: { renderer, camera, controls, center, scene } });

  return {
    maxTextureSize: renderer.capabilities.maxTextureSize,
    meridians,
    setView,
    setCapColor(hex) { capMat.color.set(hex); requestRender(); },
    markTexturesDirty,
    setDecal(geo, color, bump) {
      if (decal) { scene.remove(decal); decal.geometry.dispose(); decal = null; }
      // reuse textures while the canvases keep their size; a resized canvas needs a new texture
      const key = `${color.width}x${color.height}`;
      if (!decalMat.map || decalMat.map.image !== color || sizeOf.get(color) !== key || decalMat.bumpMap?.image !== bump) {
        decalMat.map?.dispose();
        decalMat.bumpMap?.dispose();
        decalMat.map = new CanvasTexture(color);
        decalMat.map.colorSpace = SRGBColorSpace;
        decalMat.map.anisotropy = 8;
        decalMat.bumpMap = new CanvasTexture(bump); // stays linear (NoColorSpace)
        decalMat.bumpScale = 4;
        decalMat.needsUpdate = true;
        sizeOf.set(color, key);
      } else markTexturesDirty();
      if (geo) { decal = new Mesh(geo, decalMat); scene.add(decal); }
      requestRender();
    },
    screenshot() {
      // one synchronous block (no preserveDrawingBuffer): nothing paints between render and drawImage
      const cv = renderer.domElement, oldPr = renderer.getPixelRatio();
      const w = el.clientWidth, h = el.clientHeight;
      const pr = Math.min(2048 / Math.max(w, h), renderer.capabilities.maxTextureSize / Math.max(w, h));
      renderer.setPixelRatio(pr);
      renderer.render(scene, camera);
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
      renderer.render(scene, camera);
      return new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the mockup image'))), 'image/png'));
    },
  };
}
