// Saved designs in IndexedDB (plan 02b T14). Independent of engine modules except types and clamp().
import { clamp } from './state';
import type { DesignState, FontBlob, LogoBlob } from './engine/types';

const DB = 'cap-embroidery';
const STORE = 'designs';
const CUR = 'current'; // autosave: CUR = state, CUR_LOGO / CUR_FONT = blobs, so slider ticks never rewrite them
const CUR_LOGO = 'current-logo';
const CUR_FONT = 'current-font';
const MAX_FILE = 60 * 1024 * 1024;
const MAX_LOGO = 5 * 1024 * 1024;
const MAX_FONT = 10 * 1024 * 1024;
const MAX_NAME = 80;
const MAX_DESIGNS = 500;

export type { FontBlob, LogoBlob };
interface DesignRecord { v: 1; id: string; name: string; savedAt: number; state: DesignState; logo?: LogoBlob; font?: FontBlob; thumb?: Blob; pass?: boolean }
export interface DesignInfo { id: string; name: string; savedAt: number; thumb?: Blob; pass?: boolean }
export interface LoadedDesign extends DesignInfo {
  state: DesignState;
  /** result of the injected validateLogo/validateFont (e.g. LogoAsset, {font, parsed}); caller casts */
  logo?: unknown;
  font?: unknown;
  warnings: string[];
}

export class StorageError extends Error {}

export interface StorageConfig {
  /** re-validate stored original bytes; must throw on bad data (wire to loadLogoFile / loadCustomFontFile) */
  validateLogo?: (bytes: ArrayBuffer, type: string, name: string) => Promise<unknown>;
  validateFont?: (bytes: ArrayBuffer, name: string) => Promise<unknown>;
  /** autosave failures (debounced, so nobody awaits them) */
  onError?: (msg: string) => void;
}
let cfg: StorageConfig = {};
export const configureStorage = (c: StorageConfig) => { cfg = c; };

const QUOTA = 'Not enough browser storage; delete old designs or use a smaller logo/font.';
let status: 'ok' | 'blocked' | 'quota' = typeof indexedDB === 'undefined' ? 'blocked' : 'ok';
/** Result of the latest storage operation. */
export const storageStatus = () => status;
function readable(e: unknown): StorageError {
  if (e instanceof StorageError) return e;
  const n = (e as { name?: string } | null)?.name;
  if (n === 'QuotaExceededError') { status = 'quota'; return new StorageError(QUOTA); }
  if (typeof indexedDB === 'undefined' || n === 'SecurityError' || (e as Error)?.message === 'no indexedDB') {
    status = 'blocked';
    return new StorageError("Saving isn't available here (browser storage is blocked or private); the app works, but designs won't be kept.");
  }
  return new StorageError(`Couldn't use browser storage: ${(e as Error)?.message ?? e}`);
}

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise<IDBDatabase>((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no indexedDB'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onblocked = () => rej(new StorageError('Close other tabs of this app, then try again.'));
    r.onerror = () => rej(Object.assign(new Error('blocked'), { name: 'SecurityError' }));
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dbp = null; }; // never block another tab's upgrade
      db.onclose = () => { dbp = null; };
      res(db);
    };
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}

/** Close the connection (tests, or before deleting the database). */
export async function closeStorage(): Promise<void> {
  const p = dbp;
  dbp = null;
  if (p) (await p.catch(() => null))?.close();
}

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** `fn` must issue all its requests synchronously (the transaction auto-commits otherwise). */
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => Promise<T>): Promise<T> {
  let t: IDBTransaction | undefined;
  try {
    const db = await open();
    t = db.transaction(STORE, mode);
    const done = new Promise<void>((res, rej) => {
      t!.oncomplete = () => res();
      t!.onerror = t!.onabort = () => rej(t!.error);
    });
    done.catch(() => {});
    const out = await fn(t.objectStore(STORE));
    await done;
    if (mode === 'readwrite') status = 'ok';
    return out;
  } catch (e) {
    try { t?.abort(); } catch { /* already finished */ }
    throw readable(e);
  }
}

const isV1 = (r: unknown): r is DesignRecord => !!r && (r as DesignRecord).v === 1; // unknown v is skipped, not thrown on
const isUser = (id: string) => !id.startsWith(CUR);
const newId = () => crypto.randomUUID();

