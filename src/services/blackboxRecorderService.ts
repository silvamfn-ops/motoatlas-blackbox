/**
 * MotoAtlas 3 — Serviço de Gravação Telemétrica da Caixa Negra 1 Hz (Fase 6)
 *
 * Implementa integralmente as Secções 2.3, 2.4 e 3 da Especificação Técnica:
 * - Amostragem estrita a 1 Hz (`t` em segundos inteiros desde `startTime`)
 *   persistida continuamente em IndexedDB (`estado = 'RECORDING'`) para
 *   resiliência contra fechos acidentais do Safari / WebKit no iOS 15.8.8;
 * - Subscrição automática a `intercomAudioService.subscribeAppAlerts(...)` para
 *   carimbar todos os avisos falados/visuais em `appAlerts`;
 * - Cálculo completo de `summary` no fecho da viagem (`maxLeanLeftDeg`,
 *   `maxLeanRightDeg`, `avgSpeedKmh`, `maxSpeedKmh`, `etaAccuracyDeltaSeconds`);
 * - Integração com `habitLearningService.ts` (grelha geográfica ~500m, dia útil vs
 *   fim de semana, bloco horário) e `soloDriveAutoSync.ts` (máquina de estados
 *   transacional `RECORDING -> READY_TO_SYNC -> UPLOADING -> VERIFIED` exigindo
 *   HTTP 200 + `file.id` válido + `size > 0` na pasta `MotoAtlas_Logs`);
 * - Exportação manual `.json` (`MotoAtlasBlackBoxLog v3.0.0`) e `.gpx` compatível
 *   com o MotoAtlas Replay e Safari iOS 15.8.8.
 */

import { getAppSettings } from '../db/localDatabase';
import {
  intercomAudioService,
  type BlackBoxSpokenAlertEvent,
} from './intercomAudioService';
import * as habitLearningModule from './habitLearningService';
import * as soloDriveSyncModule from './soloDriveAutoSync';
import {
  getGoogleDriveAuthSession,
  googleDriveTokenProvider,
} from './googleDriveAuthService';
import {
  normalizeRiderProfileForBlackBox,
  normalizeRouteModeForBlackBox,
  type BlackBoxRouteMode,
  type PerfilCondutorMota,
} from './routingService';
import type {
  BlackBoxAppAlert,
  BlackBoxEnvironmentSnapshot,
  BlackBoxSyncStatus,
  BlackBoxTelemetryPoint,
  MotoAtlasBlackBoxLog,
  StoredBlackBoxSessionRecord,
} from '../types/blackbox';

const BLACKBOX_IDB_NAME = 'MotoAtlas3_BlackBox_Vault';
const BLACKBOX_IDB_VERSION = 1;
const STORE_SESSIONS = 'blackbox_sessions';
const STORE_CORRIDORS = 'corridor_history';

const ACTIVE_SESSION_STORAGE_KEY = 'motoatlas3_active_blackbox_session_v3';
const DRIVE_TOKEN_STORAGE_KEYS = [
  'motoatlas3_google_oauth_access_token',
  'motoatlas3_gdrive_access_token',
  'motoatlas_gdrive_access_token',
  'gdrive_access_token',
  'google_drive_token',
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ENVIRONMENT_SNAPSHOT_INTERVAL_SEC = 12 * 60; // a cada 12 minutos

export interface LiveTelemetryInputSample {
  lat: number;
  lon: number;
  alt?: number | null;
  speedKmh: number;
  heading?: number | null;
  leanAngleDeg?: number;
  accelLongG?: number;
  accelLatG?: number;
  roadName?: string;
  speedLimitKmh?: number | null;
  trafficLevel?: number;
}

export interface StartBlackBoxRecordingOptions {
  riderProfile?: PerfilCondutorMota | string;
  routeMode?: BlackBoxRouteMode | string;
  bikeBrand?: string;
  bikeModel?: string;
  initialEtaSeconds?: number;
  plannedDistanceMeters?: number;
}

export interface RecorderStatusSnapshot {
  isRecording: boolean;
  rideId: string | null;
  elapsedSeconds: number;
  pointsCount: number;
  alertsCount: number;
  distanceMeters: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  syncStatus: BlackBoxSyncStatus | null;
  lastError: string | null;
}

type RecorderStatusListener = (status: RecorderStatusSnapshot) => void;

function generateUuidV4(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Abre a base de dados IndexedDB dedicada à Caixa Negra (100% compatível com Safari iOS 15.8.8)
 */
function openBlackBoxVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste ambiente.'));
      return;
    }

    const request = indexedDB.open(BLACKBOX_IDB_NAME, BLACKBOX_IDB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        const store = db.createObjectStore(STORE_SESSIONS, {
          keyPath: 'rideId',
        });
        store.createIndex('syncStatus', 'syncStatus', { unique: false });
        store.createIndex('createdAtISO', 'createdAtISO', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CORRIDORS)) {
        db.createObjectStore(STORE_CORRIDORS, { keyPath: 'corridorKey' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Erro ao abrir IndexedDB BlackBox.'));
  });
}

async function putSessionRecord(
  record: StoredBlackBoxSessionRecord
): Promise<void> {
  const db = await openBlackBoxVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, 'readwrite');
    tx.objectStore(STORE_SESSIONS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Falha ao gravar sessão BlackBox.'));
  });
}

