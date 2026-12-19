/**
 * MotoAtlas 3 — Serviço de Armazenamento Local de Regiões .pmtiles (Fase 3)
 * Portado e adaptado da arquitetura comprovada do MotoAtlas Solo 2 (`offlineVectorMapService.ts`).
 *
 * Premissas Inegociáveis cumpridas:
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8 (`indexedDB` + `FileSource` + `PMTiles`
 *   sem dependência de OPFS exclusivo de versões posteriores).
 * - Validação real do cabeçalho vetorial `.pmtiles` (`archive.getHeader()`) antes de persistir.
 * - Suporte a importação de ficheiros locais (app Ficheiros no iPhone / Mac) e descarga direta
 *   por URL HTTPS em streaming com barra de progresso em tempo real e cancelamento (`AbortSignal`).
 * - Seleção automática da região `.pmtiles` mais específica para as coordenadas GPS atuais
 *   (ex.: transição Portugal Continental -> Extremadura -> Andaluzia).
 */

import { FileSource, PMTiles, Protocol } from 'pmtiles';
import type * as maplibregl from 'maplibre-gl';

export interface RegiaoOfflinePMTiles {
  id: string;
  nomeRegiao: string;
  nomeFicheiro: string;
  tamanhoBytes: number;
  dataImportacaoISO: string;
  bounds?: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  minZoom?: number;
  maxZoom?: number;
  origemPersistente: 'indexeddb' | 'sessao_ficheiros';
}

export interface PresetRegiaoIberia {
  id: string;
  nome: string;
  fileName: string;
  descricao: string;
  bboxCmd: string;
  tamanhoEstimado: string;
}

export const REGIOES_IBERIA_PRESETS: PresetRegiaoIberia[] = [
  {
    id: 'portugal',
    nome: 'Portugal Continental',
    fileName: 'portugal.pmtiles',
    descricao: 'Todo o território continental de Portugal (Norte a Algarve, Rinchoa e Milfontes)',
    bboxCmd: '--bbox=-9.55,36.95,-6.18,42.16 --maxzoom=14',
    tamanhoEstimado: '~275 MB',
  },
  {
    id: 'andaluzia',
    nome: 'Andaluzia (Espanha)',
    fileName: 'andaluzia.pmtiles',
    descricao: 'Sevilha, Córdoba, Málaga, Granada, Ronda, Cádiz e Huelva',
    bboxCmd: '--bbox=-7.55,35.98,-1.60,38.75 --maxzoom=14',
    tamanhoEstimado: '~260 MB',
  },
  {
    id: 'extremadura',
    nome: 'Extremadura (Espanha)',
    fileName: 'extremadura.pmtiles',
    descricao: 'Zafra, Mérida, Badajoz, Cáceres e Serra de Gredos',
    bboxCmd: '--bbox=-7.55,37.90,-4.65,40.50 --maxzoom=14',
    tamanhoEstimado: '~95 MB',
  },
  {
    id: 'galiza',
    nome: 'Galiza (Espanha)',
    fileName: 'galiza.pmtiles',
    descricao: 'Vigo, Santiago de Compostela, A Coruña, Lugo e Ourense',
    bboxCmd: '--bbox=-9.32,41.80,-6.72,43.80 --maxzoom=14',
    tamanhoEstimado: '~125 MB',
  },
  {
    id: 'sul_franca',
    nome: 'Pirenéus & Sul de França',
    fileName: 'sul_franca.pmtiles',
    descricao: 'Pirenéus Atlânticos, Toulouse, Perpignan e Costa Mediterrânica',
    bboxCmd: '--bbox=-1.80,42.30,4.50,44.20 --maxzoom=14',
    tamanhoEstimado: '~290 MB',
  },
];

const DB_NAME = 'motoatlas3_offline_regions_db';
const STORE_NAME = 'pmtiles_regions';
const LISTA_REGIOES_KEY = 'motoatlas3_pmtiles_regioes_v1';
const CATALOGO_URLS_KEY = 'motoatlas3_pmtiles_urls_v1';
const REGIAO_ATIVA_KEY = 'motoatlas3_pmtiles_regiao_ativa_v1';

