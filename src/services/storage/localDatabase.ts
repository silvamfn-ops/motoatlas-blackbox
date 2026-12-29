/**
 * MotoAtlas 3 (MotoAtlas Blackbox) — Persistência Local-First (IndexedDB)
 * Wrapper nativo assíncrono 100% compatível com Safari iOS 15.8.8 e Android,
 * sem dependências externas (sem Supabase/Firebase) e alinhado com os tipos estritos v3.0.0.
 *
 * Object Stores:
 *  - blackbox_sessions : Sessões telemétricas 1 Hz (MotoAtlasBlackBoxLog v3.0.0) resilientes a fechos abruptos + estado de sync Google Drive
 *  - saved_places      : Locais preferidos (HOME, WORK, FAVORITE, etc.) e histórico de buscas com sucesso
 *  - corridor_history  : Memória local indexada por grelha geográfica (~500m), dia da semana e faixa horária (ETA inteligente)
 *  - app_settings      : Persistência completa de MotoAtlasSettings v3.0.0
 */

import type {
  BlackBoxAppAlert,
  BlackBoxSyncState,
  EnvironmentSnapshot,
  MotoAtlasBlackBoxLog,
  RiderOperationProfile,
  RouteCalculationMode,
  TelemetryBikeSnapshot,
  TelemetryTrackPoint1Hz,
} from '../types/telemetry';
import type {
  DestinationPlaceType,
  SavedDestinationPlace,
} from '../types/navigation';
import {
  DEFAULT_MOTOATLAS_SETTINGS,
  type MotoAtlasSettings,
} from '../types/settings';

export const MOTOATLAS_DB_NAME = 'motoatlas_blackbox_v3';
export const MOTOATLAS_DB_VERSION = 1;

export type BlackboxStoreName =
  | 'blackbox_sessions'
  | 'saved_places'
  | 'corridor_history'
  | 'app_settings';

/**
 * Registo armazenado na store `blackbox_sessions` (estende o schema v3.0.0 com índices rápidos de ciclo de vida).
 */
export interface BlackboxSessionRecord extends MotoAtlasBlackBoxLog {
  title: string;
  startedAtMs: number;
  updatedAtMs: number;
  endedAtMs: number | null;
  isInterruptedRecovery?: boolean;
}

/**
 * Registo armazenado na store `corridor_history` (~500m x dia da semana x hora).
 */
export interface CorridorHistoryRecord {
  /** Chave primária composta: `${gridKey}_${dayOfWeek}_${hourBucket}` */
  corridorKey: string;
  /** Célula espacial de ~500m: `${latCell}:${lngCell}` */
  gridKey: string;
  /** 0 (Domingo) .. 6 (Sábado) */
  dayOfWeek: number;
  /** Faixa horária 0 .. 23 */
  hourBucket: number;
  sampleCount: number;
  avgSpeedKmh: number;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  /** Índice de fluidez observada (0.0 = parado, 1.0 = fluxo livre) */
  fluidityScore: number;
  updatedAtMs: number;
}

interface AppSettingsStorageRecord {
  id: 'default';
  settings: MotoAtlasSettings;
  updatedAtMs: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Abre ou inicializa a base de dados IndexedDB de forma segura para Safari iOS 15.8.8.
 */
export function openLocalDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB não disponível neste browser.'));
      return;
    }

    const request = window.indexedDB.open(MOTOATLAS_DB_NAME, MOTOATLAS_DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // 1. Store: blackbox_sessions
      if (!db.objectStoreNames.contains('blackbox_sessions')) {
        const sessionStore = db.createObjectStore('blackbox_sessions', {
          keyPath: 'rideId',
        });
        sessionStore.createIndex('by_startedAtMs', 'startedAtMs', { unique: false });
        sessionStore.createIndex('by_syncState', 'syncState', { unique: false });
      }

      // 2. Store: saved_places
      if (!db.objectStoreNames.contains('saved_places')) {
        const placesStore = db.createObjectStore('saved_places', {
          keyPath: 'id',
        });
        placesStore.createIndex('by_placeType', 'placeType', { unique: false });
        placesStore.createIndex('by_lastUsedAtISO', 'lastUsedAtISO', { unique: false });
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
      reject(request.error || new Error('Falha ao abrir IndexedDB MotoAtlas 3.'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Abertura do IndexedDB bloqueada por outra instância.'));
    };
  });

  return dbPromise;
}

