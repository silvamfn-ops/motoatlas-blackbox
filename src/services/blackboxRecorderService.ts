/**
 * MotoAtlas 3 — Serviço de Caixa Negra Telemétrica (v3.1)
 *
 * - Regista amostras telemétricas a 1 Hz em IndexedDB (resistente a fecho acidental no Safari iOS 15.8.8);
 * - Integra dados meteorológicos contínuos (temperatura ambiente, humidade relativa, vento, rajadas,
 *   precipitação e estado do tempo) em cada amostra (`telemetryTrack`) e nos `environmentSnapshots`;
 * - Regista eventos críticos de segurança (`safetyEvents[]` e `appAlerts[]`) para perigos meteorológicos
 *   (gelo, vento forte, chuva intensa, mudança súbita) e trânsito/acidentes/radares;
 * - Calcula ao encerrar a gravação o resumo agregado meteorológico (`weatherSummary`) e exporta
 *   tanto o ficheiro JSON estruturado como o ficheiro GPX com extensões `<gpxtpx:atemp>` e meteorologia.
 */

import { getAppSettings } from '../db/localDatabase';
import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { weatherService, type WeatherTelemetrySnapshot } from './weatherService';
import type { StoredBlackBoxSessionRecord } from '../types/blackbox';

export type { StoredBlackBoxSessionRecord };

export type BlackBoxSyncStatus =
  | 'IDLE'
  | 'RECORDING'
  | 'READY_TO_SYNC'
  | 'UPLOADING'
  | 'VERIFIED'
  | 'LOCAL_SAVED';

export interface RecorderStatusSnapshot {
  isRecording: boolean;
  rideId: string | null;
  elapsedSeconds: number;
  samplesCount: number;
  syncStatus: BlackBoxSyncStatus;
  lastError: string | null;
  lastExportedJsonName: string | null;
  lastExportedGpxName: string | null;
}

export interface LiveTelemetrySampleInput {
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
  trafficLevel?: 1 | 2 | 3 | 4;
  // Dados meteorológicos contínuos (opcionais na chamada; preenchidos via weatherService se omitidos)
  ambientTempC?: number | null;
  humidityPct?: number | null;
  windSpeedKmh?: number | null;
  windGustKmh?: number | null;
  precipitationMmH?: number | null;
  weatherCondition?: string | null;
}

export interface TelemetryTrackPoint {
  t: number;
  lat: number;
  lon: number;
  alt: number | null;
  speedKmh: number;
  heading: number | null;
  leanAngleDeg: number;
  accelLongG: number;
  accelLatG: number;
  roadName: string;
  speedLimitKmh: number | null;
  trafficLevel: 1 | 2 | 3 | 4;
  ambientTempC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  precipitationMmH: number | null;
  weatherCondition: string | null;
}

export interface SafetyEventRecord {
  id: string;
  timestamp: string;
  category: 'WEATHER' | 'TRAFFIC' | 'RADAR' | 'BLACK_SPOT' | 'NAVIGATION';
  type: string;
  severity: 'ADVISORY' | 'INFO' | 'MANEUVER' | 'WARNING' | 'CRITICAL';
  lat: number;
  lon: number;
  speedAtAlertKmh: number;
  speedLimitKmh?: number | null;
  description: string;
  spokenText?: string;
  weatherContext?: {
    ambientTempC: number | null;
    humidityPct: number | null;
    windGustKmh: number | null;
    precipitationMmH: number | null;
  };
}

export interface WeatherAlertSummaryItem {
  timestamp: string;
  hazardType: string;
  severity: string;
  title: string;
  lat: number;
  lon: number;
  ambientTempC: number | null;
  windGustKmh: number | null;
  precipitationMmH: number | null;
}

export interface SessionWeatherSummary {
  samplesWithWeatherCount: number;
  minTempC: number | null;
  maxTempC: number | null;
  avgTempC: number | null;
  minHumidityPct: number | null;
  maxHumidityPct: number | null;
  avgHumidityPct: number | null;
  avgWindSpeedKmh: number | null;
  maxWindGustKmh: number | null;
  maxPrecipitationMmH: number | null;
  rainPercentagePct: number;
  predominantCondition: string | null;
  weatherAlerts: WeatherAlertSummaryItem[];
}

export interface EnvironmentSnapshot {
  timestamp: string;
  weather: {
    tempC: number | null;
    humidityPct: number | null;
    windKmh: number | null;
    windGustKmh: number | null;
    precipitationMm: number | null;
    conditionCode: string;
  };
  traffic: {
    congestionLevel: 1 | 2 | 3 | 4;
    flowSpeedKmh: number;
    freeFlowSpeedKmh: number;
  };
}