let pmtilesProtocolInstance: Protocol | null = null;
const archivesAtivos = new Map<string, PMTiles>();
let regioesCache: RegiaoOfflinePMTiles[] = [];
let initializationPromise: Promise<RegiaoOfflinePMTiles[]> | null = null;

function abrirDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível neste dispositivo.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir IndexedDB de mapas.'));
  });
}

async function guardarBlobRegiaoIDB(id: string, blob: Blob): Promise<void> {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Falha ao gravar blob .pmtiles em IndexedDB.'));
    };
  });
}

async function lerBlobRegiaoIDB(id: string): Promise<Blob | null> {
  try {
    const db = await abrirDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Blob) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

async function removerBlobRegiaoIDB(id: string): Promise<void> {
  try {
    const db = await abrirDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignora
  }
}

export function carregarUrlsCatalogoRegioes(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CATALOGO_URLS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function guardarUrlsCatalogoRegioes(urls: Record<string, string>): void {
  try {
    window.localStorage.setItem(CATALOGO_URLS_KEY, JSON.stringify(urls));
  } catch {
    // ignora
  }
}

export function obterRegiaoAtivaId(): string | null {
  try {
    return window.localStorage.getItem(REGIAO_ATIVA_KEY);
  } catch {
    return null;
  }
}

export function definirRegiaoAtivaId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(REGIAO_ATIVA_KEY, id);
    } else {
      window.localStorage.removeItem(REGIAO_ATIVA_KEY);
    }
  } catch {
    // ignora
  }
}

export function obterRegioesOfflineGuardadas(): RegiaoOfflinePMTiles[] {
  if (regioesCache.length > 0) return regioesCache;
  try {
    const raw = window.localStorage.getItem(LISTA_REGIOES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      regioesCache = parsed;
      return parsed;
    }
    return [];
  } catch {
    return [];
  }
}

function persistirMetadadosRegioes(lista: RegiaoOfflinePMTiles[]): void {
  regioesCache = lista;
  const apenasPersistentes = lista.filter((r) => r.origemPersistente === 'indexeddb');
  try {
    window.localStorage.setItem(LISTA_REGIOES_KEY, JSON.stringify(apenasPersistentes));
  } catch {
    // ignora em modo privado
  }
}

export function formatarTamanhoMB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

function inferirNomeRegiao(nomeFicheiro: string, nomeExplicit?: string): string {
  if (nomeExplicit && nomeExplicit.trim()) return nomeExplicit.trim();
  const base = nomeFicheiro.replace(/\.pmtiles$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Região Offline';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function garantirProtocoloRegistado(maplibreModule: typeof maplibregl): Protocol {
  if (!pmtilesProtocolInstance) {
    pmtilesProtocolInstance = new Protocol();
    maplibreModule.addProtocol('pmtiles', pmtilesProtocolInstance.tile);
  }
  return pmtilesProtocolInstance;
}

/**
 * Inicializa o protocolo `pmtiles://` no MapLibre GL e restaura todas as regiões
 * guardadas anteriormente no IndexedDB do iPhone (sem duplicar leitura em memória).
 */
export async function inicializarProtocoloPMTiles(
  maplibreModule: typeof maplibregl
): Promise<RegiaoOfflinePMTiles[]> {
  garantirProtocoloRegistado(maplibreModule);

  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    const metadados = obterRegioesOfflineGuardadas();
    const restauradas: RegiaoOfflinePMTiles[] = [];

    for (const meta of metadados) {
      if (archivesAtivos.has(meta.id)) {
        restauradas.push(meta);
        continue;
      }

      const blob = await lerBlobRegiaoIDB(meta.id);
      if (!blob) continue;

      try {
        // FileSource lê apenas os intervalos de bytes pedidos pelo MapLibre (range requests),
        // mantendo o consumo de RAM mínimo no Safari iOS 15.8.8 mesmo com ficheiros > 300 MB.
        const fileObj = new File([blob], meta.nomeFicheiro, {
          type: 'application/octet-stream',
        });
        const archive = new PMTiles(new FileSource(fileObj));
        await archive.getHeader();
        archivesAtivos.set(meta.id, archive);
        pmtilesProtocolInstance?.add(archive);
        restauradas.push(meta);
      } catch {
        // ignora registo corrompido
      }
    }

    persistirMetadadosRegioes(restauradas);
    return restauradas;
  })();

  try {
    return await initializationPromise;
  } finally {
    initializationPromise = null;
  }
}