function runIdbRequest<T>(
  storeName: BlackboxStoreName,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openLocalDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB abortada.'));
      })
  );
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ============================================================================
// 1. BLACKBOX_SESSIONS (Gravação 1 Hz resiliente + Sync Google Drive)
// ============================================================================

export async function createBlackboxSession(params?: {
  title?: string;
  riderProfile?: RiderOperationProfile;
  routeMode?: RouteCalculationMode;
  bike?: Partial<TelemetryBikeSnapshot>;
}): Promise<BlackboxSessionRecord> {
  const settings = await getAppSettings();
  const now = Date.now();
  const startedAtISO = new Date(now).toISOString();

  const bikeSnapshot: TelemetryBikeSnapshot = {
    brand:
      params?.bike?.brand ||
      (settings.motorcycle.brand === 'OTHER'
        ? settings.motorcycle.customBrandName || 'OTHER'
        : settings.motorcycle.brand),
    model: params?.bike?.model ?? settings.motorcycle.model,
    tankCapacityLiters:
      params?.bike?.tankCapacityLiters ?? settings.motorcycle.tankCapacityLiters,
    avgConsumptionL100km:
      params?.bike?.avgConsumptionL100km ?? settings.motorcycle.avgConsumptionL100km,
    activeRiderProfile:
      params?.bike?.activeRiderProfile ??
      params?.riderProfile ??
      settings.motorcycle.riderProfileMode,
  };

  const session: BlackboxSessionRecord = {
    schemaVersion: '3.0.0',
    rideId: `ride_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title:
      params?.title?.trim() ||
      `Viagem ${new Date(now).toLocaleDateString('pt-PT')} ${new Date(now).toLocaleTimeString(
        'pt-PT',
        { hour: '2-digit', minute: '2-digit' }
      )}`,
    syncState: 'RECORDING',
    riderProfile: params?.riderProfile ?? settings.motorcycle.riderProfileMode,
    routeMode: params?.routeMode ?? settings.rider.preferredRouteProfile,
    bike: bikeSnapshot,
    summary: {
      startedAtISO,
      endedAtISO: null,
      durationSec: 0,
      totalDistanceKm: 0,
      avgSpeedKmh: 0,
      maxSpeedKmh: 0,
      maxLeanLeftDeg: 0,
      maxLeanRightDeg: 0,
      maxBrakingG: 0,
      maxAccelerationG: 0,
      elevationGainM: 0,
      elevationLossM: 0,
      estimatedFuelUsedLiters: 0,
      criticalAlertsCount: 0,
    },
    environmentSnapshots: [],
    appAlerts: [],
    telemetryTrack: [],
    startedAtMs: now,
    updatedAtMs: now,
    endedAtMs: null,
  };

  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(session));
  return session;
}

/**
 * Grava um ponto telemétrico a 1 Hz com commit transacional imediato.
 * Garante resiliência total contra fechos abruptos do Safari iOS 15.8.8 ou perda de energia.
 */
export async function appendTelemetryPoint1Hz(
  rideId: string,
  point: TelemetryTrackPoint1Hz
): Promise<BlackboxSessionRecord | null> {
  const db = await openLocalDatabase();
  return new Promise<BlackboxSessionRecord | null>((resolve, reject) => {
    const tx = db.transaction('blackbox_sessions', 'readwrite');
    const store = tx.objectStore('blackbox_sessions');
    const getReq = store.get(rideId);

    getReq.onsuccess = () => {
      const session = getReq.result as BlackboxSessionRecord | undefined;
      if (!session) {
        resolve(null);
        return;
      }

      const prevPoint =
        session.telemetryTrack.length > 0
          ? session.telemetryTrack[session.telemetryTrack.length - 1]
          : null;

      if (prevPoint) {
        const deltaKm = haversineKm(prevPoint.lat, prevPoint.lon, point.lat, point.lon);
        // Ignora saltos espúrios de GPS (> 300 km/h num intervalo de 1s)
        if (deltaKm < 0.085) {
          session.summary.totalDistanceKm = Number(
            (session.summary.totalDistanceKm + deltaKm).toFixed(4)
          );
        }

        if (prevPoint.alt !== null && point.alt !== null) {
          const deltaAlt = point.alt - prevPoint.alt;
          if (deltaAlt > 0.3 && deltaAlt < 40) {
            session.summary.elevationGainM = Math.round(
              session.summary.elevationGainM + deltaAlt
            );
          } else if (deltaAlt < -0.3 && deltaAlt > -40) {
            session.summary.elevationLossM = Math.round(
              session.summary.elevationLossM + Math.abs(deltaAlt)
            );
          }
        }
      }

      session.telemetryTrack.push(point);
      session.updatedAtMs = point.t;
      session.summary.durationSec = Math.max(
        session.telemetryTrack.length,
        Math.round((point.t - session.startedAtMs) / 1000)
      );

      if (point.speedKmh > session.summary.maxSpeedKmh) {
        session.summary.maxSpeedKmh = Math.round(point.speedKmh);
      }

      if (point.leanAngleDeg < 0) {
        const leftAbs = Math.round(Math.abs(point.leanAngleDeg));
        if (leftAbs > session.summary.maxLeanLeftDeg) {
          session.summary.maxLeanLeftDeg = leftAbs;
        }
      } else if (point.leanAngleDeg > 0) {
        const rightAbs = Math.round(point.leanAngleDeg);
        if (rightAbs > session.summary.maxLeanRightDeg) {
          session.summary.maxLeanRightDeg = rightAbs;
        }
      }

      if (point.accelLongG < 0) {
        const brakingAbs = Number(Math.abs(point.accelLongG).toFixed(2));
        if (brakingAbs > session.summary.maxBrakingG) {
          session.summary.maxBrakingG = brakingAbs;
        }
      } else if (point.accelLongG > session.summary.maxAccelerationG) {
        session.summary.maxAccelerationG = Number(point.accelLongG.toFixed(2));
      }

      if (session.summary.durationSec > 0) {
        session.summary.avgSpeedKmh =
          Math.round(
            (session.summary.totalDistanceKm / (session.summary.durationSec / 3600)) * 10
          ) / 10;
      }

      session.summary.estimatedFuelUsedLiters = Number(
        (
          (session.summary.totalDistanceKm * session.bike.avgConsumptionL100km) /
          100
        ).toFixed(2)
      );

      const putReq = store.put(session);
      putReq.onsuccess = () => resolve(session);
      putReq.onerror = () => reject(putReq.error);
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

export async function appendSessionAlert(
  rideId: string,
  alert: BlackBoxAppAlert
): Promise<void> {
  const session = await getBlackboxSession(rideId);
  if (!session) return;

  session.appAlerts.push(alert);
  if (alert.severity === 'CRITICAL') {
    session.summary.criticalAlertsCount += 1;
  }
  session.updatedAtMs = alert.t;

  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(session));
}

export async function appendEnvironmentSnapshot(
  rideId: string,
  snapshot: EnvironmentSnapshot
): Promise<void> {
  const session = await getBlackboxSession(rideId);
  if (!session) return;

  session.environmentSnapshots.push(snapshot);
  session.updatedAtMs = snapshot.t;

  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(session));
}

/**
 * Deteta e fecha sessões que ficaram em `RECORDING` após fecho inesperado do Safari/browser.
 */
export async function recoverInterruptedSessions(): Promise<BlackboxSessionRecord[]> {
  const all = await listBlackboxSessions();
  const interrupted = all.filter((s) => s.syncState === 'RECORDING');
  const recovered: BlackboxSessionRecord[] = [];

  for (const session of interrupted) {
    const endTs = session.updatedAtMs || Date.now();
    const updated: BlackboxSessionRecord = {
      ...session,
      syncState: 'READY_TO_SYNC',
      endedAtMs: endTs,
      isInterruptedRecovery: true,
      summary: {
        ...session.summary,
        endedAtISO: new Date(endTs).toISOString(),
      },
    };
    await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(updated));
    recovered.push(updated);
  }

  return recovered;
}

export async function finalizeBlackboxSession(
  rideId: string
): Promise<BlackboxSessionRecord | null> {
  const session = await getBlackboxSession(rideId);
  if (!session) return null;

  const now = Date.now();
  const finalized: BlackboxSessionRecord = {
    ...session,
    syncState: 'READY_TO_SYNC',
    endedAtMs: now,
    updatedAtMs: now,
    summary: {
      ...session.summary,
      endedAtISO: new Date(now).toISOString(),
    },
  };

  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(finalized));
  return finalized;
}

export async function updateBlackboxSyncState(
  rideId: string,
  syncState: BlackBoxSyncState,
  driveMeta?: BlackboxSessionRecord['driveSyncMeta']
): Promise<BlackboxSessionRecord | null> {
  const session = await getBlackboxSession(rideId);
  if (!session) return null;

  const updated: BlackboxSessionRecord = {
    ...session,
    syncState,
    updatedAtMs: Date.now(),
    driveSyncMeta: {
      ...session.driveSyncMeta,
      ...driveMeta,
    },
  };

  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.put(updated));
  return updated;
}

export async function getBlackboxSession(
  rideId: string
): Promise<BlackboxSessionRecord | null> {
  const record = await runIdbRequest<BlackboxSessionRecord | undefined>(
    'blackbox_sessions',
    'readonly',
    (store) => store.get(rideId)
  );
  return record ?? null;
}

export async function listBlackboxSessions(
  syncStateFilter?: BlackBoxSyncState
): Promise<BlackboxSessionRecord[]> {
  const all = await runIdbRequest<BlackboxSessionRecord[]>(
    'blackbox_sessions',
    'readonly',
    (store) => store.getAll()
  );
  const filtered = syncStateFilter
    ? all.filter((s) => s.syncState === syncStateFilter)
    : all;
  return filtered.sort((a, b) => b.startedAtMs - a.startedAtMs);
}

export async function deleteBlackboxSession(rideId: string): Promise<void> {
  await runIdbRequest('blackbox_sessions', 'readwrite', (store) => store.delete(rideId));
}

// ============================================================================
// 2. SAVED_PLACES (Locais preferidos: Casa, Trabalho e últimas buscas)
// ============================================================================

export async function saveDestinationPlace(input: {
  id?: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  placeType: DestinationPlaceType;
}): Promise<SavedDestinationPlace> {
  const nowISO = new Date().toISOString();
  const existingAll = await listSavedDestinationPlaces();

  // Para HOME e WORK mantém apenas 1 registo ativo atualizado
  if (input.placeType === 'HOME' || input.placeType === 'WORK') {
    const existingSingleton = existingAll.find((p) => p.placeType === input.placeType);
    const singletonRecord: SavedDestinationPlace = {
      id: existingSingleton?.id || `place_${input.placeType.toLowerCase()}`,
      name: input.name.trim() || (input.placeType === 'HOME' ? 'Casa' : 'Trabalho'),
      subtitle: input.subtitle.trim(),
      lat: input.lat,
      lon: input.lon,
      placeType: input.placeType,
      useCount: (existingSingleton?.useCount ?? 0) + 1,
      lastUsedAtISO: nowISO,
      createdAtISO: existingSingleton?.createdAtISO || nowISO,
    };
    await runIdbRequest('saved_places', 'readwrite', (store) =>
      store.put(singletonRecord)
    );
    return singletonRecord;
  }

  // Evita duplicados próximos (~80m) na mesma categoria
  const duplicate = existingAll.find(
    (p) =>
      p.placeType === input.placeType &&
      haversineKm(p.lat, p.lon, input.lat, input.lon) < 0.08
  );

  const record: SavedDestinationPlace = duplicate
    ? {
        ...duplicate,
        name: input.name.trim() || duplicate.name,
        subtitle: input.subtitle.trim() || duplicate.subtitle,
        lat: input.lat,
        lon: input.lon,
        useCount: duplicate.useCount + 1,
        lastUsedAtISO: nowISO,
      }
    : {
        id: input.id || `plc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim(),
        subtitle: input.subtitle.trim(),
        lat: input.lat,
        lon: input.lon,
        placeType: input.placeType,
        useCount: 1,
        lastUsedAtISO: nowISO,
        createdAtISO: nowISO,
      };

  await runIdbRequest('saved_places', 'readwrite', (store) => store.put(record));

  // Mantém no máximo 25 buscas recentes bem-sucedidas
  if (input.placeType === 'RECENT_HISTORY') {
    const recents = await listSavedDestinationPlaces('RECENT_HISTORY');
    for (const stale of recents.slice(25)) {
      await deleteSavedDestinationPlace(stale.id);
    }
  }

  return record;
}