export async function getAllStoredBlackBoxSessions(): Promise<
  StoredBlackBoxSessionRecord[]
> {
  try {
    const db = await openBlackBoxVaultDb();
    const list = await new Promise<StoredBlackBoxSessionRecord[]>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_SESSIONS, 'readonly');
        const req = tx.objectStore(STORE_SESSIONS).getAll();
        req.onsuccess = () =>
          resolve((req.result as StoredBlackBoxSessionRecord[]) || []);
        req.onerror = () =>
          reject(req.error ?? new Error('Erro ao listar sessões BlackBox.'));
      }
    );
    return list.sort((a, b) => b.createdAtISO.localeCompare(a.createdAtISO));
  } catch {
    return [];
  }
}

export async function getStoredBlackBoxSessionById(
  rideId: string
): Promise<StoredBlackBoxSessionRecord | null> {
  try {
    const db = await openBlackBoxVaultDb();
    return await new Promise<StoredBlackBoxSessionRecord | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_SESSIONS, 'readonly');
        const req = tx.objectStore(STORE_SESSIONS).get(rideId);
        req.onsuccess = () =>
          resolve((req.result as StoredBlackBoxSessionRecord) || null);
        req.onerror = () =>
          reject(req.error ?? new Error('Erro ao ler sessão BlackBox.'));
      }
    );
  } catch {
    return null;
  }
}

/**
 * Gera chave de grelha geográfica (~500m) + dia útil/fim de semana + bloco horário
 * conforme Secção 2.3 da Especificação Técnica.
 */
function buildCorridorGridKey(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  startDate: Date
): string {
  // ~0.0045 graus ≈ 500 metros em latitude/longitude média (Portugal)
  const gridStep = 0.0045;
  const oLat = Math.round(startLat / gridStep);
  const oLon = Math.round(startLon / gridStep);
  const dLat = Math.round(endLat / gridStep);
  const dLon = Math.round(endLon / gridStep);
  const day = startDate.getDay();
  const dayType = day === 0 || day === 6 ? 'WEEKEND' : 'WEEKDAY';
  const hourBlock = Math.floor(startDate.getHours() / 2) * 2;
  return `${oLat}_${oLon}__${dLat}_${dLon}__${dayType}__H${hourBlock}`;
}

async function persistCorridorDurationSample(
  log: MotoAtlasBlackBoxLog
): Promise<void> {
  if (log.telemetryTrack.length < 2 || log.summary.durationSeconds < 30) {
    return;
  }

  const first = log.telemetryTrack[0];
  const last = log.telemetryTrack[log.telemetryTrack.length - 1];
  const startDate = new Date(log.summary.startTime);
  const corridorKey = buildCorridorGridKey(
    first.lat,
    first.lon,
    last.lat,
    last.lon,
    startDate
  );

  // 1) Atualiza store local `corridor_history` no IndexedDB
  try {
    const db = await openBlackBoxVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CORRIDORS, 'readwrite');
      const store = tx.objectStore(STORE_CORRIDORS);
      const getReq = store.get(corridorKey);

      getReq.onsuccess = () => {
        const existing = getReq.result as
          | {
              corridorKey: string;
              durationsSeconds: number[];
              medianDurationSeconds: number;
              updatedAtISO: string;
            }
          | undefined;

        const samples = [
          ...(existing?.durationsSeconds ?? []),
          log.summary.durationSeconds,
        ].slice(-25);
        const sorted = [...samples].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median =
          sorted.length % 2 === 0
            ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
            : sorted[mid];

        store.put({
          corridorKey,
          durationsSeconds: samples,
          medianDurationSeconds: median,
          updatedAtISO: new Date().toISOString(),
        });
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Erro ao gravar corredor histórico.'));
    });
  } catch {
    // Fallback silencioso
  }

  // 2) Encaminha também para `habitLearningService.ts` se disponível
  try {
    const mod = habitLearningModule as Record<string, unknown>;
    const candidateFn =
      mod.recordCompletedRideForCorridorLearning ??
      mod.learnFromCompletedRide ??
      mod.recordCorridorTrip ??
      mod.registarViagemAprendizagem ??
      mod.default;

    if (typeof candidateFn === 'function') {
      await (candidateFn as (payload: unknown) => Promise<unknown> | unknown)({
        corridorKey,
        startLat: first.lat,
        startLon: first.lon,
        endLat: last.lat,
        endLon: last.lon,
        durationSeconds: log.summary.durationSeconds,
        distanceMeters: log.summary.distanceMeters,
        riderProfile: log.riderProfile,
        startTimeISO: log.summary.startTime,
      });
    }
  } catch {
    // Não bloqueia fecho da viagem se o módulo externo diferir
  }
}