export async function listDesigns(): Promise<DesignInfo[]> {
  // shortcut: getAll clones every blob just to list names; add a meta store if lists get heavy
  const all = await tx('readonly', async (s) => req(s.getAll()));
  return all
    .filter((r): r is DesignRecord => isV1(r) && isUser(r.id))
    .map(({ id, name, savedAt, thumb, pass }) => ({ id, name, savedAt, ...(thumb && { thumb }), ...(pass !== undefined && { pass }) }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

async function readRecord(id: string): Promise<DesignRecord | null> {
  const [rec, logo, font] = await tx('readonly', async (s) =>
    Promise.all([req(s.get(id)), id === CUR ? req(s.get(CUR_LOGO)) : undefined, id === CUR ? req(s.get(CUR_FONT)) : undefined]));
  if (!isV1(rec)) return null;
  return { ...rec, logo: (logo as { logo?: LogoBlob } | undefined)?.logo ?? rec.logo, font: (font as { font?: FontBlob } | undefined)?.font ?? rec.font };
}

let persisted = false;
/** `meta.id` overwrites that design; without it a new design is created (names may repeat). Returns the id. */
export async function saveDesign(name: string, state: DesignState, logo?: LogoBlob, font?: FontBlob,
  meta: { id?: string; thumb?: Blob; pass?: boolean } = {}): Promise<string> {
  name = name.trim().slice(0, MAX_NAME);
  if (!name) throw new StorageError('Give the design a name.');
  if (logo && logo.bytes.byteLength > MAX_LOGO) throw new StorageError('Logo is too large to save (5 MB max).');
  if (font && font.bytes.byteLength > MAX_FONT) throw new StorageError('Font is too large to save (10 MB max).');
  if (meta.id && !isUser(meta.id)) throw new StorageError("The autosave can't be overwritten here.");
  const id = meta.id ?? newId();
  const rec: DesignRecord = { v: 1, id, name, savedAt: Date.now(), state: clamp(state), ...(logo && { logo }), ...(font && { font }),
    ...(meta.thumb && { thumb: meta.thumb }), ...(meta.pass !== undefined && { pass: meta.pass }) };
  await tx('readwrite', async (s) => req(s.put(rec)));
  if (!persisted) { // once, on the first explicit save; lowers eviction under pressure, promises nothing on Safari
    persisted = true;
    void navigator.storage?.persist?.().catch(() => {});
  }
  return id;
}

/** `id` may be 'current' (autosave). null when missing or written by a newer version. Bad blobs become warnings. */
export async function loadDesign(id: string): Promise<LoadedDesign | null> {
  const rec = await readRecord(id);
  if (!rec) return null;
  const out: LoadedDesign = { id: rec.id, name: rec.name, savedAt: rec.savedAt, state: clamp(rec.state ?? {}), warnings: [] };
  if (rec.logo) {
    try {
      if (!cfg.validateLogo) throw new Error('no validator');
      out.logo = await cfg.validateLogo(rec.logo.bytes, rec.logo.type, rec.logo.name);
    } catch { out.warnings.push("Logo couldn't be restored."); }
  }
  if (rec.font) {
    try {
      if (!cfg.validateFont) throw new Error('no validator');
      out.font = await cfg.validateFont(rec.font.bytes, rec.font.name);
    } catch { out.warnings.push("Font couldn't be restored."); }
  }
  return out;
}

export async function renameDesign(id: string, name: string): Promise<void> {
  name = name.trim().slice(0, MAX_NAME);
  if (!name) throw new StorageError('Give the design a name.');
  const rec = isUser(id) ? await readRecord(id) : null;
  if (!rec) throw new StorageError("That design couldn't be found.");
  await tx('readwrite', async (s) => req(s.put({ ...rec, name })));
}

/** Copy under a new id as "<name> copy". */
export async function duplicateDesign(id: string): Promise<string> {
  const rec = isUser(id) ? await readRecord(id) : null;
  if (!rec) throw new StorageError("That design couldn't be found.");
  const copy = { ...rec, id: newId(), name: `${rec.name.slice(0, MAX_NAME - 5)} copy`, savedAt: Date.now() };
  await tx('readwrite', async (s) => req(s.put(copy)));
  return copy.id;
}

export async function deleteDesign(id: string): Promise<void> {
  if (!isUser(id)) throw new StorageError("The autosave can't be deleted here.");
  await tx('readwrite', async (s) => req(s.delete(id)));
}

// ---- autosave ----
let timer: ReturnType<typeof setTimeout> | undefined;
let pending: { state: DesignState; logo?: LogoBlob; font?: FontBlob } | null = null;
let written: { logo?: ArrayBuffer; font?: ArrayBuffer } | null = null; // null = unknown, write blobs

/** Debounced 1 s. Blobs are compared by bytes identity and rewritten only when they changed. */
export function autosave(state: DesignState, logo?: LogoBlob, font?: FontBlob): void {
  pending = { state, logo, font };
  clearTimeout(timer);
  timer = setTimeout(() => void flushAutosave(), 1000);
}

export async function flushAutosave(): Promise<void> {
  clearTimeout(timer);
  const p = pending;
  pending = null;
  if (!p) return;
  const rec = { v: 1, id: CUR, name: 'Autosave', savedAt: Date.now(), state: clamp(p.state) };
  const logoChanged = !written || written.logo !== p.logo?.bytes;
  const fontChanged = !written || written.font !== p.font?.bytes;
  try {
    if ((p.logo && p.logo.bytes.byteLength > MAX_LOGO) || (p.font && p.font.bytes.byteLength > MAX_FONT)) throw new StorageError(QUOTA);
    await tx('readwrite', async (s) => {
      const ops: IDBRequest[] = [s.put(rec)];
      if (logoChanged) ops.push(p.logo ? s.put({ v: 1, id: CUR_LOGO, logo: p.logo }) : s.delete(CUR_LOGO));
      if (fontChanged) ops.push(p.font ? s.put({ v: 1, id: CUR_FONT, font: p.font }) : s.delete(CUR_FONT));
      await Promise.all(ops.map(req));
    });
    written = { logo: p.logo?.bytes, font: p.font?.bytes };
  } catch (e) {
    written = null; // next write is a full one
    cfg.onError?.(readable(e).message);
  }
}

// ---- export / import ----
interface FileRecord { name: string; savedAt: number; state: Partial<DesignState>; logo?: { b64: string; type: string; name: string }; font?: { b64: string; name: string } }

function toB64(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string, max: number): ArrayBuffer {
  if (s.length > Math.ceil(max / 3) * 4 + 4) throw new StorageError('The file contains data that is too large.');
  let bin: string;
  try { bin = atob(s); } catch { throw new StorageError('The file is damaged (bad embedded data).'); }
  if (bin.length > max) throw new StorageError('The file contains data that is too large.');
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
const toFile = (r: DesignRecord): FileRecord => ({
  name: r.name, savedAt: r.savedAt, state: r.state,
  ...(r.logo && { logo: { b64: toB64(r.logo.bytes), type: r.logo.type, name: r.logo.name } }),
  ...(r.font && { font: { b64: toB64(r.font.bytes), name: r.font.name } }),
});
const toBlob = (recs: DesignRecord[]) =>
  new Blob([JSON.stringify({ app: 'cap-embroidery', v: 1, designs: recs.map(toFile) })], { type: 'application/json' });

/** File name for a single-design export. */
export const designFileName = (name: string) => `${name.replace(/[^\w .-]+/g, '_').trim() || 'design'}.cap.json`;

/** The design being edited, built from memory: works when storage is blocked or the autosave hasn't landed. */
export const exportCurrent = (state: DesignState, logo?: LogoBlob, font?: FontBlob): Blob =>
  toBlob([{ v: 1, id: CUR, name: state.text.slice(0, 60) || 'Current design', savedAt: Date.now(), state: clamp(state), ...(logo && { logo }), ...(font && { font }) }]);

/** One design (settings + embedded logo/font); `idOrCurrent` is a design id or 'current'. */
export async function exportDesign(idOrCurrent: string): Promise<Blob> {
  const rec = await readRecord(idOrCurrent);
  if (!rec) throw new StorageError("That design couldn't be found.");
  if (rec.id === CUR) rec.name = rec.state.text.slice(0, 60) || 'Current design'; // an import would otherwise list it as "Current design"
  return toBlob([rec]);
}

export async function exportDesigns(): Promise<Blob> {
  const recs = (await Promise.all((await listDesigns()).map((d) => readRecord(d.id)))).filter((r): r is DesignRecord => !!r);
  return toBlob(recs);
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const bad = () => new StorageError("This isn't a valid design file.");
const str = (x: unknown, max: number) => { if (typeof x !== 'string' || x.length > max) throw bad(); return x; };

function parseRecord(x: unknown): DesignRecord {
  if (!isObj(x) || !isObj(x.state)) throw bad();
  const name = str(x.name, MAX_NAME).trim();
  if (!name) throw bad();
  const savedAt = typeof x.savedAt === 'number' && Number.isFinite(x.savedAt) ? x.savedAt : Date.now();
  const rec: DesignRecord = { v: 1, id: newId(), name, savedAt, state: clamp(x.state as Partial<DesignState>) };
  if (x.logo !== undefined) {
    if (!isObj(x.logo)) throw bad();
    rec.logo = { bytes: fromB64(str(x.logo.b64, 8e6), MAX_LOGO), type: str(x.logo.type, 100), name: str(x.logo.name, 200) };
  }
  if (x.font !== undefined) {
    if (!isObj(x.font)) throw bad();
    rec.font = { bytes: fromB64(str(x.font.b64, 14e6), MAX_FONT), name: str(x.font.name, 200) };
  }
  return rec;
}

/** Accepts 1..N records. Ids are regenerated, so an import never overwrites 'current' or an existing design. Returns the added designs in file order. */
export async function importDesigns(file: Blob): Promise<DesignInfo[]> {
  if (file.size > MAX_FILE) throw new StorageError('That file is too large to import (60 MB max).');
  let j: unknown;
  try { j = JSON.parse(await file.text()); } catch { throw bad(); }
  if (!isObj(j) || j.app !== 'cap-embroidery' || j.v !== 1 || !Array.isArray(j.designs) || !j.designs.length || j.designs.length > MAX_DESIGNS) throw bad();
  const recs = j.designs.map(parseRecord); // all-or-nothing: nothing is written if any record is bad
  await tx('readwrite', async (s) => { await Promise.all(recs.map((r) => req(s.put(r)))); });
  return recs.map(({ id, name, savedAt }) => ({ id, name, savedAt }));
}