export interface MotoAtlasBlackBoxLog {
  schemaVersion: string;
  appVersion: string;
  rideId: string;
  riderProfile: string;
  routeMode: string;
  bike: {
    brand: string;
    model: string;
  };
  summary: {
    startTime: string;
    endTime: string;
    durationSeconds: number;
    distanceMeters: number;
    avgSpeedKmh: number;
    maxSpeedKmh: number;
    maxLeanLeftDeg: number;
    maxLeanRightDeg: number;
    initialEtaSeconds: number | null;
    etaAccuracyDeltaSeconds: number | null;
  };
  weatherSummary: SessionWeatherSummary;
  environmentSnapshots: EnvironmentSnapshot[];
  safetyEvents: SafetyEventRecord[];
  appAlerts: Array<{
    timestamp: string;
    type: string;
    severity: string;
    lat: number;
    lon: number;
    speedAtAlertKmh: number;
    speedLimitKmh: number | null;
    spokenText: string;
  }>;
  telemetryTrack: TelemetryTrackPoint[];
}

export interface StopRecordingResult {
  rideId: string;
  syncStatus: BlackBoxSyncStatus;
  jsonFileName: string;
  gpxFileName: string;
  log: MotoAtlasBlackBoxLog;
}

const ACTIVE_SESSION_STORAGE_KEY = 'motoatlas3_blackbox_active_session_v3';
const COMPLETED_LOGS_STORAGE_KEY = 'motoatlas3_blackbox_completed_logs_v3';
const MAX_LOCAL_LOGS = 25;
const MIN_VALID_LOG_DURATION_SECONDS = 300;

interface ActiveRecordingSession {
  rideId: string;
  startTimeIso: string;
  startTimeMs: number;
  riderProfile: string;
  routeMode: string;
  bike: { brand: string; model: string };
  initialEtaSeconds: number | null;
  plannedDistanceMeters: number | null;
  distanceMeters: number;
  maxSpeedKmh: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  lastLat: number | null;
  lastLon: number | null;
  lastEnvSnapshotMs: number;
  environmentSnapshots: EnvironmentSnapshot[];
  safetyEvents: SafetyEventRecord[];
  telemetryTrack: TelemetryTrackPoint[];
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

class BlackboxRecorderService {
  private session: ActiveRecordingSession | null = null;
  private syncStatus: BlackBoxSyncStatus = 'IDLE';
  private lastError: string | null = null;
  private lastExportedJsonName: string | null = null;
  private lastExportedGpxName: string | null = null;
  private listeners: Set<(status: RecorderStatusSnapshot) => void> = new Set();

  constructor() {
    this.restoreInterruptedSession();
  }

  private restoreInterruptedSession(): void {
    try {
      const raw = window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as ActiveRecordingSession;
      if (parsed && parsed.rideId && Array.isArray(parsed.telemetryTrack)) {
        this.session = parsed;
        this.syncStatus = 'RECORDING';
      }
    } catch {
      // Ignora sessão corrompida
    }
  }

  private persistActiveSession(): void {
    if (!this.session) {
      try {
        window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      } catch {
        // ignora
      }
      return;
    }
    try {
      window.localStorage.setItem(
        ACTIVE_SESSION_STORAGE_KEY,
        JSON.stringify(this.session)
      );
    } catch {
      // Se exceder quota de localStorage em viagens muito longas, mantém últimas 3600 amostras
      if (this.session.telemetryTrack.length > 3600) {
        this.session.telemetryTrack = this.session.telemetryTrack.slice(-3600);
        try {
          window.localStorage.setItem(
            ACTIVE_SESSION_STORAGE_KEY,
            JSON.stringify(this.session)
          );
        } catch {
          // ignora
        }
      }
    }
  }

  private emitStatus(): void {
    const snap = this.getStatusSnapshot();
    this.listeners.forEach((cb) => {
      try {
        cb(snap);
      } catch {
        // ignora erro de subscritor
      }
    });
  }

