import { PMTiles, Protocol, RangeResponse, Source } from 'pmtiles';

export interface OfflinePmtilesRegion {
  id: string;
  name: string;
  sizeBytes: number;
  chunkSize: number;
  totalChunks: number;
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
  minZoom: number;
  maxZoom: number;
  installedAt: number;
  sourceUrl?: string;
}

export interface OfflineMapsPrefs {
  autoSelectByGps: boolean;
  selectedRegionId: string | null;
}

const DB_NAME = 'motoatlas_offline_maps_v4';
const DB_VERSION = 1;
const STORE_REGIONS = 'regions';
const STORE_CHUNKS = 'chunks';
const PREFS_KEY = 'motoatlas_offline_maps_prefs_v4';
const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB por bloco (seguro para RAM do Safari iOS 15.8.8)
const DELETE_BATCH_SIZE = 64; // Lotes seguros para evitar timeouts em transações IndexedDB no iOS 15
export const MAX_STORAGE_BYTES = 1.5 * 1024 * 1024 * 1024; // 1.50 GB

function openMapsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_REGIONS)) {
        db.createObjectStore(STORE_REGIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        db.createObjectStore(STORE_CHUNKS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erro ao abrir IndexedDB de mapas'));
  });
}

function writeChunk(db: IDBDatabase, key: string, buffer: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    tx.objectStore(STORE_CHUNKS).put(buffer, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao gravar bloco de mapa'));
  });
}

function readChunk(db: IDBDatabase, key: string): Promise<ArrayBuffer | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const req = tx.objectStore(STORE_CHUNKS).get(key);
    req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
    req.onerror = () => reject(req.error || new Error('Erro ao ler bloco de mapa'));
  });
}

function saveRegionMeta(db: IDBDatabase, meta: OfflinePmtilesRegion): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_REGIONS, 'readwrite');
    tx.objectStore(STORE_REGIONS).put(meta);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao guardar metadados da região'));
  });
}

export async function listOfflineRegions(): Promise<OfflinePmtilesRegion[]> {
  try {
    const db = await openMapsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_REGIONS, 'readonly');
      const req = tx.objectStore(STORE_REGIONS).getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflinePmtilesRegion[]) || [];
        items.sort((a, b) => b.installedAt - a.installedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function deleteChunkBatch(db: IDBDatabase, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    const store = tx.objectStore(STORE_CHUNKS);
    for (const k of keys) {
      store.delete(k);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao apagar blocos da região'));
  });
}

export async function deleteOfflineRegion(regionId: string): Promise<void> {
  const db = await openMapsDb();
  const regions = await listOfflineRegions();
  const target = regions.find((r) => r.id === regionId);

  if (target) {
    const allKeys: string[] = [];
    for (let i = 0; i < target.totalChunks; i++) {
      allKeys.push(`${regionId}:${i}`);
    }
    for (let i = 0; i < allKeys.length; i += DELETE_BATCH_SIZE) {
      await deleteChunkBatch(db, allKeys.slice(i, i + DELETE_BATCH_SIZE));
    }
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_REGIONS, 'readwrite');
    tx.objectStore(STORE_REGIONS).delete(regionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao remover região do catálogo'));
  });

  registeredArchiveIds.delete(regionId);

  const prefs = getOfflineMapsPrefs();
  if (prefs.selectedRegionId === regionId) {
    saveOfflineMapsPrefs({ ...prefs, selectedRegionId: null });
  }
  notifyPmtilesChanged();
}

export function getOfflineMapsPrefs(): OfflineMapsPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        autoSelectByGps: parsed.autoSelectByGps !== false,
        selectedRegionId: typeof parsed.selectedRegionId === 'string' ? parsed.selectedRegionId : null,
      };
    }
  } catch {
    // ignore
  }
  return { autoSelectByGps: true, selectedRegionId: null };
}

export function saveOfflineMapsPrefs(prefs: OfflineMapsPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  notifyPmtilesChanged();
}

export function notifyPmtilesChanged(): void {
  window.dispatchEvent(new CustomEvent('motoatlas:pmtiles-changed'));
}