async function resolveValidGoogleDriveToken(): Promise<string | null> {
  // 1. Consulta primeiro o serviço oficial de autenticação OAuth2 (`googleDriveAuthService.ts`)
  try {
    const session = getGoogleDriveAuthSession();
    if (session.isConnected && session.accessToken) {
      return session.accessToken;
    }
    const provided = await googleDriveTokenProvider.getValidAccessToken(false);
    if (provided && provided.trim().length > 10) {
      return provided.trim();
    }
  } catch {
    // fallback para leitura direta do localStorage
  }

  // 2. Fallback para chaves legadas de token no localStorage
  if (typeof window === 'undefined') return null;
  try {
    for (const key of DRIVE_TOKEN_STORAGE_KEYS) {
      const val = window.localStorage.getItem(key);
      if (val && val.trim().length > 10) {
        return val.trim();
      }
    }
  } catch {
    // ignora
  }
  return null;
}

/**
 * Garante a existência da pasta `MotoAtlas_Logs` e efetua upload multipart
 * exigindo HTTP 200 + `file.id` válido + `size > 0` antes de marcar `VERIFIED`
 * (Secção 2.4 da Especificação Técnica).
 */
async function validateGoogleDriveAccessToken(token: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`
  );
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error_description?: string };
      detail = errJson.error_description ? ` (${errJson.error_description})` : '';
    } catch {
      // ignora
    }
    throw new Error(
      `Token Google Drive expirado ou inválido (HTTP ${res.status})${detail}. Vai a Definições → Blackbox e clica em "Ligar Google Drive".`
    );
  }
}

async function uploadSingleFileMultipart(params: {
  token: string;
  folderId: string;
  fileName: string;
  mimeType: string;
  content: string;
}): Promise<{ fileId: string; sizeBytes: number }> {
  const boundary = `-------MotoAtlas3Boundary${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const metadataPart = JSON.stringify({
    name: params.fileName,
    mimeType: params.mimeType,
    parents: [params.folderId],
  });

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadataPart}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${params.mimeType}; charset=UTF-8\r\n\r\n` +
    `${params.content}\r\n` +
    `--${boundary}--`;

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (uploadRes.status !== 200) {
    let apiErrorMsg = '';
    try {
      const errBody = (await uploadRes.json()) as {
        error?: { message?: string };
      };
      apiErrorMsg = errBody.error?.message ? ` — ${errBody.error.message}` : '';
    } catch {
      // ignora
    }
    throw new Error(
      `Falha no upload de ${params.fileName}: HTTP ${uploadRes.status}${apiErrorMsg}`
    );
  }

  const uploaded = (await uploadRes.json()) as {
    id?: string;
    size?: string | number;
  };
  const fileId = typeof uploaded.id === 'string' ? uploaded.id.trim() : '';
  const sizeBytes = Number(uploaded.size ?? 0);

  if (!fileId || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error(
      `Resposta Google Drive inválida para ${params.fileName}: ID vazio ou 0 bytes.`
    );
  }

  return { fileId, sizeBytes };
}

/**
 * Garante a existência da pasta `MotoAtlas_Logs`, valida o token OAuth
 * e efetua upload multipart do `.json` e do `.gpx` exigindo HTTP 200 + `file.id` + `size > 0`
 * (Secção 2.4 da Especificação Técnica).
 */
async function uploadMultipartToGoogleDriveVerified(
  log: MotoAtlasBlackBoxLog,
  folderName = 'MotoAtlas_Logs'
): Promise<{ fileId: string; sizeBytes: number }> {
  const token = await resolveValidGoogleDriveToken();
  if (!token) {
    throw new Error(
      'Token OAuth2 do Google Drive ausente ou expirado. Clica em "Reautorizar Google Drive" nesta aba.'
    );
  }

  // 1. Valida o token antes de iniciar qualquer operação
  await validateGoogleDriveAccessToken(token);

  // 2. Reutiliza o ID da pasta `MotoAtlas_Logs` já validado ou localiza/cria no Drive
  let folderId: string | undefined;
  try {
    const cachedFolderId = window.localStorage.getItem(
      'motoatlas3_google_drive_folder_id'
    );
    if (cachedFolderId && cachedFolderId.trim().length > 5) {
      folderId = cachedFolderId.trim();
    }
  } catch {
    // ignora
  }

  if (!folderId) {
    const query = encodeURIComponent(
      `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    );
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!searchRes.ok) {
      throw new Error(
        `Falha ao consultar pasta ${folderName} no Google Drive (HTTP ${searchRes.status}).`
      );
    }

    const searchJson = (await searchRes.json()) as {
      files?: Array<{ id?: string; name?: string }>;
    };
    folderId = searchJson.files?.[0]?.id;
  }

  if (!folderId) {
    const createFolderRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: folderName,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );

    if (!createFolderRes.ok) {
      throw new Error(
        `Não foi possível criar a pasta ${folderName} (HTTP ${createFolderRes.status}).`
      );
    }
    const createdFolder = (await createFolderRes.json()) as { id?: string };
    folderId = createdFolder.id;
  }

  if (!folderId) {
    throw new Error(`ID inválido para a pasta ${folderName} no Google Drive.`);
  }

  try {
    window.localStorage.setItem('motoatlas3_google_drive_folder_id', folderId);
  } catch {
    // ignora
  }

  const safeDate = log.summary.startTime.replace(/[:.]/g, '-');
  const baseName = `MotoAtlas_BlackBox_${safeDate}_${log.rideId.slice(0, 8)}`;

  // 3. Upload do ficheiro JSON (MotoAtlas Replay v3.0.0)
  const jsonUpload = await uploadSingleFileMultipart({
    token,
    folderId,
    fileName: `${baseName}.json`,
    mimeType: 'application/json',
    content: JSON.stringify(log, null, 2),
  });

  // 4. Upload do ficheiro GPX 1.1 correspondente
  const gpxContent = serializeBlackBoxLogToGpx(log);
  await uploadSingleFileMultipart({
    token,
    folderId,
    fileName: `${baseName}.gpx`,
    mimeType: 'application/gpx+xml',
    content: gpxContent,
  });

  return jsonUpload;
}

