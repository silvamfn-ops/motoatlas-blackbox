/**
 * MotoAtlas 3 — Sincronização Blindada com o Google Drive (Ponto 2.4) & Contrato Secção 3
 *
 * Premissas Inegociáveis cumpridas:
 * - Compatível estritamente com Safari / WebKit iOS 15.8.8 (fetch padrão + multipart manual,
 *   IndexedDB nativo e fallback seguro de UUIDv4 sem depender de `crypto.randomUUID()`).
 * - Arquitetura Local-First: gravação contínua a 1 Hz em IndexedDB (`RECORDING`), resistente a
 *   fecho acidental do Safari.
 * - Máquina de Estados Transacional:
 *   `RECORDING` -> `READY_TO_SYNC` -> `UPLOADING` -> `VERIFIED`.
 * - O registo local SÓ é marcado como `VERIFIED` (e elegível para limpeza após retenção de 7 dias)
 *   depois de a API do Google Drive devolver `HTTP 200` com um `file.id` válido e tamanho > 0 bytes.
 * - Exporta JSON estritamente conforme ao contrato `MotoAtlasBlackBoxLog v3.0` (e `.gpx` opcional)
 *   para a pasta `MotoAtlas_Logs` no Google Drive do utilizador.
 */

import type {
  BlackBoxAppAlert,
  BlackBoxEnvironmentSnapshot,
  BlackBoxSummary,
  BlackBoxSyncState,
  BlackBoxTelemetryPoint,
  MotoAtlasBlackBoxLogV3,
  StoredBlackBoxRideRecord,
} from '../types/blackboxLog';
import type { MotoAtlasSettings } from '../types/settings';

const VAULT_DB_NAME = 'motoatlas_blackbox_vault_v3';
const VAULT_DB_VERSION = 1;
const RIDES_STORE_NAME = 'blackbox_rides';
const DRIVE_FOLDER_NAME = 'MotoAtlas_Logs';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface OAuthTokenProvider {
  getValidAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
}

export interface SyncCycleReport {
  processed: number;
  verified: number;
  failed: number;
  purgedExpired: number;
  details: Array<{
    rideId: string;
    state: BlackBoxSyncState;
    driveFileId?: string;
    error?: string;
  }>;
}

/**
 * Gerador UUIDv4 compatível com Safari iOS 15.8.8 (mesmo em contexto HTTP ou WebView).
 */
export function generateSafeUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
    .slice(6, 8)
    .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

function openBlackBoxVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível no dispositivo.'));
      return;
    }

    const request = window.indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RIDES_STORE_NAME)) {
        const store = db.createObjectStore(RIDES_STORE_NAME, { keyPath: 'rideId' });
        store.createIndex('by_state', 'state', { unique: false });
        store.createIndex('by_createdAt', 'createdAtISO', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Erro ao abrir cofre IndexedDB da Caixa Negra.'));
  });
}

async function getRideRecord(rideId: string): Promise<StoredBlackBoxRideRecord | null> {
  const db = await openBlackBoxVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RIDES_STORE_NAME, 'readonly');
    const store = tx.objectStore(RIDES_STORE_NAME);
    const req = store.get(rideId);
    req.onsuccess = () => resolve((req.result as StoredBlackBoxRideRecord) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Erro ao ler viagem do cofre.'));
  });
}

async function putRideRecord(record: StoredBlackBoxRideRecord): Promise<StoredBlackBoxRideRecord> {
  const db = await openBlackBoxVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RIDES_STORE_NAME, 'readwrite');
    const store = tx.objectStore(RIDES_STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error ?? new Error('Erro ao guardar viagem no cofre.'));
  });
}

