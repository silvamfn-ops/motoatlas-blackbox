import { TelemetryFrame } from '../types/state';

type TelemetryListener = (frame: TelemetryFrame) => void;

export type SpeedLimitSource = 'RADAR' | 'OSM_GPS' | 'ROAD_CLASS' | 'FALLBACK_URBAN';

export function resolveSpeedLimitChain(params: {
  explicitLimit?: number | null;
  radarLimit?: number | null;
  roadClass?: string | null;
  roadName?: string | null;
  hasGpsFix: boolean;
}): { limit: number | null; source: SpeedLimitSource | null } {
  if (typeof params.radarLimit === 'number' && params.radarLimit > 0) {
    return { limit: Math.round(params.radarLimit), source: 'RADAR' };
  }
  if (typeof params.explicitLimit === 'number' && params.explicitLimit > 0) {
    return { limit: Math.round(params.explicitLimit), source: 'OSM_GPS' };
  }

  const cls = (params.roadClass || '').toLowerCase().trim();
  const name = (params.roadName || '').toUpperCase().trim();

  if (cls.includes('motorway') || /^A\d{1,2}\b/.test(name) || /^IP\d+\b/.test(name)) {
    return { limit: 120, source: 'ROAD_CLASS' };
  }
  if (/^IC\d+\b/.test(name) || cls.includes('trunk')) {
    return { limit: 100, source: 'ROAD_CLASS' };
  }
  if (
    cls.includes('primary') ||
    cls.includes('secondary') ||
    /^(EN|ER|EM|N|R)\s*\d+/.test(name)
  ) {
    return { limit: 90, source: 'ROAD_CLASS' };
  }
  if (cls.includes('living_street') || cls.includes('pedestrian') || cls.includes('footway')) {
    return { limit: 20, source: 'ROAD_CLASS' };
  }
  if (cls.includes('residential') || cls.includes('tertiary') || cls.includes('unclassified')) {
    return { limit: 50, source: 'ROAD_CLASS' };
  }

  if (params.hasGpsFix || (params.roadName && params.roadName.trim().length > 0)) {
    return { limit: 50, source: 'FALLBACK_URBAN' };
  }
  return { limit: null, source: null };
}

function sanitizeRoadName(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || /^[-–—/]+$/.test(cleaned)) return '';
  return cleaned;
}

const INITIAL_FRAME: TelemetryFrame = {
  timestamp: Date.now(),
  lat: 37.7225,
  lon: -8.7828,
  alt: 0,
  speedKmh: 0,
  heading: 0,
  gpsAccuracyM: 99,
  leanAngleDeg: 0,
  accelLongG: 0,
  accelLatG: 0,
  snappedLat: 37.7225,
  snappedLon: -8.7828,
  activeSegmentIndex: 0,
  distanceAlongRouteM: 0,
  distanceToNextManeuverM: 0,
  distanceRemainingM: 0,
  etaSecondsRemaining: 0,
  isOffRoute: false,
  offRouteDistanceM: 0,
  currentRoadName: '',
  roadClass: null,
  currentSpeedLimitKmh: null,
  speedLimitSource: null,
  isRoadNameStale: false,
  activeRadarWarning: null,
  averageSpeedZone: null,
  continuousRidingMinutes: 0,
};

class TelemetryBus {
  private latestFrame: TelemetryFrame = { ...INITIAL_FRAME };
  private hasRealGpsFix = false;
  private listeners: Set<TelemetryListener> = new Set();
  private candidateRoadName = '';
  private candidateRoadHits = 0;
  private lastRoadChangeTs = 0;

  public getLatest(): TelemetryFrame {
    return this.latestFrame;
  }

  public hasGpsFix(): boolean {
    return this.hasRealGpsFix;
  }

  public publish(partial: Partial<TelemetryFrame>): TelemetryFrame {
    if (
      typeof partial.lat === 'number' &&
      typeof partial.lon === 'number' &&
      (partial.gpsAccuracyM ?? 99) < 80
    ) {
      this.hasRealGpsFix = true;
    }

    const now = partial.timestamp ?? Date.now();
    const prev = this.latestFrame;

    let nextRoadName = prev.currentRoadName;
    let isRoadNameStale = prev.isRoadNameStale ?? false;

    if (partial.currentRoadName !== undefined) {
      const incoming = sanitizeRoadName(partial.currentRoadName);
      if (incoming) {
        if (incoming === prev.currentRoadName) {
          nextRoadName = incoming;
          isRoadNameStale = false;
          this.candidateRoadName = '';
          this.candidateRoadHits = 0;
        } else if (!prev.currentRoadName) {
          nextRoadName = incoming;
          isRoadNameStale = false;
          this.lastRoadChangeTs = now;
          this.candidateRoadName = '';
          this.candidateRoadHits = 0;
        } else {
          if (this.candidateRoadName === incoming) {
            this.candidateRoadHits += 1;
          } else {
            this.candidateRoadName = incoming;
            this.candidateRoadHits = 1;
          }
          const elapsedSinceChange = now - this.lastRoadChangeTs;
          if (this.candidateRoadHits >= 2 || elapsedSinceChange >= 1800) {
            nextRoadName = incoming;
            isRoadNameStale = false;
            this.lastRoadChangeTs = now;
            this.candidateRoadName = '';
            this.candidateRoadHits = 0;
          }
        }
      } else if (prev.currentRoadName) {
        nextRoadName = prev.currentRoadName;
        isRoadNameStale = true;
      }
    }

    const mergedRoadClass =
      partial.roadClass !== undefined ? partial.roadClass : prev.roadClass;
    const mergedRadar =
      partial.activeRadarWarning !== undefined
        ? partial.activeRadarWarning
        : prev.activeRadarWarning;
    const radarLimit =
      mergedRadar && typeof mergedRadar.speedLimitKmh === 'number' && mergedRadar.speedLimitKmh > 0
        ? mergedRadar.speedLimitKmh
        : null;

    const resolvedLimit = resolveSpeedLimitChain({
      explicitLimit:
        partial.currentSpeedLimitKmh !== undefined
          ? partial.currentSpeedLimitKmh
          : prev.currentSpeedLimitKmh,
      radarLimit,
      roadClass: mergedRoadClass,
      roadName: nextRoadName,
      hasGpsFix: this.hasRealGpsFix,
    });

    this.latestFrame = {
      ...prev,
      ...partial,
      timestamp: now,
      currentRoadName: nextRoadName,
      roadClass: mergedRoadClass,
      isRoadNameStale,
      currentSpeedLimitKmh: resolvedLimit.limit,
      speedLimitSource: resolvedLimit.source,
    };

    this.listeners.forEach((listener) => {
      try {
        listener(this.latestFrame);
      } catch (err) {
        console.error('[TelemetryBus] Listener error:', err);
      }
    });

    return this.latestFrame;
  }

  public subscribe(listener: TelemetryListener, throttleMs = 0): () => void {
    if (throttleMs <= 0) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    let lastCall = 0;
    const throttled: TelemetryListener = (frame) => {
      const now = Date.now();
      if (now - lastCall >= throttleMs) {
        lastCall = now;
        listener(frame);
      }
    };
    this.listeners.add(throttled);
    return () => this.listeners.delete(throttled);
  }
}

export const telemetryBus = new TelemetryBus();