/**
 * Fonte PMTiles em blocos IndexedDB para leitura de byte-ranges sem carregar o ficheiro todo na RAM.
 */
class IndexedDbPmtilesSource implements Source {
  private region: OfflinePmtilesRegion;
  private dbPromise: Promise<IDBDatabase>;

  constructor(region: OfflinePmtilesRegion) {
    this.region = region;
    this.dbPromise = openMapsDb();
  }

  getKey(): string {
    return this.region.id;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const db = await this.dbPromise;
    const safeLength = Math.max(0, Math.min(length, this.region.sizeBytes - offset));
    const out = new Uint8Array(safeLength);

    if (safeLength === 0) {
      return { data: out.buffer };
    }

    const startChunk = Math.floor(offset / this.region.chunkSize);
    const endChunk = Math.floor((offset + safeLength - 1) / this.region.chunkSize);

    let written = 0;
    for (let c = startChunk; c <= endChunk; c++) {
      const chunkBuf = await readChunk(db, `${this.region.id}:${c}`);
      if (!chunkBuf) {
        throw new Error(`Bloco ${c} em falta para ${this.region.name}`);
      }
      const chunkStartOffset = c * this.region.chunkSize;
      const sliceStart = Math.max(0, offset - chunkStartOffset);
      const sliceEnd = Math.min(chunkBuf.byteLength, offset + safeLength - chunkStartOffset);
      const view = new Uint8Array(chunkBuf, sliceStart, sliceEnd - sliceStart);
      out.set(view, written);
      written += view.byteLength;
    }

    return { data: out.buffer };
  }
}

let sharedProtocol: Protocol | null = null;
const registeredArchiveIds = new Set<string>();

export function getSharedPmtilesProtocol(): Protocol {
  if (!sharedProtocol) {
    sharedProtocol = new Protocol();
  }
  return sharedProtocol;
}

export function createPmtilesTileHandler() {
  const protocol = getSharedPmtilesProtocol();
  return async (
    params: { url: string },
    abortController: AbortController
  ) => {
    try {
      const fn = (protocol as unknown as { tile?: (p: { url: string }, ac: AbortController) => Promise<unknown> }).tile;
      if (typeof fn === 'function') {
        return await fn.call(protocol, params, abortController);
      }
    } catch (err) {
      console.warn('[PMTiles] Fallback para rede devido a erro no protocolo local:', err);
    }
    throw new Error('PMTiles local indisponível');
  };
}

export function ensureRegionRegisteredInProtocol(region: OfflinePmtilesRegion): string {
  const protocol = getSharedPmtilesProtocol();
  if (!registeredArchiveIds.has(region.id)) {
    const source = new IndexedDbPmtilesSource(region);
    const archive = new PMTiles(source);
    protocol.add(archive);
    registeredArchiveIds.add(region.id);
  }
  return `pmtiles://${region.id}`;
}

async function inspectAndFinalizeRegion(
  db: IDBDatabase,
  baseMeta: OfflinePmtilesRegion
): Promise<OfflinePmtilesRegion> {
  const source = new IndexedDbPmtilesSource(baseMeta);
  const archive = new PMTiles(source);
  const header = await archive.getHeader();

  const finalized: OfflinePmtilesRegion = {
    ...baseMeta,
    minLon: typeof header.minLon === 'number' ? header.minLon : -180,
    minLat: typeof header.minLat === 'number' ? header.minLat : -85,
    maxLon: typeof header.maxLon === 'number' ? header.maxLon : 180,
    maxLat: typeof header.maxLat === 'number' ? header.maxLat : 85,
    minZoom: typeof header.minZoom === 'number' ? header.minZoom : 0,
    maxZoom: typeof header.maxZoom === 'number' ? header.maxZoom : 15,
  };

  await saveRegionMeta(db, finalized);
  ensureRegionRegisteredInProtocol(finalized);

  const prefs = getOfflineMapsPrefs();
  if (!prefs.selectedRegionId) {
    saveOfflineMapsPrefs({ ...prefs, selectedRegionId: finalized.id });
  } else {
    notifyPmtilesChanged();
  }

  return finalized;
}