export async function listAllStoredRides(): Promise<StoredBlackBoxRideRecord[]> {
  try {
    const db = await openBlackBoxVault();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(RIDES_STORE_NAME, 'readonly');
      const store = tx.objectStore(RIDES_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as StoredBlackBoxRideRecord[]) || [];
        items.sort((a, b) => b.createdAtISO.localeCompare(a.createdAtISO));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

/**
 * Normaliza e valida um objeto garantindo 100% de conformidade com o contrato
 * `MotoAtlasBlackBoxLog v3.0` (Secção 3) para leitura no MotoAtlas Replay.
 */
export function buildCompliantBlackBoxLogV3(
  raw: Partial<MotoAtlasBlackBoxLogV3> & { rideId: string }
): MotoAtlasBlackBoxLogV3 {
  const startTime = raw.summary?.startTime || new Date().toISOString();
  const endTime = raw.summary?.endTime || startTime;

  const track: BlackBoxTelemetryPoint[] = Array.isArray(raw.telemetryTrack)
    ? raw.telemetryTrack.map((pt, idx) => ({
        t: typeof pt.t === 'number' && Number.isFinite(pt.t) ? Math.round(pt.t) : idx,
        lat: Number(pt.lat ?? 0),
        lon: Number(pt.lon ?? 0),
        alt: Number(pt.alt ?? 0),
        speedKmh: Number(Number(pt.speedKmh ?? 0).toFixed(1)),
        heading: Number(Number(pt.heading ?? 0).toFixed(1)),
        leanAngleDeg: Number(Number(pt.leanAngleDeg ?? 0).toFixed(1)),
        accelLongG: Number(Number(pt.accelLongG ?? 0).toFixed(2)),
        accelLatG: Number(Number(pt.accelLatG ?? 0).toFixed(2)),
        roadName: String(pt.roadName ?? ''),
        speedLimitKmh: Number(pt.speedLimitKmh ?? 0),
        trafficLevel: Number(pt.trafficLevel ?? 0),
      }))
    : [];

  const envSnapshots: BlackBoxEnvironmentSnapshot[] = Array.isArray(
    raw.environmentSnapshots
  )
    ? raw.environmentSnapshots.map((snap) => ({
        timestamp: snap.timestamp || startTime,
        weather: {
          tempC: Number(snap.weather?.tempC ?? 0),
          windKmh: Number(snap.weather?.windKmh ?? 0),
          windGustKmh: Number(snap.weather?.windGustKmh ?? 0),
          precipitationMm: Number(snap.weather?.precipitationMm ?? 0),
          conditionCode: String(snap.weather?.conditionCode ?? 'UNKNOWN'),
        },
        traffic: {
          congestionLevel: Number(snap.traffic?.congestionLevel ?? 0),
          flowSpeedKmh: Number(snap.traffic?.flowSpeedKmh ?? 0),
          freeFlowSpeedKmh: Number(snap.traffic?.freeFlowSpeedKmh ?? 0),
        },
      }))
    : [];

  const alerts: BlackBoxAppAlert[] = Array.isArray(raw.appAlerts)
    ? raw.appAlerts.map((al) => ({
        timestamp: al.timestamp || startTime,
        type: String(al.type ?? 'INFO'),
        severity: String(al.severity ?? 'INFO'),
        lat: Number(al.lat ?? 0),
        lon: Number(al.lon ?? 0),
        speedAtAlertKmh: Number(Number(al.speedAtAlertKmh ?? 0).toFixed(1)),
        speedLimitKmh: Number(al.speedLimitKmh ?? 0),
        spokenText: String(al.spokenText ?? ''),
      }))
    : [];

  const durationSeconds =
    typeof raw.summary?.durationSeconds === 'number' && raw.summary.durationSeconds >= 0
      ? Math.round(raw.summary.durationSeconds)
      : track.length > 0
      ? track[track.length - 1].t
      : 0;

  const distanceMeters = Math.round(raw.summary?.distanceMeters ?? 0);
  const maxSpeedFromTrack = track.reduce((m, p) => Math.max(m, p.speedKmh), 0);
  const maxLeanLeftFromTrack = track.reduce(
    (m, p) => (p.leanAngleDeg < 0 ? Math.max(m, Math.abs(p.leanAngleDeg)) : m),
    0
  );
  const maxLeanRightFromTrack = track.reduce(
    (m, p) => (p.leanAngleDeg > 0 ? Math.max(m, p.leanAngleDeg) : m),
    0
  );

  const avgSpeedKmh =
    typeof raw.summary?.avgSpeedKmh === 'number'
      ? Number(raw.summary.avgSpeedKmh.toFixed(1))
      : durationSeconds > 0
      ? Number(((distanceMeters / 1000) / (durationSeconds / 3600)).toFixed(1))
      : 0;

  const initialEtaSeconds = Math.round(raw.summary?.initialEtaSeconds ?? durationSeconds);
  const etaAccuracyDeltaSeconds =
    typeof raw.summary?.etaAccuracyDeltaSeconds === 'number'
      ? Math.round(raw.summary.etaAccuracyDeltaSeconds)
      : durationSeconds - initialEtaSeconds;

  const summary: BlackBoxSummary = {
    startTime,
    endTime,
    durationSeconds,
    distanceMeters,
    avgSpeedKmh,
    maxSpeedKmh: Number(
      Math.max(raw.summary?.maxSpeedKmh ?? 0, maxSpeedFromTrack).toFixed(1)
    ),
    maxLeanLeftDeg: Number(
      Math.max(raw.summary?.maxLeanLeftDeg ?? 0, maxLeanLeftFromTrack).toFixed(1)
    ),
    maxLeanRightDeg: Number(
      Math.max(raw.summary?.maxLeanRightDeg ?? 0, maxLeanRightFromTrack).toFixed(1)
    ),
    initialEtaSeconds,
    etaAccuracyDeltaSeconds,
  };

  return {
    schemaVersion: '3.0.0',
    appVersion: '3.0.0',
    rideId: raw.rideId,
    riderProfile: raw.riderProfile || 'URBAN_RIDER',
    routeMode: raw.routeMode || 'FREE_RIDE',
    bike: {
      brand: raw.bike?.brand || 'Motociclo',
      model: raw.bike?.model || 'MotoAtlas Rider',
    },
    summary,
    environmentSnapshots: envSnapshots,
    appAlerts: alerts,
    telemetryTrack: track,
  };
}

/**
 * Gera um ficheiro GPX 1.1 válido a partir do `MotoAtlasBlackBoxLog v3.0` (exportação opcional).
 */
export function buildGpxFromBlackBoxLog(log: MotoAtlasBlackBoxLogV3): string {
  const startMs = Date.parse(log.summary.startTime) || Date.now();
  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const trkpts = log.telemetryTrack
    .map((pt) => {
      const pointTime = new Date(startMs + pt.t * 1000).toISOString();
      const speedMs = (pt.speedKmh / 3.6).toFixed(2);
      return [
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">`,
        `        <ele>${pt.alt.toFixed(1)}</ele>`,
        `        <time>${pointTime}</time>`,
        '        <extensions>',
        `          <speed>${speedMs}</speed>`,
        `          <course>${pt.heading.toFixed(1)}</course>`,
        `          <lean>${pt.leanAngleDeg.toFixed(1)}</lean>`,
        '        </extensions>',
        '      </trkpt>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="MotoAtlas 3 Blackbox v3.0.0" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(`MotoAtlas_${log.rideId}`)}</name>`,
    `    <time>${log.summary.startTime}</time>`,
    '  </metadata>',
    '  <trk>',
    `    <name>${escapeXml(`${log.bike.brand} ${log.bike.model} (${log.riderProfile})`)}</name>`,
    '    <trkseg>',
    trkpts,
    '    </trkseg>',
    '  </trk>',
    '</gpx>',
  ].join('\n');
}

/**
 * ESTADO 1 (`RECORDING`): Inicia uma nova sessão de Caixa Negra diretamente no IndexedDB.
 */
export async function startBlackBoxRecordingSession(params: {
  settings: MotoAtlasSettings;
  routeMode?: string;
  initialEtaSeconds?: number;
  initialEnvironment?: BlackBoxEnvironmentSnapshot;
}): Promise<StoredBlackBoxRideRecord> {
  const rideId = generateSafeUuidV4();
  const nowISO = new Date().toISOString();
  const riderProfile =
    params.settings.motorcycle.riderProfileMode === 'TOURING' ? 'TOURING' : 'URBAN_RIDER';

  const payload = buildCompliantBlackBoxLogV3({
    rideId,
    riderProfile,
    routeMode: params.routeMode || 'FREE_RIDE',
    bike: {
      brand: params.settings.motorcycle.brand,
      model: params.settings.motorcycle.model,
    },
    summary: {
      startTime: nowISO,
      endTime: nowISO,
      durationSeconds: 0,
      distanceMeters: 0,
      avgSpeedKmh: 0,
      maxSpeedKmh: 0,
      maxLeanLeftDeg: 0,
      maxLeanRightDeg: 0,
      initialEtaSeconds: params.initialEtaSeconds ?? 0,
      etaAccuracyDeltaSeconds: 0,
    },
    environmentSnapshots: params.initialEnvironment ? [params.initialEnvironment] : [],
    appAlerts: [],
    telemetryTrack: [],
  });

  const record: StoredBlackBoxRideRecord = {
    rideId,
    state: 'RECORDING',
    createdAtISO: nowISO,
    updatedAtISO: nowISO,
    verifiedAtISO: null,
    eligibleForPurgeAfterISO: null,
    driveFolderId: null,
    driveJsonFileId: null,
    driveGpxFileId: null,
    uploadedByteSize: 0,
    lastError: null,
    retryCount: 0,
    includeGpxExport: Boolean(params.settings.blackbox.exportGpxAlongsideJson),
    payload,
  };

  return putRideRecord(record);
}

/**
 * ESTADO 1 (`RECORDING`): Grava ponto telemétrico a 1 Hz (ou alerta / snapshot ambiental)
 * diretamente no IndexedDB para resistir a fecho acidental do Safari no iOS 15.8.8.
 */
export async function appendBlackBoxTelemetryTick(params: {
  rideId: string;
  point?: BlackBoxTelemetryPoint;
  alert?: BlackBoxAppAlert;
  environmentSnapshot?: BlackBoxEnvironmentSnapshot;
  incrementalDistanceMeters?: number;
}): Promise<void> {
  const existing = await getRideRecord(params.rideId);
  if (!existing || existing.state !== 'RECORDING') return;

  const nextPayload = { ...existing.payload };

  if (params.point) {
    nextPayload.telemetryTrack = [...nextPayload.telemetryTrack, params.point];
  }
  if (params.alert) {
    nextPayload.appAlerts = [...nextPayload.appAlerts, params.alert];
  }
  if (params.environmentSnapshot) {
    nextPayload.environmentSnapshots = [
      ...nextPayload.environmentSnapshots,
      params.environmentSnapshot,
    ];
  }
  if (
    typeof params.incrementalDistanceMeters === 'number' &&
    params.incrementalDistanceMeters > 0
  ) {
    nextPayload.summary = {
      ...nextPayload.summary,
      distanceMeters: Math.round(
        nextPayload.summary.distanceMeters + params.incrementalDistanceMeters
      ),
    };
  }

  existing.payload = nextPayload;
  existing.updatedAtISO = new Date().toISOString();
  await putRideRecord(existing);
}

/**
 * TRANSIÇÃO `RECORDING` -> `READY_TO_SYNC`:
 * Empacota a viagem concluída no schema `MotoAtlasBlackBoxLog v3.0` localmente no IndexedDB.
 */
export async function finalizeRideToReadyToSync(params: {
  rideId: string;
  endTimeISO?: string;
  totalDistanceMeters?: number;
  initialEtaSeconds?: number;
}): Promise<StoredBlackBoxRideRecord | null> {
  const existing = await getRideRecord(params.rideId);
  if (!existing) return null;

  const endTime = params.endTimeISO || new Date().toISOString();
  const startMs = Date.parse(existing.payload.summary.startTime) || Date.now();
  const endMs = Date.parse(endTime) || Date.now();
  const durationSeconds = Math.max(
    Math.round((endMs - startMs) / 1000),
    existing.payload.telemetryTrack.length > 0
      ? existing.payload.telemetryTrack[existing.payload.telemetryTrack.length - 1].t
      : 0
  );

  const normalizedPayload = buildCompliantBlackBoxLogV3({
    ...existing.payload,
    summary: {
      ...existing.payload.summary,
      endTime,
      durationSeconds,
      distanceMeters:
        typeof params.totalDistanceMeters === 'number'
          ? Math.round(params.totalDistanceMeters)
          : existing.payload.summary.distanceMeters,
      initialEtaSeconds:
        typeof params.initialEtaSeconds === 'number'
          ? Math.round(params.initialEtaSeconds)
          : existing.payload.summary.initialEtaSeconds,
    },
  });

  const updated: StoredBlackBoxRideRecord = {
    ...existing,
    state: 'READY_TO_SYNC',
    updatedAtISO: new Date().toISOString(),
    lastError: null,
    payload: normalizedPayload,
  };

  return putRideRecord(updated);
}

/**
 * Recupera sessões que ficaram em `RECORDING` ou presas em `UPLOADING` após fecho
 * inesperado do Safari iOS, promovendo-as com segurança para `READY_TO_SYNC`.
 */
export async function recoverInterruptedBlackBoxSessions(): Promise<number> {
  const all = await listAllStoredRides();
  let recoveredCount = 0;

  for (const ride of all) {
    if (ride.state === 'UPLOADING') {
      await putRideRecord({
        ...ride,
        state: 'READY_TO_SYNC',
        updatedAtISO: new Date().toISOString(),
        lastError: 'Envio interrompido anteriormente; reagendado automaticamente.',
      });
      recoveredCount++;
    } else if (ride.state === 'RECORDING') {
      const lastUpdateMs = Date.parse(ride.updatedAtISO) || 0;
      // Se não há ticks há mais de 3 minutos, fecha e empacota a gravação interrompida
      if (Date.now() - lastUpdateMs > 3 * 60 * 1000) {
        await finalizeRideToReadyToSync({ rideId: ride.rideId });
        recoveredCount++;
      }
    }
  }

  return recoveredCount;
}

/**
 * Garante a existência da pasta dedicada `MotoAtlas_Logs` na raiz do Google Drive do utilizador.
 */
async function ensureMotoAtlasLogsFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchResp = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!searchResp.ok) {
    throw new Error(`Falha ao pesquisar pasta ${DRIVE_FOLDER_NAME} (HTTP ${searchResp.status}).`);
  }

  const searchJson = (await searchResp.json()) as {
    files?: Array<{ id?: string; name?: string }>;
  };

  const existingFolderId = searchJson.files?.[0]?.id;
  if (existingFolderId) {
    return existingFolderId;
  }

  const createResp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createResp.ok) {
    throw new Error(`Falha ao criar pasta ${DRIVE_FOLDER_NAME} (HTTP ${createResp.status}).`);
  }

  const created = (await createResp.json()) as { id?: string };
  if (!created.id) {
    throw new Error(`Google Drive não devolveu id da pasta ${DRIVE_FOLDER_NAME}.`);
  }

  return created.id;
}

/**
 * Envia um ficheiro para o Google Drive via `uploadType=multipart` e valida estritamente:
 * - HTTP 200
 * - `file.id` não vazio
 * - `size > 0` bytes
 */
async function uploadMultipartFileAndVerify(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  mimeType: string;
  content: string;
}): Promise<{ fileId: string; verifiedSizeBytes: number }> {
  const { accessToken, folderId, fileName, mimeType, content } = params;
  const boundary = `motoatlas3_boundary_${Date.now()}_${Math.random().toString(16).slice(2)}`;

  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType,
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const uploadResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  // Regra de Ouro Secção 2.4: Só aceita HTTP 200 com file.id válido e tamanho > 0 bytes
  if (uploadResp.status !== 200) {
    throw new Error(`Upload rejeitado pelo Google Drive (HTTP ${uploadResp.status}).`);
  }

  const fileMeta = (await uploadResp.json()) as {
    id?: string;
    size?: string | number;
  };

  const fileId = typeof fileMeta.id === 'string' ? fileMeta.id.trim() : '';
  const verifiedSizeBytes = Number(fileMeta.size ?? 0);

  if (!fileId || !Number.isFinite(verifiedSizeBytes) || verifiedSizeBytes <= 0) {
    throw new Error(
      `Verificação falhou: Google Drive devolveu id="${fileId}" e size=${verifiedSizeBytes} bytes.`
    );
  }

  return { fileId, verifiedSizeBytes };
}

