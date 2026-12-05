import { loadCustomFontFile } from './engine/customFont';
import type { EngineX } from './engine/controller';
import { loadLogoFile } from './engine/logo';
import type { AppApi, Assets, CheckReport, CustomFont, DesignState, DesignSummary, FontBlob, LogoAsset, LogoBlob } from './engine/types';
import { toHash } from './state';
import * as store from './storage';

export interface RestoredLogo { asset: LogoAsset; blob: LogoBlob }
export interface RestoredFont { font: CustomFont; blob: FontBlob }
export interface Restored { state: DesignState; logo?: RestoredLogo; font?: RestoredFont; warnings: string[] }

let configured = false;
/** Wires storage validators (stored bytes are re-validated on every load). Idempotent. */
export function setupStorage(onError: (m: string) => void = () => {}): void {
  if (configured) return;
  configured = true;
  store.configureStorage({
    onError,
    validateLogo: async (bytes, type, name) => ({ asset: await loadLogoFile(new File([bytes], name, { type })), blob: { bytes, type, name } }),
    validateFont: async (bytes, name) => ({ font: (await loadCustomFontFile(new File([bytes], name))).font, blob: { bytes, name } }),
  });
}

/** Load a saved design ('current' = the autosave) with logo and font re-validated; null when absent or storage fails. */
export async function loadSaved(id: string): Promise<Restored | null> {
  setupStorage();
  try {
    const d = await store.loadDesign(id);
    if (!d) return null;
    const lg = d.logo as RestoredLogo | undefined;
    const ft = d.font as RestoredFont | undefined;
    return { state: d.state, logo: lg, font: ft, warnings: d.warnings };
  } catch {
    return null;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `init` = blobs restored at startup (same object identity is kept so autosave doesn't rewrite them). */
export function createApp(engine: EngineX, init: { logo?: LogoBlob; font?: FontBlob } = {}): AppApi {
  setupStorage((m) => engine.reportError(m));
  let logoBlob = init.logo, fontBlob = init.font;
  const cbs: (() => void)[] = [];
  const designsChanged = () => cbs.forEach((cb) => cb());
  const save = () => store.autosave(engine.get(), logoBlob, fontBlob);
  engine.onChange(save);

  let report: CheckReport | null = null;
  let checking = false;
  engine.onReport((r) => { report = r; });
  engine.onStatus((s) => { checking = s.checking; });

  const parseLogo: AppApi['parseLogo'] = async (file) => ({
    asset: await loadLogoFile(file),
    blob: { bytes: await file.arrayBuffer(), type: file.type, name: file.name },
  });
  const parseFont: AppApi['parseFont'] = async (file) => {
    const { font } = await loadCustomFontFile(file);
    return { font, blob: { bytes: font.bytes, name: font.name } };
  };
  const thumb = () => engine.exports.thumbnail().catch(() => undefined); // not ready yet: save without one
  const read = async (id: string) => {
    const r = await loadSaved(id);
    if (!r) throw new Error("That design couldn't be found.");
    return r;
  };

  const api: AppApi = {
    async uploadLogo(file) {
      const l = await parseLogo(file);
      logoBlob = l.blob;
      engine.setLogo(l.asset);
      return l.asset.warnings;
    },
    removeLogo() { logoBlob = undefined; engine.setLogo(null); },
    async uploadFont(file) {
      const f = await parseFont(file);
      fontBlob = f.blob;
      await engine.setCustomFont(f.font);
      engine.set({ fontId: 'custom' });
      return f.font.notes;
    },
    removeFont() {
      fontBlob = undefined;
      engine.setCustomFont(null).catch((e) => engine.reportError(e instanceof Error ? e.message : String(e)));
    },
    hasLogo: () => !!logoBlob,
    customFontName: () => fontBlob?.name ?? null,
    listDesigns: (): Promise<DesignSummary[]> => store.listDesigns(),
    async saveDesign(name, opts) {
      const id = await store.saveDesign(name, engine.get(), logoBlob, fontBlob, { id: opts?.id, thumb: await thumb(), pass: checking ? undefined : report?.pass });
      designsChanged();
      return id;
    },
    async renameDesign(id, name) { await store.renameDesign(id, name); designsChanged(); },
    async duplicateDesign(id) { const n = await store.duplicateDesign(id); designsChanged(); return n; },
    async readDesign(id) {
      const r = await store.loadDesign(id);
      if (!r) throw new Error("That design couldn't be found.");
      const lg = r.logo as RestoredLogo | undefined, ft = r.font as RestoredFont | undefined;
      return { state: r.state, assets: { logo: lg ?? null, font: ft ?? null }, warnings: r.warnings };
    },
    storageStatus: () => store.storageStatus(),
    parseLogo,
    parseFont,
    currentAssets(): Assets {
      const a = engine.getAssets();
      return { logo: a.logo && logoBlob ? { asset: a.logo, blob: logoBlob } : null, font: a.font && fontBlob ? { font: a.font, blob: fontBlob } : null };
    },
    async restoreAssets(a) {
      engine.setLogo(a.logo?.asset ?? null);
      await engine.setCustomFont(a.font?.font ?? null);
      logoBlob = a.logo?.blob; fontBlob = a.font?.blob;
      save();
    },
    async exportDesignFile() {
      save();
      await store.flushAutosave();
      return new File([await store.exportDesign('current')], store.designFileName(engine.get().text), { type: 'application/json' });
    },
    async loadDesign(id) {
      const r = await read(id);
      logoBlob = r.logo?.blob; fontBlob = r.font?.blob;
      engine.setLogo(r.logo?.asset ?? null);
      await engine.setCustomFont(r.font?.font ?? null);
      engine.set(r.state);
      save();
      return r.warnings;
    },
    async deleteDesign(id) { await store.deleteDesign(id); designsChanged(); },
    async exportDesign() {
      save();
      await store.flushAutosave();
      download(await store.exportDesign('current'), store.designFileName(engine.get().text));
    },
    async exportAllDesigns() { download(await store.exportDesigns(), 'cap-designs-backup.cap.json'); },
    async importDesigns(file) {
      const infos = await store.importDesigns(file);
      designsChanged();
      if (infos.length === 1) await api.loadDesign(infos[0]!.id);
      return infos;
    },
    shareLink: () => {
      const h = toHash(engine.get());
      return location.origin + location.pathname + location.search + (h ? '#' + h : '');
    },
    onDesignsChanged(cb) { cbs.push(cb); },
  };
  return api;
}
