/**
 * MotoAtlas 3 (MotoAtlas Blackbox) — Persistência Local-First (IndexedDB)
 * Wrapper nativo assíncrono 100% compatível com Safari iOS 15.8.8 e Android,
 * sem dependências externas (sem Supabase/Firebase).
 *
 * Object Stores:
 *  - blackbox_sessions : Sessões telemétricas 1 Hz resilientes a fechos abruptos e estado de upload Google Drive
 *  - saved_places      : Locais preferidos (Casa, Trabalho, etc.) e histórico de pesquisas com sucesso
 *  - corridor_history  : Memória local indexada por grelha geográfica (~500m), dia da semana e faixa horária (ETA inteligente)
 *  - app_settings      : Persistência das configurações do utilizador e perfil da mota
 */

export const MOTOATLAS_DB_NAME = 'motoatlas_blackbox_v3';
export const MOTOATLAS_DB_VERSION = 1;

export type DriveSyncStatus = 'local_only' | 'pending_upload' | 'uploading' | 'synced' | 'error';

export interface TelemetryFrame1Hz {
  ts: number; // Unix timestamp em ms
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  altitudeM: number | null;
  accuracyM: number;
  leanAngleDeg: number;
  accelG?: number;
}

export interface BlackboxSessionRecord {
  id: string;
  title: string;
  startedAt: number;
  updatedAt: number;
  endedAt: number | null;
  status: 'recording' | 'completed' | 'recovered';
  distanceKm: number;
  durationSec: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  maxLeanAngleDeg: number;
  frames: TelemetryFrame1Hz[];
  driveSyncStatus: DriveSyncStatus;
  driveFileId?: string;
  driveSyncedAt?: number;
  driveLastError?: string;
}

export type SavedPlaceCategory = 'home' | 'work' | 'favorite' | 'recent_search';

export interface SavedPlaceRecord {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: SavedPlaceCategory;
  useCount: number;
  lastUsedAt: number;
  createdAt: number;
}

export interface CorridorHistoryRecord {
  /** Chave composta: `${gridKey}_${dayOfWeek}_${hourBucket}` */
  corridorKey: string;
  /** Grelha geográfica ~500m (`latCell:lngCell`) */
  gridKey: string;
  /** 0 (Domingo) a 6 (Sábado) */
  dayOfWeek: number;
  /** Bloco horário 0..23 */
  hourBucket: number;
  sampleCount: number;
  avgSpeedKmh: number;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  /** Índice de fluidez/congestionamento observado (0 = parado, 1 = fluido) */
  fluidityScore: number;
  updatedAt: number;
}

export interface AppSettingsRecord {
  id: 'default';
  marcaMota: string;
  modeloMota: string;
  perfilConducao: 'standard' | 'urban_rider' | 'touring';
  estiloMapa: 'noite' | 'dia' | 'carta_militar';
  perspetivaMapa: '2d' | '3d_simples' | 'bird_view' | 'carta_militar';
  vozAtiva: boolean;
  alertaRadaresAtivo: boolean;
  alertaPontosNegrosAtivo: boolean;
  distanciaAlertaRadarM: number;
  gravacaoAutomaticaAoArrancar: boolean;
  autoUploadGoogleDrive: boolean;
  offlinePmtilesName: string | null;
  updatedAt: number;
}

export const DEFAULT_APP_SETTINGS: AppSettingsRecord = {
  id: 'default',
  marcaMota: '',
  modeloMota: '',
  perfilConducao: 'urban_rider',
  estiloMapa: 'noite',
  perspetivaMapa: '3d_simples',
  vozAtiva: true,
  alertaRadaresAtivo: true,
  alertaPontosNegrosAtivo: true,
  distanciaAlertaRadarM: 500,
  gravacaoAutomaticaAoArrancar: false,
  autoUploadGoogleDrive: false,
  offlinePmtilesName: null,
  updatedAt: Date.now(),
};

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Abre ou inicializa a base de dados IndexedDB de forma segura para Safari iOS 15.8.8.
 */