/**
 * TRANSIÇÃO `READY_TO_SYNC` -> `UPLOADING` -> `VERIFIED`:
 * Sincroniza uma viagem específica com o Google Drive na pasta `MotoAtlas_Logs`.
 */
export async function syncSingleRideToGoogleDrive(
  rideId: string,
  tokenProvider: OAuthTokenProvider
): Promise<StoredBlackBoxRideRecord> {
  const record = await getRideRecord(rideId);
  if (!record) {
    throw new Error(`Viagem ${rideId} não encontrada no cofre local.`);
  }

  if (record.state === 'VERIFIED' && record.driveJsonFileId && record.uploadedByteSize > 0) {
    return record;
  }

  // 1. Transição para `UPLOADING`
  const uploadingRecord: StoredBlackBoxRideRecord = {
    ...record,
    state: 'UPLOADING',
    updatedAtISO: new Date().toISOString(),
    lastError: null,
  };
  await putRideRecord(uploadingRecord);

  try {
    // 2. Validação prévia do token OAuth (com renovação silenciosa se expirado)
    let accessToken = await tokenProvider.getValidAccessToken(false);
    if (!accessToken) {
      accessToken = await tokenProvider.getValidAccessToken(true);
    }
    if (!accessToken) {
      throw new Error('Token OAuth Google Drive ausente ou expirado.');
    }

    // 3. Garante pasta `MotoAtlas_Logs` e valida contrato `MotoAtlasBlackBoxLog v3.0`
    const folderId = await ensureMotoAtlasLogsFolder(accessToken);
    const compliantJsonObj = buildCompliantBlackBoxLogV3(uploadingRecord.payload);
    const jsonString = JSON.stringify(compliantJsonObj, null, 2);

    const datePrefix = compliantJsonObj.summary.startTime
      .slice(0, 19)
      .replace(/[:T]/g, '-');
    const baseFileName = `MotoAtlas3_${datePrefix}_${compliantJsonObj.rideId.slice(0, 8)}`;

    // 4. Envio multipart do JSON v3.0 + verificação estrita HTTP 200 + id + size > 0
    const jsonUpload = await uploadMultipartFileAndVerify({
      accessToken,
      folderId,
      fileName: `${baseFileName}.json`,
      mimeType: 'application/json',
      content: jsonString,
    });

    // 5. Envio opcional do ficheiro `.gpx` complementar
    let gpxFileId: string | null = uploadingRecord.driveGpxFileId;
    if (uploadingRecord.includeGpxExport) {
      const gpxContent = buildGpxFromBlackBoxLog(compliantJsonObj);
      const gpxUpload = await uploadMultipartFileAndVerify({
        accessToken,
        folderId,
        fileName: `${baseFileName}.gpx`,
        mimeType: 'application/gpx+xml',
        content: gpxContent,
      });
      gpxFileId = gpxUpload.fileId;
    }

    // 6. Transição definitiva para `VERIFIED` com retenção local de segurança de 7 dias
    const verifiedAtISO = new Date().toISOString();
    const eligibleForPurgeAfterISO = new Date(
      Date.now() + SEVEN_DAYS_MS
    ).toISOString();

    const verifiedRecord: StoredBlackBoxRideRecord = {
      ...uploadingRecord,
      state: 'VERIFIED',
      updatedAtISO: verifiedAtISO,
      verifiedAtISO,
      eligibleForPurgeAfterISO,
      driveFolderId: folderId,
      driveJsonFileId: jsonUpload.fileId,
      driveGpxFileId: gpxFileId,
      uploadedByteSize: jsonUpload.verifiedSizeBytes,
      lastError: null,
      payload: compliantJsonObj,
    };

    return await putRideRecord(verifiedRecord);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido no envio Drive.';
    const failedRecord: StoredBlackBoxRideRecord = {
      ...uploadingRecord,
      state: 'READY_TO_SYNC',
      updatedAtISO: new Date().toISOString(),
      retryCount: uploadingRecord.retryCount + 1,
      lastError: message,
    };
    await putRideRecord(failedRecord);
    throw err;
  }
}