/**
 * Valida o cabeçalho vetorial de um File `.pmtiles` e regista-o no protocolo ativo
 * e no IndexedDB persistente do dispositivo.
 */
export async function registarArquivoPMTilesRegiao(
  file: File,
  maplibreModule: typeof maplibregl,
  opcoes?: {
    regiaoId?: string;
    nomeRegiao?: string;
    onProgresso?: (msg: string) => void;
  }
): Promise<RegiaoOfflinePMTiles[]> {
  const protocol = garantirProtocoloRegistado(maplibreModule);

  opcoes?.onProgresso?.('A validar cabeçalho vetorial PMTiles...');
  const archive = new PMTiles(new FileSource(file));
  const header = await archive.getHeader();

  if (
    !Number.isFinite(header.minLon) ||
    !Number.isFinite(header.maxLon) ||
    header.minLon >= header.maxLon
  ) {
    throw new Error('O ficheiro selecionado não possui um cabeçalho PMTiles válido.');
  }

  const id =
    opcoes?.regiaoId || `reg_${file.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

  archivesAtivos.set(id, archive);
  protocol.add(archive);

  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // ignora
    }
  }

  let origemPersistente: 'indexeddb' | 'sessao_ficheiros' = 'sessao_ficheiros';
  try {
    opcoes?.onProgresso?.(
      `A gravar ${formatarTamanhoMB(file.size)} na memória offline do iPhone...`
    );
    await guardarBlobRegiaoIDB(id, file);
    origemPersistente = 'indexeddb';
  } catch {
    origemPersistente = 'sessao_ficheiros';
  }

  const novaRegiao: RegiaoOfflinePMTiles = {
    id,
    nomeRegiao: inferirNomeRegiao(file.name, opcoes?.nomeRegiao),
    nomeFicheiro: file.name,
    tamanhoBytes: file.size,
    dataImportacaoISO: new Date().toISOString(),
    bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    origemPersistente,
  };

  const existentes = obterRegioesOfflineGuardadas().filter((r) => r.id !== id);
  const atualizada = [novaRegiao, ...existentes];
  persistirMetadadosRegioes(atualizada);
  definirRegiaoAtivaId(novaRegiao.id);
  return atualizada;
}

/**
 * Descarrega um ficheiro regional `.pmtiles` diretamente a partir de um URL HTTPS
 * em streaming com atualização contínua de progresso (% e MB descarregados).
 */
export async function descarregarRegiaoPMTilesPorUrl(
  url: string,
  maplibreModule: typeof maplibregl,
  opcoes?: {
    regiaoId?: string;
    nomeRegiao?: string;
    signal?: AbortSignal;
    onProgresso?: (percentagem: number | null, textoEstado: string) => void;
  }
): Promise<RegiaoOfflinePMTiles[]> {
  const urlLimpo = url.trim();
  if (!urlLimpo.startsWith('http://') && !urlLimpo.startsWith('https://')) {
    throw new Error('Introduz um link HTTPS válido para o ficheiro .pmtiles.');
  }

  opcoes?.onProgresso?.(0, 'A ligar ao servidor de mapas...');
  const response = await fetch(urlLimpo, { signal: opcoes?.signal });
  if (!response.ok) {
    throw new Error(`O servidor devolveu erro HTTP ${response.status}.`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

  if (!response.body) {
    const blob = await response.blob();
    const nomeExtraido =
      urlLimpo.split('/').pop()?.split('?')[0] || `${opcoes?.regiaoId || 'regiao'}.pmtiles`;
    const file = new File(
      [blob],
      nomeExtraido.endsWith('.pmtiles') ? nomeExtraido : `${nomeExtraido}.pmtiles`,
      { type: 'application/octet-stream' }
    );
    return registarArquivoPMTilesRegiao(file, maplibreModule, {
      regiaoId: opcoes?.regiaoId,
      nomeRegiao: opcoes?.nomeRegiao,
      onProgresso: (msg) => opcoes?.onProgresso?.(100, msg),
    });
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytesRecebidos = 0;
  let ultimoReportMs = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      bytesRecebidos += value.byteLength;
      const now = performance.now();
      if (now - ultimoReportMs > 180) {
        ultimoReportMs = now;
        if (totalBytes > 0) {
          const pct = Math.min(99, Math.round((bytesRecebidos / totalBytes) * 100));
          opcoes?.onProgresso?.(
            pct,
            `A descarregar: ${pct}% (${formatarTamanhoMB(bytesRecebidos)} / ${formatarTamanhoMB(totalBytes)})`
          );
        } else {
          opcoes?.onProgresso?.(
            null,
            `A descarregar: ${formatarTamanhoMB(bytesRecebidos)} recebidos...`
          );
        }
      }
    }
  }

  const nomeExtraido =
    urlLimpo.split('/').pop()?.split('?')[0] || `${opcoes?.regiaoId || 'regiao'}.pmtiles`;
  const nomeFinal = nomeExtraido.endsWith('.pmtiles')
    ? nomeExtraido
    : `${nomeExtraido}.pmtiles`;
  const file = new File(chunks as BlobPart[], nomeFinal, {
    type: 'application/octet-stream',
  });

  return registarArquivoPMTilesRegiao(file, maplibreModule, {
    regiaoId: opcoes?.regiaoId,
    nomeRegiao: opcoes?.nomeRegiao,
    onProgresso: (msg) => opcoes?.onProgresso?.(100, msg),
  });
}

export async function removerRegiaoPMTiles(id: string): Promise<RegiaoOfflinePMTiles[]> {
  archivesAtivos.delete(id);
  await removerBlobRegiaoIDB(id);
  const restante = obterRegioesOfflineGuardadas().filter((r) => r.id !== id);
  persistirMetadadosRegioes(restante);
  if (obterRegiaoAtivaId() === id) {
    definirRegiaoAtivaId(restante[0]?.id ?? null);
  }
  return restante;
}

export function isPMTilesOfflineAtivo(): boolean {
  return archivesAtivos.size > 0 && regioesCache.length > 0;
}

/**
 * Seleciona automaticamente a região PMTiles correspondente às coordenadas GPS atuais
 * (ou a região manualmente marcada como ativa), devolvendo o nome do ficheiro.
 */
export function selecionarArquivoRegiaoParaPosicao(
  lat?: number,
  lng?: number,
  preferredFileName?: string | null
): string | null {
  if (regioesCache.length === 0) return null;

  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    const candidatas = regioesCache.filter((r) => {
      if (!r.bounds) return false;
      const [minLon, minLat, maxLon, maxLat] = r.bounds;
      return lng >= minLon && lng <= maxLon && lat >= minLat && lat <= maxLat;
    });

    if (candidatas.length > 0) {
      // Se a região preferida cobre a posição atual, dá-lhe prioridade
      if (preferredFileName) {
        const matchPref = candidatas.find((c) => c.nomeFicheiro === preferredFileName);
        if (matchPref) return matchPref.nomeFicheiro;
      }

      // Caso contrário, escolhe a região mais específica (menor bounding box)
      candidatas.sort((a, b) => {
        const areaA = a.bounds
          ? (a.bounds[2] - a.bounds[0]) * (a.bounds[3] - a.bounds[1])
          : Infinity;
        const areaB = b.bounds
          ? (b.bounds[2] - b.bounds[0]) * (b.bounds[3] - b.bounds[1])
          : Infinity;
        return areaA - areaB;
      });
      return candidatas[0].nomeFicheiro;
    }
  }

  if (preferredFileName) {
    const found = regioesCache.find((r) => r.nomeFicheiro === preferredFileName);
    if (found) return found.nomeFicheiro;
  }

  const activeId = obterRegiaoAtivaId();
  if (activeId) {
    const foundById = regioesCache.find((r) => r.id === activeId);
    if (foundById) return foundById.nomeFicheiro;
  }

  return regioesCache[0].nomeFicheiro;
}

export function getNomeArquivoPMTilesAtivo(): string {
  const activeId = obterRegiaoAtivaId();
  if (activeId) {
    const found = regioesCache.find((r) => r.id === activeId);
    if (found) return found.nomeFicheiro;
  }
  return regioesCache[0]?.nomeFicheiro || 'portugal.pmtiles';
}