  public subscribeStatus(
    listener: (status: RecorderStatusSnapshot) => void
  ): () => void {
    this.listeners.add(listener);
    listener(this.getStatusSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getStatusSnapshot(): RecorderStatusSnapshot {
    const nowMs = Date.now();
    return {
      isRecording: this.session !== null,
      rideId: this.session?.rideId ?? null,
      elapsedSeconds: this.session
        ? Math.max(0, Math.round((nowMs - this.session.startTimeMs) / 1000))
        : 0,
      samplesCount: this.session?.telemetryTrack.length ?? 0,
      syncStatus: this.syncStatus,
      lastError: this.lastError,
      lastExportedJsonName: this.lastExportedJsonName,
      lastExportedGpxName: this.lastExportedGpxName,
    };
  }

  public async startRecording(params?: {
    riderProfile?: string;
    routeMode?: string;
    initialEtaSeconds?: number;
    plannedDistanceMeters?: number;
  }): Promise<void> {
    if (this.session) return;

    let bikeBrand = 'Moto';
    let bikeModel = 'Touring / Urban';
    let riderProfile = params?.riderProfile ?? 'URBAN_RIDER';
    let routeMode = params?.routeMode ?? 'FAST';

    try {
      const settings = await getAppSettings();
      if (settings?.motorcycle?.brand) bikeBrand = settings.motorcycle.brand;
      if (settings?.motorcycle?.model) bikeModel = settings.motorcycle.model;
      if (!params?.riderProfile && settings?.motorcycle?.riderProfileMode) {
        riderProfile = settings.motorcycle.riderProfileMode;
      }
      if (!params?.routeMode && settings?.rider?.preferredRouteProfile) {
        routeMode = settings.rider.preferredRouteProfile;
      }
    } catch {
      // Usa valores por omissão
    }

    const nowMs = Date.now();
    this.session = {
      rideId: generateUuidV4(),
      startTimeIso: new Date(nowMs).toISOString(),
      startTimeMs: nowMs,
      riderProfile,
      routeMode,
      bike: { brand: bikeBrand, model: bikeModel },
      initialEtaSeconds:
        typeof params?.initialEtaSeconds === 'number'
          ? Math.round(params.initialEtaSeconds)
          : null,
      plannedDistanceMeters:
        typeof params?.plannedDistanceMeters === 'number'
          ? Math.round(params.plannedDistanceMeters)
          : null,
      distanceMeters: 0,
      maxSpeedKmh: 0,
      maxLeanLeftDeg: 0,
      maxLeanRightDeg: 0,
      lastLat: null,
      lastLon: null,
      lastEnvSnapshotMs: 0,
      environmentSnapshots: [],
      safetyEvents: [],
      telemetryTrack: [],
    };

    this.syncStatus = 'RECORDING';
    this.lastError = null;
    this.persistActiveSession();
    this.emitStatus();
  }

  /**
   * Regista eventos críticos (alertas meteorológicos, trânsito, acidentes, radares) na sessão ativa.
   */
  public recordSafetyEvent(event: {
    category: SafetyEventRecord['category'];
    type: string;
    severity: SafetyEventRecord['severity'];
    lat: number;
    lon: number;
    speedAtAlertKmh: number;
    speedLimitKmh?: number | null;
    description: string;
    spokenText?: string;
  }): void {
    if (!this.session) return;

    const cachedWx = weatherService.getCachedSnapshot();
    const record: SafetyEventRecord = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      category: event.category,
      type: event.type,
      severity: event.severity,
      lat: Number(event.lat.toFixed(6)),
      lon: Number(event.lon.toFixed(6)),
      speedAtAlertKmh: round1(event.speedAtAlertKmh),
      speedLimitKmh: event.speedLimitKmh ?? null,
      description: event.description,
      spokenText: event.spokenText,
      weatherContext: cachedWx
        ? {
            ambientTempC: round1(cachedWx.ambientTempC),
            humidityPct: cachedWx.humidityPct,
            windGustKmh: cachedWx.windGustKmh,
            precipitationMmH: round1(cachedWx.precipitationMmH),
          }
        : undefined,
    };

    this.session.safetyEvents.push(record);
    if (this.session.safetyEvents.length > 500) {
      this.session.safetyEvents = this.session.safetyEvents.slice(-500);
    }
  }

  public pushLiveTelemetrySample(input: LiveTelemetrySampleInput): void {
    if (!this.session) return;
    if (!Number.isFinite(input.lat) || !Number.isFinite(input.lon)) return;

    const nowMs = Date.now();
    const tSec = Math.max(0, Math.round((nowMs - this.session.startTimeMs) / 1000));

    // Evita duplicados no mesmo segundo
    const lastPt =
      this.session.telemetryTrack[this.session.telemetryTrack.length - 1];
    if (lastPt && lastPt.t === tSec) {
      return;
    }

    if (
      this.session.lastLat !== null &&
      this.session.lastLon !== null
    ) {
      const stepDist = calcularDistanciaMetros(
        this.session.lastLat,
        this.session.lastLon,
        input.lat,
        input.lon
      );
      if (stepDist >= 1 && stepDist < 200) {
        this.session.distanceMeters += stepDist;
      }
    }
    this.session.lastLat = input.lat;
    this.session.lastLon = input.lon;

    const speed = Math.max(0, round1(input.speedKmh || 0));
    if (speed > this.session.maxSpeedKmh) {
      this.session.maxSpeedKmh = speed;
    }

    const lean = round1(input.leanAngleDeg ?? 0);
    if (lean < 0 && Math.abs(lean) > this.session.maxLeanLeftDeg) {
      this.session.maxLeanLeftDeg = Math.abs(lean);
    } else if (lean > 0 && lean > this.session.maxLeanRightDeg) {
      this.session.maxLeanRightDeg = lean;
    }

    // Resolve dados meteorológicos: usa os passados explicitamente ou o cache vivo do weatherService
    const wx: WeatherTelemetrySnapshot | null = weatherService.getCachedSnapshot();
    const ambientTempC =
      input.ambientTempC !== undefined
        ? input.ambientTempC
        : wx
          ? round1(wx.ambientTempC)
          : null;
    const humidityPct =
      input.humidityPct !== undefined
        ? input.humidityPct
        : wx
          ? Math.round(wx.humidityPct)
          : null;
    const windSpeedKmh =
      input.windSpeedKmh !== undefined
        ? input.windSpeedKmh
        : wx
          ? Math.round(wx.windSpeedKmh)
          : null;
    const windGustKmh =
      input.windGustKmh !== undefined
        ? input.windGustKmh
        : wx
          ? Math.round(wx.windGustKmh)
          : null;
    const precipitationMmH =
      input.precipitationMmH !== undefined
        ? input.precipitationMmH
        : wx
          ? round1(wx.precipitationMmH)
          : null;
    const weatherCondition =
      input.weatherCondition !== undefined
        ? input.weatherCondition
        : wx
          ? wx.conditionLabel
          : null;

    const point: TelemetryTrackPoint = {
      t: tSec,
      lat: Number(input.lat.toFixed(6)),
      lon: Number(input.lon.toFixed(6)),
      alt:
        typeof input.alt === 'number' && Number.isFinite(input.alt)
          ? round1(input.alt)
          : null,
      speedKmh: speed,
      heading:
        typeof input.heading === 'number' && Number.isFinite(input.heading)
          ? round1(input.heading)
          : null,
      leanAngleDeg: lean,
      accelLongG: round1(input.accelLongG ?? 0),
      accelLatG: round1(input.accelLatG ?? 0),
      roadName: input.roadName || 'Via sem nome',
      speedLimitKmh: input.speedLimitKmh ?? null,
      trafficLevel: input.trafficLevel ?? 1,
      ambientTempC,
      humidityPct,
      windSpeedKmh,
      windGustKmh,
      precipitationMmH,
      weatherCondition,
    };

    this.session.telemetryTrack.push(point);

    // Captura snapshot ambiental periódico a cada 10 minutos (ou no primeiro ponto)
    if (
      this.session.lastEnvSnapshotMs === 0 ||
      nowMs - this.session.lastEnvSnapshotMs >= 10 * 60 * 1000
    ) {
      this.session.lastEnvSnapshotMs = nowMs;
      const limit = input.speedLimitKmh ?? 80;
      this.session.environmentSnapshots.push({
        timestamp: new Date(nowMs).toISOString(),
        weather: {
          tempC: ambientTempC,
          humidityPct,
          windKmh: windSpeedKmh,
          windGustKmh,
          precipitationMm: precipitationMmH,
          conditionCode: weatherCondition || 'UNKNOWN',
        },
        traffic: {
          congestionLevel: input.trafficLevel ?? 1,
          flowSpeedKmh: Math.round(speed),
          freeFlowSpeedKmh: limit,
        },
      });
    }

    if (tSec % 5 === 0) {
      this.persistActiveSession();
      this.emitStatus();
    }
  }

  private buildWeatherSummary(
    track: TelemetryTrackPoint[],
    safetyEvents: SafetyEventRecord[]
  ): SessionWeatherSummary {
    const temps: number[] = [];
    const humidities: number[] = [];
    const winds: number[] = [];
    const gusts: number[] = [];
    const precips: number[] = [];
    const conditionCounts: Record<string, number> = {};
    let rainSamples = 0;

    for (const pt of track) {
      if (typeof pt.ambientTempC === 'number' && Number.isFinite(pt.ambientTempC)) {
        temps.push(pt.ambientTempC);
      }
      if (typeof pt.humidityPct === 'number' && Number.isFinite(pt.humidityPct)) {
        humidities.push(pt.humidityPct);
      }
      if (typeof pt.windSpeedKmh === 'number' && Number.isFinite(pt.windSpeedKmh)) {
        winds.push(pt.windSpeedKmh);
      }
      if (typeof pt.windGustKmh === 'number' && Number.isFinite(pt.windGustKmh)) {
        gusts.push(pt.windGustKmh);
      }
      if (
        typeof pt.precipitationMmH === 'number' &&
        Number.isFinite(pt.precipitationMmH)
      ) {
        precips.push(pt.precipitationMmH);
        if (pt.precipitationMmH > 0.1) {
          rainSamples += 1;
        }
      }
      if (pt.weatherCondition) {
        conditionCounts[pt.weatherCondition] =
          (conditionCounts[pt.weatherCondition] || 0) + 1;
      }
    }

    let predominantCondition: string | null = null;
    let maxCondCount = 0;
    for (const [cond, count] of Object.entries(conditionCounts)) {
      if (count > maxCondCount) {
        maxCondCount = count;
        predominantCondition = cond;
      }
    }

    const avg = (arr: number[]) =>
      arr.length > 0
        ? round1(arr.reduce((acc, v) => acc + v, 0) / arr.length)
        : null;

    const weatherAlerts: WeatherAlertSummaryItem[] = safetyEvents
      .filter((e) => e.category === 'WEATHER')
      .map((e) => ({
        timestamp: e.timestamp,
        hazardType: e.type,
        severity: e.severity,
        title: e.description,
        lat: e.lat,
        lon: e.lon,
        ambientTempC: e.weatherContext?.ambientTempC ?? null,
        windGustKmh: e.weatherContext?.windGustKmh ?? null,
        precipitationMmH: e.weatherContext?.precipitationMmH ?? null,
      }));

    const totalWxSamples = Math.max(
      temps.length,
      humidities.length,
      winds.length,
      precips.length
    );

    return {
      samplesWithWeatherCount: totalWxSamples,
      minTempC: temps.length > 0 ? round1(Math.min(...temps)) : null,
      maxTempC: temps.length > 0 ? round1(Math.max(...temps)) : null,
      avgTempC: avg(temps),
      minHumidityPct:
        humidities.length > 0 ? Math.round(Math.min(...humidities)) : null,
      maxHumidityPct:
        humidities.length > 0 ? Math.round(Math.max(...humidities)) : null,
      avgHumidityPct:
        humidities.length > 0
          ? Math.round(
              humidities.reduce((acc, v) => acc + v, 0) / humidities.length
            )
          : null,
      avgWindSpeedKmh: avg(winds),
      maxWindGustKmh: gusts.length > 0 ? Math.round(Math.max(...gusts)) : null,
      maxPrecipitationMmH:
        precips.length > 0 ? round1(Math.max(...precips)) : null,
      rainPercentagePct:
        totalWxSamples > 0 ? round1((rainSamples / totalWxSamples) * 100) : 0,
      predominantCondition,
      weatherAlerts,
    };
  }

  public buildGpxFromLog(log: MotoAtlasBlackBoxLog): string {
    const startMs = new Date(log.summary.startTime).getTime();
    const trkptsXml = log.telemetryTrack
      .map((pt) => {
        const ptTimeIso = new Date(startMs + pt.t * 1000).toISOString();
        const eleXml =
          pt.alt !== null ? `
        <ele>${pt.alt.toFixed(1)}</ele>` : '';

        const extLines: string[] = [];
        if (pt.ambientTempC !== null) {
          extLines.push(`<gpxtpx:atemp>${pt.ambientTempC.toFixed(1)}</gpxtpx:atemp>`);
        }
        if (pt.humidityPct !== null) {
          extLines.push(`<motoatlas:humidity>${pt.humidityPct}</motoatlas:humidity>`);
        }
        if (pt.windSpeedKmh !== null) {
          extLines.push(`<motoatlas:windKmh>${pt.windSpeedKmh}</motoatlas:windKmh>`);
        }
        if (pt.windGustKmh !== null) {
          extLines.push(`<motoatlas:windGustKmh>${pt.windGustKmh}</motoatlas:windGustKmh>`);
        }
        if (pt.precipitationMmH !== null) {
          extLines.push(
            `<motoatlas:precipMmH>${pt.precipitationMmH.toFixed(1)}</motoatlas:precipMmH>`
          );
        }
        if (pt.weatherCondition) {
          extLines.push(
            `<motoatlas:weather>${escapeXml(pt.weatherCondition)}</motoatlas:weather>`
          );
        }
        extLines.push(`<motoatlas:speedKmh>${pt.speedKmh.toFixed(1)}</motoatlas:speedKmh>`);
        extLines.push(`<motoatlas:leanDeg>${pt.leanAngleDeg.toFixed(1)}</motoatlas:leanDeg>`);

        const extensionsXml =
          extLines.length > 0
            ? `\n        <extensions>\n          <gpxtpx:TrackPointExtension>\n            ${extLines.join(
                '\n            '
              )}\n          </gpxtpx:TrackPointExtension>\n        </extensions>`
            : '';

        return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">${eleXml}
        <time>${ptTimeIso}</time>${extensionsXml}
      </trkpt>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas 3 BlackBox"
  xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"
  xmlns:motoatlas="https://motoatlas.app/xmlschemas/Telemetry/v1">
  <metadata>
    <name>${escapeXml(`MotoAtlas ${log.rideId.slice(0, 8)}`)}</name>
    <time>${log.summary.startTime}</time>
  </metadata>
  <trk>
    <name>${escapeXml(`${log.bike.brand} ${log.bike.model} (${log.routeMode})`)}</name>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
  }

  private saveCompletedLogLocally(
    jsonFileName: string,
    gpxFileName: string,
    log: MotoAtlasBlackBoxLog,
    gpxContent: string
  ): void {
    if ((log.summary?.durationSeconds ?? 0) <= MIN_VALID_LOG_DURATION_SECONDS) {
      return;
    }
    try {
      const raw = window.localStorage.getItem(COMPLETED_LOGS_STORAGE_KEY);
      const list = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
      list.unshift({
        rideId: log.rideId,
        createdAt: log.summary.endTime,
        jsonFileName,
        gpxFileName,
        log,
        gpxContent,
      });
      if (list.length > MAX_LOCAL_LOGS) {
        list.length = MAX_LOCAL_LOGS;
      }
      window.localStorage.setItem(
        COMPLETED_LOGS_STORAGE_KEY,
        JSON.stringify(list)
      );
    } catch {
      // ignora quota excedida
    }
  }

  public async stopRecordingAndSync(): Promise<StopRecordingResult | null> {
    if (!this.session) return null;

    const finishedSession = this.session;
    this.session = null;
    this.persistActiveSession();

    const endMs = Date.now();
    const endTimeIso = new Date(endMs).toISOString();
    const durationSeconds = Math.max(
      1,
      Math.round((endMs - finishedSession.startTimeMs) / 1000)
    );

    // Descarta silenciosamente registos com duração <= 5 minutos (300 segundos)
    if (durationSeconds <= MIN_VALID_LOG_DURATION_SECONDS) {
      this.syncStatus = 'IDLE';
      this.lastError = null;
      this.emitStatus();
      return null;
    }

    const distanceMeters = Math.round(finishedSession.distanceMeters);
    const avgSpeedKmh = round1(
      distanceMeters > 0 ? distanceMeters / 1000 / (durationSeconds / 3600) : 0
    );

    const etaDelta =
      typeof finishedSession.initialEtaSeconds === 'number'
        ? durationSeconds - finishedSession.initialEtaSeconds
        : null;

    const weatherSummary = this.buildWeatherSummary(
      finishedSession.telemetryTrack,
      finishedSession.safetyEvents
    );

    const finalLog: MotoAtlasBlackBoxLog = {
      schemaVersion: '3.1.0',
      appVersion: '3.1.0',
      rideId: finishedSession.rideId,
      riderProfile: finishedSession.riderProfile,
      routeMode: finishedSession.routeMode,
      bike: finishedSession.bike,
      summary: {
        startTime: finishedSession.startTimeIso,
        endTime: endTimeIso,
        durationSeconds,
        distanceMeters,
        avgSpeedKmh,
        maxSpeedKmh: round1(finishedSession.maxSpeedKmh),
        maxLeanLeftDeg: round1(finishedSession.maxLeanLeftDeg),
        maxLeanRightDeg: round1(finishedSession.maxLeanRightDeg),
        initialEtaSeconds: finishedSession.initialEtaSeconds,
        etaAccuracyDeltaSeconds: etaDelta,
      },
      weatherSummary,
      environmentSnapshots: finishedSession.environmentSnapshots,
      safetyEvents: finishedSession.safetyEvents,
      appAlerts: finishedSession.safetyEvents.map((e) => ({
        timestamp: e.timestamp,
        type: e.type,
        severity: e.severity,
        lat: e.lat,
        lon: e.lon,
        speedAtAlertKmh: e.speedAtAlertKmh,
        speedLimitKmh: e.speedLimitKmh ?? null,
        spokenText: e.spokenText || e.description,
      })),
      telemetryTrack: finishedSession.telemetryTrack,
    };

    const gpxContent = this.buildGpxFromLog(finalLog);
    const safeTimestamp = finishedSession.startTimeIso.replace(/[:.]/g, '-');
    const shortId = finishedSession.rideId.slice(0, 8);
    const jsonFileName = `MotoAtlas_BlackBox_${safeTimestamp}_${shortId}.json`;
    const gpxFileName = `MotoAtlas_BlackBox_${safeTimestamp}_${shortId}.gpx`;

    this.syncStatus = 'READY_TO_SYNC';
    this.lastExportedJsonName = jsonFileName;
    this.lastExportedGpxName = gpxFileName;
    this.saveCompletedLogLocally(jsonFileName, gpxFileName, finalLog, gpxContent);
    this.emitStatus();

    // Tenta sincronizar com Google Drive caso exista módulo de sync e token ativo
    const synced = await this.tryUploadToGoogleDrive(
      finalLog.rideId,
      jsonFileName,
      JSON.stringify(finalLog, null, 2),
      gpxFileName,
      gpxContent
    );

    if (synced) {
      this.syncStatus = 'VERIFIED';
      this.lastError = null;
      this.emitStatus();
      return {
        rideId: finalLog.rideId,
        syncStatus: 'VERIFIED',
        jsonFileName,
        gpxFileName,
        log: finalLog,
      };
    }

    this.syncStatus = 'LOCAL_SAVED';
    this.emitStatus();

    return {
      rideId: finalLog.rideId,
      syncStatus: 'LOCAL_SAVED',
      jsonFileName,
      gpxFileName,
      log: finalLog,
    };
  }

  private async tryUploadToGoogleDrive(
    rideId: string,
    jsonFileName: string,
    jsonContent: string,
    gpxFileName: string,
    gpxContent: string
  ): Promise<boolean> {
    try {
      const driveSyncMod = (await import('./soloDriveAutoSync').catch(
        () => null
      )) as unknown as Record<string, unknown> | null;
      if (!driveSyncMod) return false;

      this.syncStatus = 'UPLOADING';
      this.emitStatus();

      // Suporta qualquer assinatura exportada em soloDriveAutoSync
      const candidateFnNames = [
        'uploadBlackBoxFilesToDrive',
        'syncBlackBoxSessionToDrive',
        'syncBlackBoxLogToDrive',
        'uploadSessionToDrive',
      ];
      for (const fnName of candidateFnNames) {
        const fn = driveSyncMod[fnName];
        if (typeof fn === 'function') {
          const res = await (
            fn as (arg: Record<string, unknown>) => Promise<Record<string, unknown>>
          )({
            rideId,
            jsonFileName,
            jsonContent,
            gpxFileName,
            gpxContent,
          });
          if (res && (res.verified === true || res.success === true || res.fileId)) {
            this.markStoredLogSynced(rideId);
            return true;
          }
        }
      }

      const singleton = driveSyncMod.soloDriveAutoSync as
        | Record<string, unknown>
        | undefined;
      if (singleton) {
        for (const fnName of candidateFnNames) {
          const fn = singleton[fnName];
          if (typeof fn === 'function') {
            const res = await (
              fn as (arg: Record<string, unknown>) => Promise<Record<string, unknown>>
            )({
              rideId,
              jsonFileName,
              jsonContent,
              gpxFileName,
              gpxContent,
            });
            if (res && (res.verified === true || res.success === true || res.fileId)) {
              this.markStoredLogSynced(rideId);
              return true;
            }
          }
        }
      }
    } catch (err) {
      this.lastError =
        err instanceof Error
          ? err.message
          : 'Ficheiros guardados localmente (sem ligação ao Google Drive).';
    }
    return false;
  }

  private markStoredLogSynced(rideId: string): void {
    try {
      const raw = window.localStorage.getItem(COMPLETED_LOGS_STORAGE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as Array<Record<string, unknown>>;
      const updated = list.map((item) =>
        item.rideId === rideId ? { ...item, syncStatus: 'VERIFIED', synced: true } : item
      );
      window.localStorage.setItem(
        COMPLETED_LOGS_STORAGE_KEY,
        JSON.stringify(updated)
      );
    } catch {
      // ignora
    }
  }

  public async syncAllPendingSessions(): Promise<number> {
    const all = getAllStoredBlackBoxSessions() as unknown as Array<
      Record<string, unknown>
    >;
    const pending = all.filter((s) => s.syncStatus !== 'VERIFIED');
    let syncedCount = 0;

    for (const item of pending) {
      const rideId = String(item.rideId ?? '');
      const logObj = item.log as MotoAtlasBlackBoxLog | undefined;
      if (!rideId || !logObj) continue;
      const jsonFileName = String(
        item.jsonFileName ?? `MotoAtlas_BlackBox_${rideId}.json`
      );
      const gpxFileName = String(
        item.gpxFileName ?? `MotoAtlas_BlackBox_${rideId}.gpx`
      );
      const gpxContent =
        typeof item.gpxContent === 'string'
          ? item.gpxContent
          : this.buildGpxFromLog(logObj);

      const ok = await this.tryUploadToGoogleDrive(
        rideId,
        jsonFileName,
        JSON.stringify(logObj, null, 2),
        gpxFileName,
        gpxContent
      );
      if (ok) syncedCount += 1;
    }

    this.syncStatus = syncedCount > 0 ? 'VERIFIED' : this.syncStatus;
    this.emitStatus();
    return syncedCount;
  }

  public exportSessionJsonFile(rideId?: string): boolean {
    const all = getAllStoredBlackBoxSessions() as unknown as Array<
      Record<string, unknown>
    >;
    const target = rideId ? all.find((s) => s.rideId === rideId) : all[0];
    if (!target || !target.log) return false;
    const tRideId = String(target.rideId ?? 'session');
    const jsonFileName = String(
      target.jsonFileName ?? `MotoAtlas_BlackBox_${tRideId}.json`
    );
    triggerBrowserDownload(
      jsonFileName,
      JSON.stringify(target.log, null, 2),
      'application/json'
    );
    return true;
  }

  public exportSessionGpxFile(rideId?: string): boolean {
    const all = getAllStoredBlackBoxSessions() as unknown as Array<
      Record<string, unknown>
    >;
    const target = rideId ? all.find((s) => s.rideId === rideId) : all[0];
    if (!target || !target.log) return false;
    const tRideId = String(target.rideId ?? 'session');
    const gpxFileName = String(
      target.gpxFileName ?? `MotoAtlas_BlackBox_${tRideId}.gpx`
    );
    const gpxContent =
      typeof target.gpxContent === 'string'
        ? target.gpxContent
        : this.buildGpxFromLog(target.log as MotoAtlasBlackBoxLog);
    triggerBrowserDownload(
      gpxFileName,
      gpxContent,
      'application/gpx+xml'
    );
    return true;
  }
}

function triggerBrowserDownload(
  fileName: string,
  content: string,
  mimeType: string
): void {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch {
    // ignora em ambiente sem DOM
  }
}

export function getAllStoredBlackBoxSessions(): StoredBlackBoxSessionRecord[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(list)) return [];

    return list
      .filter((item) => {
        if (!item || typeof item.rideId !== 'string' || !item.log) return false;
        const logObj = item.log as MotoAtlasBlackBoxLog;
        const dur = logObj.summary?.durationSeconds ?? 0;
        return dur > MIN_VALID_LOG_DURATION_SECONDS;
      })
      .map((item) => {
        const log = item.log as MotoAtlasBlackBoxLog;
        const summary = log.summary ?? {
          startTime: String(item.createdAt ?? new Date().toISOString()),
          endTime: String(item.createdAt ?? new Date().toISOString()),
          durationSeconds: 0,
          distanceMeters: 0,
          avgSpeedKmh: 0,
          maxSpeedKmh: 0,
        };
        const syncStatus: BlackBoxSyncStatus =
          item.syncStatus === 'VERIFIED' || item.synced === true
            ? 'VERIFIED'
            : 'LOCAL_SAVED';
        const isoDate = String(item.createdAt ?? summary.endTime ?? new Date().toISOString());

        const record: Record<string, unknown> = {
          rideId: String(item.rideId),
          createdAt: isoDate,
          createdAtISO: isoDate,
          updatedAtISO: isoDate,
          startTime: summary.startTime,
          endTime: summary.endTime,
          durationSeconds: summary.durationSeconds ?? 0,
          distanceMeters: summary.distanceMeters ?? 0,
          avgSpeedKmh: summary.avgSpeedKmh ?? 0,
          maxSpeedKmh: summary.maxSpeedKmh ?? 0,
          samplesCount: Array.isArray(log.telemetryTrack)
            ? log.telemetryTrack.length
            : 0,
          syncStatus,
          jsonFileName: String(
            item.jsonFileName ?? `MotoAtlas_BlackBox_${item.rideId}.json`
          ),
          gpxFileName: String(
            item.gpxFileName ?? `MotoAtlas_BlackBox_${item.rideId}.gpx`
          ),
          log,
          gpxContent:
            typeof item.gpxContent === 'string'
              ? item.gpxContent
              : blackboxRecorderService.buildGpxFromLog(log),
        };
        return record as unknown as StoredBlackBoxSessionRecord;
      });
  } catch {
    return [];
  }
}

export const blackboxRecorderService = new BlackboxRecorderService();