export async function listSavedDestinationPlaces(
  placeType?: DestinationPlaceType
): Promise<SavedDestinationPlace[]> {
  const all = await runIdbRequest<SavedDestinationPlace[]>(
    'saved_places',
    'readonly',
    (store) => store.getAll()
  );
  const filtered = placeType ? all.filter((p) => p.placeType === placeType) : all;
  return filtered.sort((a, b) => b.lastUsedAtISO.localeCompare(a.lastUsedAtISO));
}

export async function deleteSavedDestinationPlace(placeId: string): Promise<void> {
  await runIdbRequest('saved_places', 'readwrite', (store) => store.delete(placeId));
}

// ============================================================================
// 3. CORRIDOR_HISTORY (Grelha ~500m x Dia da Semana x Faixa Horária -> ETA IA)
// ============================================================================

/**
 * Converte coordenadas numa célula de grelha geográfica de ~500m x 500m.
 * (0.0045° lat ≈ 500m; 0.0058° lon ≈ 500m às latitudes da Península Ibérica)
 */
export function computeCorridorGrid500m(lat: number, lon: number): string {
  const latCell = Math.floor(lat / 0.0045);
  const lonCell = Math.floor(lon / 0.0058);
  return `${latCell}:${lonCell}`;
}

export function buildCorridorHistoryKey(
  lat: number,
  lon: number,
  timestampMs: number = Date.now()
): { corridorKey: string; gridKey: string; dayOfWeek: number; hourBucket: number } {
  const date = new Date(timestampMs);
  const gridKey = computeCorridorGrid500m(lat, lon);
  const dayOfWeek = date.getDay();
  const hourBucket = date.getHours();
  return {
    corridorKey: `${gridKey}_${dayOfWeek}_${hourBucket}`,
    gridKey,
    dayOfWeek,
    hourBucket,
  };
}

