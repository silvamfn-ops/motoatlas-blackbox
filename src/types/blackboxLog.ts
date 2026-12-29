/**
 * MotoAtlas 3 — Contrato de Dados da Caixa Negra (Secção 3)
 * Schema: MotoAtlasBlackBoxLog v3.0
 * Destino: Leitura forense e reconstrução de viagem no MotoAtlas Replay.
 */

export type BlackBoxSyncState =
  | 'RECORDING'
  | 'READY_TO_SYNC'
  | 'UPLOADING'
  | 'VERIFIED'
  | 'SYNC_ERROR';

export interface BlackBoxBikeInfo {
  brand: string;
  model: string;
}

export interface BlackBoxSummary {
  startTime: string;
  endTime: string;
  durationSeconds: number;
  distanceMeters: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  initialEtaSeconds: number;
  etaAccuracyDeltaSeconds: number;
}

export interface BlackBoxWeatherSnapshot {
  tempC: number;
  windKmh: number;
  windGustKmh: number;
  precipitationMm: number;
  conditionCode: string;
}

export interface BlackBoxTrafficSnapshot {
  congestionLevel: number;
  flowSpeedKmh: number;
  freeFlowSpeedKmh: number;
}

export interface BlackBoxEnvironmentSnapshot {
  timestamp: string;
  weather: BlackBoxWeatherSnapshot;
  traffic: BlackBoxTrafficSnapshot;
}

export interface BlackBoxAppAlert {
  timestamp: string;
  type: string;
  severity: 'CRITICAL' | 'MANEUVER' | 'INFO' | string;
  lat: number;
  lon: number;
  speedAtAlertKmh: number;
  speedLimitKmh: number;
  spokenText: string;
}

export interface BlackBoxTelemetryPoint {
  t: number;
  lat: number;
  lon: number;
  alt: number;
  speedKmh: number;
  heading: number;
  leanAngleDeg: number;
  accelLongG: number;
  accelLatG: number;
  roadName: string;
  speedLimitKmh: number;
  trafficLevel: number;
}

/**
 * Contrato JSON oficial `MotoAtlasBlackBoxLog v3.0` (Secção 3).
 */
export interface MotoAtlasBlackBoxLogV3 {
  schemaVersion: '3.0.0';
  appVersion: '3.0.0';
  rideId: string;
  riderProfile: 'URBAN_RIDER' | 'TOURING' | string;
  routeMode: 'FAST' | 'CURVY' | 'AVOID_TOLLS' | 'FREE_RIDE' | string;
  bike: BlackBoxBikeInfo;
  summary: BlackBoxSummary;
  environmentSnapshots: BlackBoxEnvironmentSnapshot[];
  appAlerts: BlackBoxAppAlert[];
  telemetryTrack: BlackBoxTelemetryPoint[];
}

export interface StoredBlackBoxRideRecord {
  rideId: string;
  state: BlackBoxSyncState;
  createdAtISO: string;
  updatedAtISO: string;
  verifiedAtISO: string | null;
  eligibleForPurgeAfterISO: string | null;
  driveFolderId: string | null;
  driveJsonFileId: string | null;
  driveGpxFileId: string | null;
  uploadedByteSize: number;
  lastError: string | null;
  retryCount: number;
  includeGpxExport: boolean;
  payload: MotoAtlasBlackBoxLogV3;
}