/**
 * Limpa do IndexedDB apenas registos que estejam em `VERIFIED` (com `driveJsonFileId`
 * e `uploadedByteSize > 0` confirmados) E cujo prazo de retenção de segurança de 7 dias
 * já tenha expirado.
 */
export async function purgeVerifiedRidesPastRetention(
  retentionDays = 7
): Promise<number> {
  const all = await listAllStoredRides();
  const db = await openBlackBoxVault();
  const nowMs = Date.now();
  const retentionMs = Math.max(7, retentionDays) * 24 * 60 * 60 * 1000;
  let purged = 0;

  for (const ride of all) {
    if (
      ride.state === 'VERIFIED' &&
      Boolean(ride.driveJsonFileId) &&
      ride.uploadedByteSize > 0 &&
      ride.verifiedAtISO
    ) {
      const verifiedMs = Date.parse(ride.verifiedAtISO);
      const deadlineMs = ride.eligibleForPurgeAfterISO
        ? Date.parse(ride.eligibleForPurgeAfterISO)
        : verifiedMs + retentionMs;

      if (Number.isFinite(deadlineMs) && nowMs >= deadlineMs) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(RIDES_STORE_NAME, 'readwrite');
          const req = tx.objectStore(RIDES_STORE_NAME).delete(ride.rideId);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
        purged++;
      }
    }
  }

  return purged;
}