/**
 * Regista uma amostra real de velocidade num corredor (~500m) para cálculo de ETA inteligente.
 */
export async function recordCorridorSample(params: {
  lat: number;
  lon: number;
  speedKmh: number;
  freeFlowReferenceKmh?: number;
  timestampMs?: number;
}): Promise<CorridorHistoryRecord> {
  const { corridorKey, gridKey, dayOfWeek, hourBucket } = buildCorridorHistoryKey(
    params.lat,
    params.lon,
    params.timestampMs
  );

  const existing = await runIdbRequest<CorridorHistoryRecord | undefined>(
    'corridor_history',
    'readonly',
    (store) => store.get(corridorKey)
  );

  const speed = Math.max(0, Math.min(220, params.speedKmh));
  const refSpeed =
    params.freeFlowReferenceKmh && params.freeFlowReferenceKmh > 0
      ? params.freeFlowReferenceKmh
      : 50;
  const instantFluidity = Math.max(0, Math.min(1, speed / refSpeed));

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
      updatedAtMs: Date.now(),
    };
  } else {
    const nextCount = existing.sampleCount + 1;
    // Média móvel exponencial limitada a peso 40 para adaptar-se a alterações de trânsito recentes
    const weight = Math.min(existing.sampleCount, 40);
    const nextAvgSpeed = (existing.avgSpeedKmh * weight + speed) / (weight + 1);
    const nextFluidity =
      (existing.fluidityScore * weight + instantFluidity) / (weight + 1);

    updated = {
      ...existing,
      sampleCount: nextCount,
      avgSpeedKmh: Math.round(nextAvgSpeed * 10) / 10,
      minSpeedKmh: Math.min(existing.minSpeedKmh, Math.round(speed * 10) / 10),
      maxSpeedKmh: Math.max(existing.maxSpeedKmh, Math.round(speed * 10) / 10),
      fluidityScore: Math.round(nextFluidity * 100) / 100,
      updatedAtMs: Date.now(),
    };
  }

  await runIdbRequest('corridor_history', 'readwrite', (store) => store.put(updated));
  return updated;
}