export function openLocalDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB não suportado neste ambiente.'));
      return;
    }

    const request = window.indexedDB.open(MOTOATLAS_DB_NAME, MOTOATLAS_DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // 1. Store: blackbox_sessions
      if (!db.objectStoreNames.contains('blackbox_sessions')) {
        const sessionStore = db.createObjectStore('blackbox_sessions', { keyPath: 'id' });
        sessionStore.createIndex('by_startedAt', 'startedAt', { unique: false });
        sessionStore.createIndex('by_status', 'status', { unique: false });
        sessionStore.createIndex('by_driveSyncStatus', 'driveSyncStatus', { unique: false });
      }

      // 2. Store: saved_places
      if (!db.objectStoreNames.contains('saved_places')) {
        const placesStore = db.createObjectStore('saved_places', { keyPath: 'id' });
        placesStore.createIndex('by_category', 'category', { unique: false });
        placesStore.createIndex('by_lastUsedAt', 'lastUsedAt', { unique: false });
      }

      // 3. Store: corridor_history
      if (!db.objectStoreNames.contains('corridor_history')) {
        const corridorStore = db.createObjectStore('corridor_history', {
          keyPath: 'corridorKey',
        });
        corridorStore.createIndex('by_gridKey', 'gridKey', { unique: false });
        corridorStore.createIndex('by_day_hour', ['dayOfWeek', 'hourBucket'], {
          unique: false,
        });
      }

      // 4. Store: app_settings
      if (!db.objectStoreNames.contains('app_settings')) {
        db.createObjectStore('app_settings', { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Erro ao abrir IndexedDB MotoAtlas.'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Abertura do IndexedDB bloqueada por outra aba.'));
    };
  });

  return dbPromise;
}

function execTransaction<T>(
  storeName: 'blackbox_sessions' | 'saved_places' | 'corridor_history' | 'app_settings',
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openLocalDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB abortada.'));
      })
  );
}

// ============================================================================
// 1. BLACKBOX_SESSIONS (Gravação 1 Hz resiliente + Sync Google Drive)
// ============================================================================