/**
 * Executa um ciclo completo de sincronização em segundo plano:
 * 1) Recupera sessões interrompidas;
 * 2) Envia todas as viagens em `READY_TO_SYNC` para `MotoAtlas_Logs` no Google Drive;
 * 3) Purga apenas viagens `VERIFIED` com mais de 7 dias.
 */
export async function runSoloDriveAutoSyncCycle(
  tokenProvider: OAuthTokenProvider,
  retentionDays = 7
): Promise<SyncCycleReport> {
  await recoverInterruptedBlackBoxSessions();

  const allRides = await listAllStoredRides();
  const pending = allRides.filter((r) => r.state === 'READY_TO_SYNC');

  const report: SyncCycleReport = {
    processed: pending.length,
    verified: 0,
    failed: 0,
    purgedExpired: 0,
    details: [],
  };

  // Se estiver offline no Safari, não consome tentativas de retry
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return report;
  }

  for (const ride of pending) {
    try {
      const synced = await syncSingleRideToGoogleDrive(ride.rideId, tokenProvider);
      report.verified++;
      report.details.push({
        rideId: synced.rideId,
        state: synced.state,
        driveFileId: synced.driveJsonFileId ?? undefined,
      });
    } catch (err) {
      report.failed++;
      report.details.push({
        rideId: ride.rideId,
        state: 'READY_TO_SYNC',
        error: err instanceof Error ? err.message : 'Falha de sincronização',
      });
    }
  }

  report.purgedExpired = await purgeVerifiedRidesPastRetention(retentionDays);
  return report;
}
