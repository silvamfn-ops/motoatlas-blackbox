/**
 * MotoAtlas 3 — Tipagem Estrita da Caixa Negra Telemétrica (Schema v3.0.0)
 * Compatível com Safari iOS 15.8.8, Android e Exportação JSON / Google Drive.
 */

export type BlackBoxSyncState =
  | 'RECORDING'
  | 'READY_TO_SYNC'
  | 'UPLOADING'
  | 'VERIFIED';

export type TrafficLevel =
  | 'FREE_FLOW'
  | 'MODERATE'
  | 'HEAVY'
  | 'STANDSTILL'
  | 'UNKNOWN';

export type RiderOperationProfile = 'URBAN' | 'TOURING';

export type RouteCalculationMode = 'AI_SMART' | 'FAST' | 'NORMAL' | 'TOURING';

export interface TelemetryBikeSnapshot {
  brand: string;
  model: string;
  tankCapacityLiters: number;
  avgConsumptionL100km: number;
  activeRiderProfile: RiderOperationProfile;
}

export interface TelemetryRideSummary {
  startedAtISO: string;
  endedAtISO: string | null;
  durationSec: number;
  totalDistanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  maxLeanLeftDeg: number;
  maxLeanRightDeg: number;
  maxBrakingG: number;
  maxAccelerationG: number;
  elevationGainM: number;
  elevationLossM: number;
  estimatedFuelUsedLiters: number;
  criticalAlertsCount: number;
}

export interface EnvironmentSnapshot {
  t: number; // Unix timestamp em ms
  lat: number;
  lon: number;
  weatherCondition?: 'CLEAR' | 'CLOUDY' | 'RAIN' | 'FOG' | 'WIND' | 'UNKNOWN';
  temperatureC?: number | null;
  windSpeedKmh?: number | null;
  surfaceRisk?: 'DRY' | 'WET' | 'SLIPPERY' | 'UNKNOWN';
}

export interface BlackBoxAppAlert {
  id: string;
  t: number; // Unix timestamp em ms
  lat: number;
  lon: number;
  severity: 'CRITICAL' | 'MANEUVER' | 'INFO';
  category:
    | 'SPEED_CAMERA'
    | 'AVERAGE_SPEED_ZONE'
    | 'BLACK_SPOT_ANSR'
    | 'SPEED_EXCEEDED'
    | 'HARSH_BRAKING'
    | 'EXTREME_LEAN'
    | 'TRAFFIC_INCIDENT'
    | 'MANUAL_MARKER';
  message: string;
  speedAtAlertKmh: number;
  speedLimitKmh?: number;
}

/**
 * Frame telemétrico amostrado a 1 Hz na Caixa Negra.
 */
export interface TelemetryTrackPoint1Hz {
  /** Unix timestamp (ms) ou offset relativo conforme ciclo 1 Hz */
  t: number;
  lat: number;
  lon: number;
  alt: number | null;
  speedKmh: number;
  heading: number; // 0..359 graus
  leanAngleDeg: number; // Negativo = esquerda, Positivo = direita
  accelLongG: number; // Negativo = travagem, Positivo = aceleração
  accelLatG: number; // Força G lateral em curva
  roadName: string;
  speedLimitKmh: number | null;
  trafficLevel: TrafficLevel;
}

/**
 * Schema exato MotoAtlasBlackBoxLog v3.0.0
 */
export interface MotoAtlasBlackBoxLog {
  schemaVersion: '3.0.0';
  rideId: string;
  syncState: BlackBoxSyncState;
  riderProfile: RiderOperationProfile;
  routeMode: RouteCalculationMode;
  bike: TelemetryBikeSnapshot;
  summary: TelemetryRideSummary;
  environmentSnapshots: EnvironmentSnapshot[];
  appAlerts: BlackBoxAppAlert[];
  telemetryTrack: TelemetryTrackPoint1Hz[];
  driveSyncMeta?: {
    fileId?: string;
    fileName?: string;
    lastAttemptISO?: string;
    verifiedAtISO?: string;
    errorMessage?: string;
  };
}