export async function createBlackboxSession(
  title?: string
): Promise<BlackboxSessionRecord> {
  const now = Date.now();
  const session: BlackboxSessionRecord = {
    id: `bbx_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title:
      title?.trim() ||
      `Viagem ${new Date(now).toLocaleDateString('pt-PT')} ${new Date(now).toLocaleTimeString(
        'pt-PT',
        { hour: '2-digit', minute: '2-digit' }
      )}`,
    startedAt: now,
    updatedAt: now,
    endedAt: null,
    status: 'recording',
    distanceKm: 0,
    durationSec: 0,
    maxSpeedKmh: 0,
    avgSpeedKmh: 0,
    maxLeanAngleDeg: 0,
    frames: [],
    driveSyncStatus: 'local_only',
  };

  await execTransaction('blackbox_sessions', 'put' in IDBObjectStore.prototype ? 'readwrite' : 'readwrite', (store) =>
    store.put(session)
  );
  return session;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Acrescenta um frame telemétrico a 1 Hz diretamente no IndexedDB.
 * Cada escrita faz commit imediato para resistir a fechos abruptos do Safari/browser.
 */
export async function appendTelemetryFrame1Hz(
  sessionId: string,
  frame: TelemetryFrame1Hz
): Promise<BlackboxSessionRecord | null> {
  const db = await openLocalDatabase();
  return new Promise<BlackboxSessionRecord | null>((resolve, reject) => {
    const tx = db.transaction('blackbox_sessions', 'readwrite');
    const store = tx.objectStore('blackbox_sessions');
    const getReq = store.get(sessionId);

    getReq.onsuccess = () => {
      const session = getReq.result as BlackboxSessionRecord | undefined;
      if (!session) {
        resolve(null);
        return;
      }

      const prevFrame =
        session.frames.length > 0 ? session.frames[session.frames.length - 1] : null;

      if (prevFrame) {
        const deltaKm = haversineKm(prevFrame.lat, prevFrame.lng, frame.lat, frame.lng);
        // Filtra saltos espúrios de GPS (> 300 km/h em 1s)
        if (deltaKm < 0.085) {
          session.distanceKm = Number((session.distanceKm + deltaKm).toFixed(4));
        }
      }

      session.frames.push(frame);
      session.updatedAt = frame.ts;
      session.durationSec = Math.max(
        session.frames.length,
        Math.round((frame.ts - session.startedAt) / 1000)
      );

      if (frame.speedKmh > session.maxSpeedKmh) {
        session.maxSpeedKmh = Math.round(frame.speedKmh);
      }

      const absLean = Math.abs(frame.leanAngleDeg);
      if (absLean > session.maxLeanAngleDeg) {
        session.maxLeanAngleDeg = Math.round(absLean);
      }

      if (session.durationSec > 0) {
        session.avgSpeedKmh = Math.round(
          (session.distanceKm / (session.durationSec / 3600)) * 10
        ) / 10;
      }

      const putReq = store.put(session);
      putReq.onsuccess = () => resolve(session);
      putReq.onerror = () => reject(putReq.error);
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

/**
 * Recupera sessões que ficaram em estado 'recording' após fecho inesperado do browser/iOS.
 */
export async function recoverInterruptedSessions(
  markPendingDriveUpload = false
): Promise<BlackboxSessionRecord[]> {
  const all = await listBlackboxSessions();
  const interrupted = all.filter((s) => s.status === 'recording');
  const recovered: BlackboxSessionRecord[] = [];

  for (const s of interrupted) {
    const updated: BlackboxSessionRecord = {
      ...s,
      status: 'recovered',
      endedAt: s.updatedAt || Date.now(),
      driveSyncStatus:
        markPendingDriveUpload && s.frames.length > 0 ? 'pending_upload' : s.driveSyncStatus,
    };
    await execTransaction('blackbox_sessions', 'readwrite', (store) => store.put(updated));
    recovered.push(updated);
  }

  return recovered;
}

export async function finalizeBlackboxSession(
  sessionId: string,
  queueForDriveUpload = false
): Promise<BlackboxSessionRecord | null> {
  const session = await execTransaction<BlackboxSessionRecord | undefined>(
    'blackbox_sessions',
    'readonly',
    (store) => store.get(sessionId)
  );
  if (!session) return null;

  const now = Date.now();
  const finalized: BlackboxSessionRecord = {
    ...session,
    status: 'completed',
    endedAt: now,
    updatedAt: now,
    driveSyncStatus: queueForDriveUpload ? 'pending_upload' : session.driveSyncStatus,
  };

  await execTransaction('blackbox_sessions', 'readwrite', (store) => store.put(finalized));
  return finalized;
}

export async function updateSessionDriveSync(
  sessionId: string,
  patch: {
    driveSyncStatus: DriveSyncStatus;
    driveFileId?: string;
    driveSyncedAt?: number;
    driveLastError?: string;
  }
): Promise<BlackboxSessionRecord | null> {
  const session = await execTransaction<BlackboxSessionRecord | undefined>(
    'blackbox_sessions',
    'readonly',
    (store) => store.get(sessionId)
  );
  if (!session) return null;

  const updated: BlackboxSessionRecord = {
    ...session,
    ...patch,
    updatedAt: Date.now(),
  };

  await execTransaction('blackbox_sessions', 'readwrite', (store) => store.put(updated));
  return updated;
}

export async function listBlackboxSessions(): Promise<BlackboxSessionRecord[]> {
  const records = await execTransaction<BlackboxSessionRecord[]>(
    'blackbox_sessions',
    'readonly',
    (store) => store.getAll()
  );
  return records.sort((a, b) => b.startedAt - a.startedAt);
}

export async function deleteBlackboxSession(sessionId: string): Promise<void> {
  await execTransaction('blackbox_sessions', 'readwrite', (store) =>
    store.delete(sessionId)
  );
}

// ============================================================================
// 2. SAVED_PLACES (Casa, Trabalho, Favoritos e Buscas com Sucesso)
// ============================================================================

export async function savePlace(input: {
  id?: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: SavedPlaceCategory;
}): Promise<SavedPlaceRecord> {
  const now = Date.now();
  const existingAll = await listSavedPlaces();

  // Evita duplicados próximos (~80m) na mesma categoria
  const duplicate = existingAll.find(
    (p) =>
      p.category === input.category &&
      haversineKm(p.lat, p.lng, input.lat, input.lng) < 0.08
  );

  const record: SavedPlaceRecord = duplicate
    ? {
        ...duplicate,
        name: input.name || duplicate.name,
        address: input.address || duplicate.address,
        lat: input.lat,
        lng: input.lng,
        useCount: duplicate.useCount + 1,
        lastUsedAt: now,
      }
    : {
        id: input.id || `plc_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim(),
        address: input.address.trim(),
        lat: input.lat,
        lng: input.lng,
        category: input.category,
        useCount: 1,
        lastUsedAt: now,
        createdAt: now,
      };

  await execTransaction('saved_places', 'readwrite', (store) => store.put(record));

  // Mantém no máximo 25 buscas recentes
  if (input.category === 'recent_search') {
    const recents = (await listSavedPlaces('recent_search')).sort(
      (a, b) => b.lastUsedAt - a.lastUsedAt
    );
    for (const stale of recents.slice(25)) {
      await deleteSavedPlace(stale.id);
    }
  }

  return record;
}