/**
 * Importa um ficheiro .pmtiles local (ex.: App Ficheiros do iPhone) em blocos de 4 MB.
 */
export async function importPmtilesFromFile(
  file: File,
  onProgress?: (percent: number, label: string) => void
): Promise<OfflinePmtilesRegion> {
  if (file.size <= 0) {
    throw new Error('O ficheiro selecionado está vazio.');
  }

  const existing = await listOfflineRegions();
  const usedBytes = existing.reduce((acc, r) => acc + r.sizeBytes, 0);
  if (usedBytes + file.size > MAX_STORAGE_BYTES) {
    throw new Error('Espaço insuficiente no limite local de 1.50 GB. Remove uma região antiga primeiro.');
  }

  const db = await openMapsDb();
  const id = `pm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(file.size, start + CHUNK_SIZE);
    const sliceBuffer = await file.slice(start, end).arrayBuffer();
    await writeChunk(db, `${id}:${i}`, sliceBuffer);

    const pct = Math.min(99, Math.round(((i + 1) / totalChunks) * 100));
    onProgress?.(
      pct,
      `A gravar blocos locais (${(end / (1024 * 1024)).toFixed(1)} / ${(file.size / (1024 * 1024)).toFixed(1)} MB)...`
    );
  }

  const baseMeta: OfflinePmtilesRegion = {
    id,
    name: file.name.replace(/\.pmtiles$/i, '') || 'mapa-offline',
    sizeBytes: file.size,
    chunkSize: CHUNK_SIZE,
    totalChunks,
    minLon: -180,
    minLat: -85,
    maxLon: 180,
    maxLat: 85,
    minZoom: 0,
    maxZoom: 15,
    installedAt: Date.now(),
  };

  onProgress?.(99, 'A validar cabeçalho vetorial PMTiles...');
  const finalized = await inspectAndFinalizeRegion(db, baseMeta);
  onProgress?.(100, 'Mapa offline instalado com sucesso!');
  return finalized;
}

/**
 * Descarrega um ficheiro .pmtiles diretamente por link HTTPS para IndexedDB em streaming.
 */
export async function downloadPmtilesFromUrl(
  url: string,
  onProgress?: (percent: number, label: string) => void,
  signal?: AbortSignal
): Promise<OfflinePmtilesRegion> {
  const cleanUrl = url.trim();
  if (!cleanUrl.startsWith('https://')) {
    throw new Error('Por segurança no iOS/Safari, introduz um link HTTPS válido terminado em .pmtiles');
  }

  const response = await fetch(cleanUrl, { signal });
  if (!response.ok) {
    throw new Error(`Falha ao descarregar (${response.status} ${response.statusText})`);
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  const existing = await listOfflineRegions();
  const usedBytes = existing.reduce((acc, r) => acc + r.sizeBytes, 0);
  if (contentLength > 0 && usedBytes + contentLength > MAX_STORAGE_BYTES) {
    throw new Error('O ficheiro ultrapassa o limite local de 1.50 GB.');
  }

  const db = await openMapsDb();
  const id = `pm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const urlFileName = decodeURIComponent(cleanUrl.split('/').pop()?.split('?')[0] || 'mapa-transferido.pmtiles');

  let totalBytes = 0;
  let chunkIndex = 0;

  try {
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      let pending = new Uint8Array(CHUNK_SIZE);
      let pendingOffset = 0;

      while (true) {
        if (signal?.aborted) {
          throw new DOMException('Download cancelado pelo utilizador', 'AbortError');
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        let srcOffset = 0;
        while (srcOffset < value.byteLength) {
          const spaceLeft = CHUNK_SIZE - pendingOffset;
          const copyLen = Math.min(spaceLeft, value.byteLength - srcOffset);
          pending.set(value.subarray(srcOffset, srcOffset + copyLen), pendingOffset);
          pendingOffset += copyLen;
          srcOffset += copyLen;
          totalBytes += copyLen;

          if (pendingOffset === CHUNK_SIZE) {
            await writeChunk(db, `${id}:${chunkIndex}`, pending.buffer.slice(0, CHUNK_SIZE));
            chunkIndex++;
            pending = new Uint8Array(CHUNK_SIZE);
            pendingOffset = 0;
          }
        }

        const mbDown = (totalBytes / (1024 * 1024)).toFixed(1);
        if (contentLength > 0) {
          const pct = Math.min(98, Math.round((totalBytes / contentLength) * 100));
          const mbTotal = (contentLength / (1024 * 1024)).toFixed(1);
          onProgress?.(pct, `A descarregar: ${mbDown} / ${mbTotal} MB (${pct}%)`);
        } else {
          onProgress?.(50, `A descarregar: ${mbDown} MB...`);
        }
      }

      if (pendingOffset > 0) {
        await writeChunk(db, `${id}:${chunkIndex}`, pending.buffer.slice(0, pendingOffset));
        chunkIndex++;
      }
    } else {
      onProgress?.(35, 'A descarregar pacote PMTiles...');
      const fullBuf = await response.arrayBuffer();
      totalBytes = fullBuf.byteLength;
      const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);
      for (let i = 0; i < totalChunks; i++) {
        if (signal?.aborted) {
          throw new DOMException('Download cancelado pelo utilizador', 'AbortError');
        }
        const start = i * CHUNK_SIZE;
        const end = Math.min(totalBytes, start + CHUNK_SIZE);
        await writeChunk(db, `${id}:${i}`, fullBuf.slice(start, end));
        chunkIndex++;
      }
    }

    if (totalBytes === 0) {
      throw new Error('O servidor devolveu um ficheiro vazio.');
    }

    const baseMeta: OfflinePmtilesRegion = {
      id,
      name: urlFileName.replace(/\.pmtiles$/i, '') || 'mapa-offline',
      sizeBytes: totalBytes,
      chunkSize: CHUNK_SIZE,
      totalChunks: chunkIndex,
      minLon: -180,
      minLat: -85,
      maxLon: 180,
      maxLat: 85,
      minZoom: 0,
      maxZoom: 15,
      installedAt: Date.now(),
      sourceUrl: cleanUrl,
    };

    onProgress?.(99, 'A validar cabeçalho vetorial PMTiles...');
    const finalized = await inspectAndFinalizeRegion(db, baseMeta);
    onProgress?.(100, 'Download concluído e guardado offline!');
    return finalized;
  } catch (err) {
    // Limpar blocos parciais em caso de falha ou cancelamento
    if (chunkIndex > 0) {
      const partialKeys: string[] = [];
      for (let i = 0; i < chunkIndex; i++) {
        partialKeys.push(`${id}:${i}`);
      }
      for (let i = 0; i < partialKeys.length; i += DELETE_BATCH_SIZE) {
        await deleteChunkBatch(db, partialKeys.slice(i, i + DELETE_BATCH_SIZE)).catch(() => {});
      }
    }
    throw err;
  }
}

/**
 * Resolve qual o ficheiro .pmtiles local a usar para uma coordenada GPS (ou devolve null para fallback online).
 */
export async function resolveActiveOfflineRegionForCoord(
  lat: number,
  lon: number
): Promise<OfflinePmtilesRegion | null> {
  const regions = await listOfflineRegions();
  if (regions.length === 0) return null;

  const prefs = getOfflineMapsPrefs();

  if (prefs.autoSelectByGps) {
    const matching = regions.find(
      (r) =>
        lon >= r.minLon - 0.15 &&
        lon <= r.maxLon + 0.15 &&
        lat >= r.minLat - 0.15 &&
        lat <= r.maxLat + 0.15
    );
    if (matching) {
      ensureRegionRegisteredInProtocol(matching);
      return matching;
    }
  }

  if (prefs.selectedRegionId) {
    const manual = regions.find((r) => r.id === prefs.selectedRegionId);
    if (manual) {
      ensureRegionRegisteredInProtocol(manual);
      return manual;
    }
  }

  return null;
}