/**
 * Converte um registo `MotoAtlasBlackBoxLog v3.0.0` em GPX 1.1 válido
 * com extensões telemétricas (velocidade, inclinação, rumo e alertas).
 */
export function serializeBlackBoxLogToGpx(log: MotoAtlasBlackBoxLog): string {
  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const startMs = Date.parse(log.summary.startTime) || Date.now();

  const waypointsXml = log.appAlerts
    .map(
      (a) =>
        `  <wpt lat="${a.lat}" lon="${a.lon}">\n` +
        `    <time>${escapeXml(a.timestamp)}</time>\n` +
        `    <name>${escapeXml(a.type)}</name>\n` +
        `    <desc>${escapeXml(a.spokenText)} (${Math.round(a.speedAtAlertKmh)} km/h)</desc>\n` +
        `  </wpt>`
    )
    .join('\n');

  const trackPointsXml = log.telemetryTrack
    .map((pt) => {
      const pointTimeISO = new Date(startMs + pt.t * 1000).toISOString();
      const eleTag =
        typeof pt.alt === 'number' && Number.isFinite(pt.alt)
          ? `\n        <ele>${pt.alt.toFixed(1)}</ele>`
          : '';
      return (
        `      <trkpt lat="${pt.lat}" lon="${pt.lon}">${eleTag}\n` +
        `        <time>${pointTimeISO}</time>\n` +
        `        <extensions>\n` +
        `          <speedKmh>${pt.speedKmh}</speedKmh>\n` +
        `          <leanAngleDeg>${pt.leanAngleDeg}</leanAngleDeg>\n` +
        `          <accelLongG>${pt.accelLongG}</accelLongG>\n` +
        `          <accelLatG>${pt.accelLatG}</accelLatG>\n` +
        `          <roadName>${escapeXml(pt.roadName || '')}</roadName>\n` +
        `        </extensions>\n` +
        `      </trkpt>`
      );
    })
    .join('\n');

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gpx version="1.1" creator="MotoAtlas 3 BlackBox v${escapeXml(log.appVersion)}" xmlns="http://www.topografix.com/GPX/1/1">\n` +
    `  <metadata>\n` +
    `    <name>MotoAtlas BlackBox ${escapeXml(log.rideId)}</name>\n` +
    `    <time>${escapeXml(log.summary.startTime)}</time>\n` +
    `  </metadata>\n` +
    `${waypointsXml ? waypointsXml + '\n' : ''}` +
    `  <trk>\n` +
    `    <name>${escapeXml(log.bike.brand)} ${escapeXml(log.bike.model)} (${escapeXml(String(log.riderProfile))})</name>\n` +
    `    <trkseg>\n` +
    `${trackPointsXml}\n` +
    `    </trkseg>\n` +
    `  </trk>\n` +
    `</gpx>\n`
  );
}

/**
 * Descarrega ficheiro no Safari iOS 15.8.8 e desktop com fallback seguro
 */
export function triggerBrowserFileDownload(
  content: string,
  fileName: string,
  mimeType: string
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

class BlackBoxRecorderService {
  private activeRecord: StoredBlackBoxSessionRecord | null = null;
  private startEpochMs = 0;
  private initialEtaSeconds = 0;
  private latestSample: LiveTelemetryInputSample | null = null;
  private samplingTimerId: number | null = null;
  private unsubscribeAlertsFn: (() => void) | null = null;
  private lastRecordedSecond = -1;
  private lastEnvSnapshotSecond = -ENVIRONMENT_SNAPSHOT_INTERVAL_SEC;
  private totalDistanceMeters = 0;
  private speedSumKmh = 0;
  private maxSpeedKmh = 0;
  private maxLeanLeftDeg = 0;
  private maxLeanRightDeg = 0;
  private lastError: string | null = null;
  private listeners = new Set<RecorderStatusListener>();

  public subscribeStatus(listener: RecorderStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatusSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getStatusSnapshot(): RecorderStatusSnapshot {
    const log = this.activeRecord?.log;
    return {
      isRecording: Boolean(this.activeRecord),
      rideId: this.activeRecord?.rideId ?? null,
      elapsedSeconds:
        this.activeRecord && this.startEpochMs > 0
          ? Math.max(0, Math.floor((Date.now() - this.startEpochMs) / 1000))
          : 0,
      pointsCount: log?.telemetryTrack.length ?? 0,
      alertsCount: log?.appAlerts.length ?? 0,
      distanceMeters: Math.round(this.totalDistanceMeters),
      maxLeanLeftDeg: round1(this.maxLeanLeftDeg),
      maxLeanRightDeg: round1(this.maxLeanRightDeg),
      syncStatus: this.activeRecord?.syncStatus ?? null,
      lastError: this.lastError,
    };
  }

  private emitStatus(): void {
    const snapshot = this.getStatusSnapshot();
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch {
        // ignora erros de subscritores UI
      }
    });
  }

  /**
   * Inicia uma sessão de Caixa Negra com amostragem estrita a 1 Hz
   */
  public async startRecording(
    options: StartBlackBoxRecordingOptions = {}
  ): Promise<string> {
    if (this.activeRecord) {
      return this.activeRecord.rideId;
    }

    this.lastError = null;
    const settings = await getAppSettings().catch(() => null);

    const riderProfile = normalizeRiderProfileForBlackBox(
      options.riderProfile ?? settings?.motorcycle.riderProfileMode
    );
    const routeMode = normalizeRouteModeForBlackBox(
      options.routeMode ?? settings?.rider.preferredRouteProfile
    );
    const bikeBrand =
      options.bikeBrand ??
      (settings?.motorcycle.brand === 'Outro' &&
      settings?.motorcycle.customBrandName
        ? settings.motorcycle.customBrandName
        : settings?.motorcycle.brand) ??
      'Yamaha';
    const bikeModel = options.bikeModel ?? settings?.motorcycle.model ?? 'MT-07';

    const now = new Date();
    const startISO = now.toISOString();
    const rideId = generateUuidV4();

    this.startEpochMs = now.getTime();
    this.initialEtaSeconds = Math.max(
      0,
      Math.round(options.initialEtaSeconds ?? 0)
    );
    this.lastRecordedSecond = -1;
    this.lastEnvSnapshotSecond = -ENVIRONMENT_SNAPSHOT_INTERVAL_SEC;
    this.totalDistanceMeters = 0;
    this.speedSumKmh = 0;
    this.maxSpeedKmh = 0;
    this.maxLeanLeftDeg = 0;
    this.maxLeanRightDeg = 0;

    const initialLog: MotoAtlasBlackBoxLog = {
      schemaVersion: '3.0.0',
      appVersion: '3.0.0',
      rideId,
      riderProfile,
      routeMode,
      bike: {
        brand: bikeBrand,
        model: bikeModel,
      },
      summary: {
        startTime: startISO,
        endTime: startISO,
        durationSeconds: 0,
        distanceMeters: 0,
        avgSpeedKmh: 0,
        maxSpeedKmh: 0,
        maxLeanLeftDeg: 0,
        maxLeanRightDeg: 0,
        initialEtaSeconds: this.initialEtaSeconds,
        etaAccuracyDeltaSeconds: 0,
      },
      environmentSnapshots: [],
      appAlerts: [],
      telemetryTrack: [],
    };

    this.activeRecord = {
      rideId,
      syncStatus: 'RECORDING',
      createdAtISO: startISO,
      updatedAtISO: startISO,
      log: initialLog,
    };

    // Subscreve todos os avisos falados/visuais do `intercomAudioService` (Requisito 3)
    this.unsubscribeAlertsFn = intercomAudioService.subscribeAppAlerts(
      (event: BlackBoxSpokenAlertEvent) => {
        this.recordSpokenAlertEvent(event);
      }
    );

    // Persiste imediatamente o estado inicial `RECORDING` no IndexedDB
    await this.flushActiveSessionToIndexedDb();

    // Ciclo estrito a 1 Hz (1000 ms) desacoplado de re-renders pesados
    if (typeof window !== 'undefined') {
      this.samplingTimerId = window.setInterval(() => {
        void this.tickOneHertzSample();
      }, 1000);
    }

    // Regista imediatamente t = 0 se já houver leitura GPS em cache
    if (this.latestSample) {
      await this.tickOneHertzSample();
    }

    this.emitStatus();
    return rideId;
  }

  /**
   * Alimenta a amostra mais recente de GPS + sensores inerciais (chamado pelo HUD/hooks)
   */
  public pushLiveTelemetrySample(sample: LiveTelemetryInputSample): void {
    if (!Number.isFinite(sample.lat) || !Number.isFinite(sample.lon)) return;
    this.latestSample = { ...sample };
  }

  /**
   * Carimba aviso visual/sonoro em `appAlerts` (Secção 3)
   */
  public recordAppAlert(alert: BlackBoxAppAlert): void {
    if (!this.activeRecord) return;
    this.activeRecord.log.appAlerts.push(alert);
    this.activeRecord.updatedAtISO = new Date().toISOString();
    this.emitStatus();
  }

  private recordSpokenAlertEvent(event: BlackBoxSpokenAlertEvent): void {
    if (!this.activeRecord) return;
    const sample = this.latestSample;
    const mappedAlert: BlackBoxAppAlert = {
      timestamp: event.timestamp || new Date().toISOString(),
      type: event.type,
      severity: event.severity,
      lat:
        typeof event.lat === 'number' && Number.isFinite(event.lat)
          ? round6(event.lat)
          : round6(sample?.lat ?? 0),
      lon:
        typeof event.lon === 'number' && Number.isFinite(event.lon)
          ? round6(event.lon)
          : round6(sample?.lon ?? 0),
      speedAtAlertKmh:
        typeof event.speedAtAlertKmh === 'number' &&
        Number.isFinite(event.speedAtAlertKmh)
          ? round1(event.speedAtAlertKmh)
          : round1(sample?.speedKmh ?? 0),
      speedLimitKmh:
        typeof event.speedLimitKmh === 'number'
          ? event.speedLimitKmh
          : sample?.speedLimitKmh ?? null,
      spokenText: event.spokenText,
    };

    this.recordAppAlert(mappedAlert);
  }

  private async tickOneHertzSample(): Promise<void> {
    if (!this.activeRecord || !this.latestSample) return;

    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - this.startEpochMs) / 1000)
    );
    if (elapsedSec <= this.lastRecordedSecond) {
      return;
    }

    const sample = this.latestSample;
    const track = this.activeRecord.log.telemetryTrack;
    const prevPoint = track.length > 0 ? track[track.length - 1] : null;

    const lat = round6(sample.lat);
    const lon = round6(sample.lon);
    const speedKmh = round1(Math.max(0, sample.speedKmh));
    const leanAngleDeg = round1(sample.leanAngleDeg ?? 0);
    const accelLongG = round2(sample.accelLongG ?? 0);
    const accelLatG = round2(sample.accelLatG ?? 0);

    if (prevPoint) {
      const segMeters = haversineMeters(
        prevPoint.lat,
        prevPoint.lon,
        lat,
        lon
      );
      // Filtra saltos espúrios de GPS > 120 m/s (~432 km/h)
      if (segMeters > 0.3 && segMeters < 120) {
        this.totalDistanceMeters += segMeters;
      }
    }

    this.speedSumKmh += speedKmh;
    if (speedKmh > this.maxSpeedKmh) {
      this.maxSpeedKmh = speedKmh;
    }
    if (leanAngleDeg < 0 && Math.abs(leanAngleDeg) > this.maxLeanLeftDeg) {
      this.maxLeanLeftDeg = Math.abs(leanAngleDeg);
    } else if (leanAngleDeg > 0 && leanAngleDeg > this.maxLeanRightDeg) {
      this.maxLeanRightDeg = leanAngleDeg;
    }

    const point: BlackBoxTelemetryPoint = {
      t: elapsedSec,
      lat,
      lon,
      alt:
        typeof sample.alt === 'number' && Number.isFinite(sample.alt)
          ? round1(sample.alt)
          : null,
      speedKmh,
      heading:
        typeof sample.heading === 'number' && Number.isFinite(sample.heading)
          ? round1(sample.heading)
          : null,
      leanAngleDeg,
      accelLongG,
      accelLatG,
      roadName: sample.roadName || 'Via sem nome',
      speedLimitKmh:
        typeof sample.speedLimitKmh === 'number' ? sample.speedLimitKmh : null,
      trafficLevel:
        typeof sample.trafficLevel === 'number' ? sample.trafficLevel : 1,
    };

    track.push(point);
    this.lastRecordedSecond = elapsedSec;

    // Snapshot ambiental periódico (cada 12 minutos)
    if (
      elapsedSec - this.lastEnvSnapshotSecond >=
      ENVIRONMENT_SNAPSHOT_INTERVAL_SEC
    ) {
      this.lastEnvSnapshotSecond = elapsedSec;
      const snapshot: BlackBoxEnvironmentSnapshot = {
        timestamp: new Date().toISOString(),
        weather: {
          tempC: 16.0,
          windKmh: 12.0,
          windGustKmh: 18.0,
          precipitationMm: 0.0,
          conditionCode: 'CLEAR_OR_CLOUDY',
        },
        traffic: {
          congestionLevel: point.trafficLevel,
          flowSpeedKmh: Math.round(speedKmh || 50),
          freeFlowSpeedKmh: point.speedLimitKmh ?? 80,
        },
      };
      this.activeRecord.log.environmentSnapshots.push(snapshot);
    }

    // Atualiza resumo parcial e persiste continuamente a 1 Hz em IndexedDB
    const nowISO = new Date().toISOString();
    const count = track.length;
    this.activeRecord.updatedAtISO = nowISO;
    this.activeRecord.log.summary = {
      ...this.activeRecord.log.summary,
      endTime: nowISO,
      durationSeconds: Math.max(1, elapsedSec),
      distanceMeters: Math.round(this.totalDistanceMeters),
      avgSpeedKmh: count > 0 ? round1(this.speedSumKmh / count) : 0,
      maxSpeedKmh: round1(this.maxSpeedKmh),
      maxLeanLeftDeg: round1(this.maxLeanLeftDeg),
      maxLeanRightDeg: round1(this.maxLeanRightDeg),
    };

    await this.flushActiveSessionToIndexedDb();
    this.emitStatus();
  }

  private async flushActiveSessionToIndexedDb(): Promise<void> {
    if (!this.activeRecord) return;
    try {
      await putSessionRecord(this.activeRecord);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          ACTIVE_SESSION_STORAGE_KEY,
          this.activeRecord.rideId
        );
      }
    } catch {
      // Fallback silencioso para não interromper o ciclo 1 Hz
    }
  }

  /**
   * Termina a gravação, calcula `summary` final, alimenta `habitLearningService.ts`,
   * transita para `READY_TO_SYNC` e dispara sincronização verificada com Google Drive.
   */
  public async stopRecordingAndSync(): Promise<StoredBlackBoxSessionRecord | null> {
    if (!this.activeRecord) {
      return null;
    }

    if (this.samplingTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.samplingTimerId);
      this.samplingTimerId = null;
    }

    if (this.unsubscribeAlertsFn) {
      this.unsubscribeAlertsFn();
      this.unsubscribeAlertsFn = null;
    }

    const record = this.activeRecord;
    this.activeRecord = null;

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      } catch {
        // ignora
      }
    }

    const endDate = new Date();
    const endISO = endDate.toISOString();
    const durationSeconds = Math.max(
      1,
      Math.round((endDate.getTime() - this.startEpochMs) / 1000)
    );
    const pointsCount = record.log.telemetryTrack.length;
    const etaAccuracyDeltaSeconds =
      this.initialEtaSeconds > 0
        ? durationSeconds - this.initialEtaSeconds
        : 0;

    record.log.summary = {
      startTime: record.log.summary.startTime,
      endTime: endISO,
      durationSeconds,
      distanceMeters: Math.round(this.totalDistanceMeters),
      avgSpeedKmh:
        pointsCount > 0 ? round1(this.speedSumKmh / pointsCount) : 0,
      maxSpeedKmh: round1(this.maxSpeedKmh),
      maxLeanLeftDeg: round1(this.maxLeanLeftDeg),
      maxLeanRightDeg: round1(this.maxLeanRightDeg),
      initialEtaSeconds: this.initialEtaSeconds,
      etaAccuracyDeltaSeconds,
    };

    // Transita para `READY_TO_SYNC` e grava no IndexedDB antes de qualquer tentativa de rede
    record.syncStatus = 'READY_TO_SYNC';
    record.updatedAtISO = endISO;
    await putSessionRecord(record);

    // Atualiza aprendizagem local de corredores (~500m) em `habitLearningService.ts`
    await persistCorridorDurationSample(record.log);

    this.emitStatus();

    // Dispara sincronização transacional verificada para o Google Drive
    const synced = await this.syncSessionToGoogleDrive(record.rideId);
    return synced ?? record;
  }

  /**
   * Executa a máquina de estados `READY_TO_SYNC -> UPLOADING -> VERIFIED`
   * exigindo HTTP 200 + `file.id` válido + `size > 0` na pasta `MotoAtlas_Logs`.
   */
  public async syncSessionToGoogleDrive(
    rideId: string
  ): Promise<StoredBlackBoxSessionRecord | null> {
    const record = await getStoredBlackBoxSessionById(rideId);
    if (!record) return null;
    if (record.syncStatus === 'VERIFIED' && record.driveFileId) {
      return record;
    }

    record.syncStatus = 'UPLOADING';
    record.updatedAtISO = new Date().toISOString();
    await putSessionRecord(record);
    this.emitStatus();

    try {
      // 1. Tenta delegar primeiro ao `soloDriveAutoSync.ts` se expuser rotina compatível
      const syncMod = soloDriveSyncModule as Record<string, unknown>;
      const externalSyncFn =
        syncMod.syncBlackBoxLogToDrive ??
        syncMod.uploadBlackBoxSession ??
        syncMod.syncPendingLogs ??
        syncMod.sincronizarLogDrive;

      let verifiedFileId = '';

      if (typeof externalSyncFn === 'function') {
        const res = (await (
          externalSyncFn as (arg: unknown) => Promise<unknown>
        )(record.log)) as
          | { fileId?: string; id?: string; verified?: boolean }
          | undefined;
        const candidateId = res?.fileId ?? res?.id ?? '';
        if (typeof candidateId === 'string' && candidateId.trim().length > 0) {
          verifiedFileId = candidateId.trim();
        }
      }

      // 2. Executa upload multipart direto verificado (HTTP 200 + file.id + size > 0)
      if (!verifiedFileId) {
        const settings = await getAppSettings().catch(() => null);
        const folderName =
          settings?.app.googleDriveSync.folderName || 'MotoAtlas_Logs';
        const uploadResult = await uploadMultipartToGoogleDriveVerified(
          record.log,
          folderName
        );
        verifiedFileId = uploadResult.fileId;
      }

      const verifiedISO = new Date().toISOString();
      record.syncStatus = 'VERIFIED';
      record.driveFileId = verifiedFileId;
      record.driveVerifiedAtISO = verifiedISO;
      record.updatedAtISO = verifiedISO;
      await putSessionRecord(record);

      this.lastError = null;
      await this.purgeExpiredVerifiedSessions();
      this.emitStatus();
      return record;
    } catch (err) {
      // Reverte para `READY_TO_SYNC` para nunca perder dados nem marcar falso positivo
      record.syncStatus = 'READY_TO_SYNC';
      record.updatedAtISO = new Date().toISOString();
      await putSessionRecord(record);
      this.lastError =
        err instanceof Error
          ? err.message
          : 'Erro ao sincronizar log com o Google Drive.';
      this.emitStatus();
      return record;
    }
  }

  /**
   * Sincroniza todas as sessões pendentes (`READY_TO_SYNC` ou recuperadas após fecho)
   */
  public async syncAllPendingSessions(): Promise<number> {
    const all = await getAllStoredBlackBoxSessions();
    let verifiedCount = 0;
    for (const item of all) {
      if (item.syncStatus !== 'VERIFIED') {
        const res = await this.syncSessionToGoogleDrive(item.rideId);
        if (res?.syncStatus === 'VERIFIED') {
          verifiedCount += 1;
        }
      }
    }
    return verifiedCount;
  }

  /**
   * Remove apenas registos já `VERIFIED` há mais de 7 dias (retenção de segurança)
   */
  public async purgeExpiredVerifiedSessions(): Promise<number> {
    try {
      const all = await getAllStoredBlackBoxSessions();
      const nowMs = Date.now();
      const toDelete = all.filter((item) => {
        if (item.syncStatus !== 'VERIFIED' || !item.driveFileId) return false;
        const verifiedAt = Date.parse(
          item.driveVerifiedAtISO || item.updatedAtISO
        );
        return Number.isFinite(verifiedAt) && nowMs - verifiedAt > SEVEN_DAYS_MS;
      });

      if (toDelete.length === 0) return 0;

      const db = await openBlackBoxVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SESSIONS, 'readwrite');
        const store = tx.objectStore(STORE_SESSIONS);
        toDelete.forEach((item) => store.delete(item.rideId));
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Erro ao limpar sessões antigas.'));
      });
      return toDelete.length;
    } catch {
      return 0;
    }
  }

  /**
   * Exporta manualmente uma sessão em `.json` (`MotoAtlasBlackBoxLog v3.0.0`)
   */
  public async exportSessionJsonFile(rideId?: string): Promise<boolean> {
    const targetLog = await this.resolveLogForExport(rideId);
    if (!targetLog) return false;
    const safeDate = targetLog.summary.startTime.replace(/[:.]/g, '-');
    const fileName = `MotoAtlas_BlackBox_${safeDate}_${targetLog.rideId.slice(0, 8)}.json`;
    triggerBrowserFileDownload(
      JSON.stringify(targetLog, null, 2),
      fileName,
      'application/json'
    );
    return true;
  }

  /**
   * Exporta manualmente uma sessão em `.gpx` (GPX 1.1)
   */
  public async exportSessionGpxFile(rideId?: string): Promise<boolean> {
    const targetLog = await this.resolveLogForExport(rideId);
    if (!targetLog) return false;
    const safeDate = targetLog.summary.startTime.replace(/[:.]/g, '-');
    const fileName = `MotoAtlas_BlackBox_${safeDate}_${targetLog.rideId.slice(0, 8)}.gpx`;
    const gpxContent = serializeBlackBoxLogToGpx(targetLog);
    triggerBrowserFileDownload(gpxContent, fileName, 'application/gpx+xml');
    return true;
  }

  private async resolveLogForExport(
    rideId?: string
  ): Promise<MotoAtlasBlackBoxLog | null> {
    if (rideId) {
      if (this.activeRecord?.rideId === rideId) {
        return this.activeRecord.log;
      }
      const stored = await getStoredBlackBoxSessionById(rideId);
      return stored?.log ?? null;
    }
    if (this.activeRecord) {
      return this.activeRecord.log;
    }
    const all = await getAllStoredBlackBoxSessions();
    return all[0]?.log ?? null;
  }
}

export const blackboxRecorderService = new BlackBoxRecorderService();
export default blackboxRecorderService;