export async function listSavedPlaces(
  category?: SavedPlaceCategory
): Promise<SavedPlaceRecord[]> {
  const all = await execTransaction<SavedPlaceRecord[]>(
    'saved_places',
    'readonly',
    (store) => store.getAll()
  );
  const filtered = category ? all.filter((p) => p.category === category) : all;
  return filtered.sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

export async function deleteSavedPlace(placeId: string): Promise<void> {
  await execTransaction('saved_places', 'readwrite', (store) => store.delete(placeId));
}

// ============================================================================
// 3. CORRIDOR_HISTORY (Grelha ~500m x Dia da Semana x Faixa Horária -> ETA IA)
// ============================================================================

/**
 * Converte coordenadas GPS numa célula de grelha espacial de ~500m x 500m.
 * (0.0045° lat ≈ 500m; 0.0058° lng ≈ 500m às latitudes de Portugal/Espanha)
 */
export function computeSpatialGrid500m(lat: number, lng: number): string {
  const latCell = Math.floor(lat / 0.0045);
  const lngCell = Math.floor(lng / 0.0058);
  return `${latCell}:${lngCell}`;
}

export function buildCorridorKey(
  lat: number,
  lng: number,
  timestampMs: number = Date.now()
): { corridorKey: string; gridKey: string; dayOfWeek: number; hourBucket: number } {
  const d = new Date(timestampMs);
  const gridKey = computeSpatialGrid500m(lat, lng);
  const dayOfWeek = d.getDay();
  const hourBucket = d.getHours();
  return {
    corridorKey: `${gridKey}_${dayOfWeek}_${hourBucket}`,
    gridKey,
    dayOfWeek,
    hourBucket,
  };
}

/**
 * Regista uma amostra real de velocidade num corredor de ~500m para refinar ETAs futuros.
 */
export async function recordCorridorSpeedSample(params: {
  lat: number;
  lng: number;
  speedKmh: number;
  referenceFreeFlowKmh?: number;
  timestampMs?: number;
}): Promise<CorridorHistoryRecord> {
  const { corridorKey, gridKey, dayOfWeek, hourBucket } = buildCorridorKey(
    params.lat,
    params.lng,
    params.timestampMs
  );

  const existing = await execTransaction<CorridorHistoryRecord | undefined>(
    'corridor_history',
    'readonly',
    (store) => store.get(corridorKey)
  );

  const speed = Math.max(0, Math.min(220, params.speedKmh));
  const refFlow = params.referenceFreeFlowKmh && params.referenceFreeFlowKmh > 0
    ? params.referenceFreeFlowKmh
    : 50;
  const instantFluidity = Math.max(0, Math.min(1, speed / refFlow));

  let updated: CorridorHistoryRecord;
  if (!existing) {
    updated = {
      corridorKey,
      gridKey,
      dayOfWeek,
      hourBucket,
      sampleCount: 1,
      avgSpeedKmh: Math.round(speed * 10) / 10,
      minSpeedKmh: Math.round(speed * 10) / 10,
      maxSpeedKmh: Math.round(speed * 10) / 10,
      fluidityScore: Math.round(instantFluidity * 100) / 100,
      updatedAt: Date.now(),
    };
  } else {
    const nextCount = existing.sampleCount + 1;
    // Média móvel ponderada (peso máximo 40 amostras para adaptação recente)
    const effectiveWeight = Math.min(existing.sampleCount, 40);
    const nextAvg =
      (existing.avgSpeedKmh * effectiveWeight + speed) / (effectiveWeight + 1);
    const nextFluidity =
      (existing.fluidityScore * effectiveWeight + instantFluidity) / (effectiveWeight + 1);

    updated = {
      ...existing,
      sampleCount: nextCount,
      avgSpeedKmh: Math.round(nextAvg * 10) / 10,
      minSpeedKmh: Math.min(existing.minSpeedKmh, Math.round(speed * 10) / 10),
      maxSpeedKmh: Math.max(existing.maxSpeedKmh, Math.round(speed * 10) / 10),
      fluidityScore: Math.round(nextFluidity * 100) / 100,
      updatedAt: Date.now(),
    };
  }

  await execTransaction('corridor_history', 'readwrite', (store) => store.put(updated));
  return updated;
}

/**
 * Consulta o histórico aprendido de um corredor (~500m) para calcular ETA realista.
 */
export async function queryCorridorEtaProfile(
  lat: number,
  lng: number,
  targetTimestampMs: number = Date.now()
): Promise<CorridorHistoryRecord | null> {
  const { corridorKey } = buildCorridorKey(lat, lng, targetTimestampMs);
  const record = await execTransaction<CorridorHistoryRecord | undefined>(
    'corridor_history',
    'readonly',
    (store) => store.get(corridorKey)
  );
  return record ?? null;
}

// ============================================================================
// 4. APP_SETTINGS (Configurações persistentes do utilizador e mota)
// ============================================================================

export async function getAppSettings(): Promise<AppSettingsRecord> {
  const stored = await execTransaction<AppSettingsRecord | undefined>(
    'app_settings',
    'readonly',
    (store) => store.get('default')
  );

  if (!stored) {
    const initial: AppSettingsRecord = { ...DEFAULT_APP_SETTINGS, updatedAt: Date.now() };
    await execTransaction('app_settings', 'readwrite', (store) => store.put(initial));
    return initial;
  }

  return {
    ...DEFAULT_APP_SETTINGS,
    ...stored,
    id: 'default',
  };
}

export async function saveAppSettings(
  patch: Partial<Omit<AppSettingsRecord, 'id' | 'updatedAt'>>
): Promise<AppSettingsRecord> {
  const current = await getAppSettings();
  const next: AppSettingsRecord = {
    ...current,
    ...patch,
    id: 'default',
    updatedAt: Date.now(),
  };

  await execTransaction('app_settings', 'readwrite', (store) => store.put(next));
  return next;
}