/**
 * Consulta o perfil histórico de velocidade do corredor (~500m) para o dia e hora pretendidos.
 */
export async function queryCorridorHistory(
  lat: number,
  lon: number,
  targetTimestampMs: number = Date.now()
): Promise<CorridorHistoryRecord | null> {
  const { corridorKey } = buildCorridorHistoryKey(lat, lon, targetTimestampMs);
  const record = await runIdbRequest<CorridorHistoryRecord | undefined>(
    'corridor_history',
    'readonly',
    (store) => store.get(corridorKey)
  );
  return record ?? null;
}

// ============================================================================
// 4. APP_SETTINGS (Persistência das configurações MotoAtlasSettings v3.0.0)
// ============================================================================

export async function getAppSettings(): Promise<MotoAtlasSettings> {
  const stored = await runIdbRequest<AppSettingsStorageRecord | undefined>(
    'app_settings',
    'readonly',
    (store) => store.get('default')
  );

  if (!stored || !stored.settings) {
    const initial: MotoAtlasSettings = {
      ...DEFAULT_MOTOATLAS_SETTINGS,
      updatedAtISO: new Date().toISOString(),
    };
    await runIdbRequest('app_settings', 'readwrite', (store) =>
      store.put({
        id: 'default',
        settings: initial,
        updatedAtMs: Date.now(),
      } satisfies AppSettingsStorageRecord)
    );
    return initial;
  }

  return {
    ...DEFAULT_MOTOATLAS_SETTINGS,
    ...stored.settings,
    rider: { ...DEFAULT_MOTOATLAS_SETTINGS.rider, ...stored.settings.rider },
    motorcycle: {
      ...DEFAULT_MOTOATLAS_SETTINGS.motorcycle,
      ...stored.settings.motorcycle,
    },
    app: {
      ...DEFAULT_MOTOATLAS_SETTINGS.app,
      ...stored.settings.app,
      sensorCalibration: {
        ...DEFAULT_MOTOATLAS_SETTINGS.app.sensorCalibration,
        ...stored.settings.app?.sensorCalibration,
      },
      bluetoothAudioPrewarm: {
        ...DEFAULT_MOTOATLAS_SETTINGS.app.bluetoothAudioPrewarm,
        ...stored.settings.app?.bluetoothAudioPrewarm,
      },
      blackboxRecording: {
        ...DEFAULT_MOTOATLAS_SETTINGS.app.blackboxRecording,
        ...stored.settings.app?.blackboxRecording,
      },
      googleDriveSync: {
        ...DEFAULT_MOTOATLAS_SETTINGS.app.googleDriveSync,
        ...stored.settings.app?.googleDriveSync,
      },
    },
    cartography: {
      ...DEFAULT_MOTOATLAS_SETTINGS.cartography,
      ...stored.settings.cartography,
    },
  };
}

export async function saveAppSettings(
  nextSettings: MotoAtlasSettings
): Promise<MotoAtlasSettings> {
  const normalized: MotoAtlasSettings = {
    ...nextSettings,
    schemaVersion: '3.0.0',
    updatedAtISO: new Date().toISOString(),
  };

  await runIdbRequest('app_settings', 'readwrite', (store) =>
    store.put({
      id: 'default',
      settings: normalized,
      updatedAtMs: Date.now(),
    } satisfies AppSettingsStorageRecord)
  );

  return normalized;
}
