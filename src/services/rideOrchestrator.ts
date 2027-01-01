import { blackspotMatcher } from '../core/navigation/BlackspotMatcher';
import { liveEnvironmentService } from './context/liveEnvironmentService';
import { navigationEngine } from '../core/navigation/NavigationEngine';
import { rideStore } from '../store/rideStore';
import { telemetryBus } from '../store/telemetryBus';
import { ActiveRouteData, RouteCoordinate } from '../types/state';
import { calculateDeterministicRoute } from './routing/routingService';
import {
  BlackboxAlertRecord,
  copilotSafetyService,
  CopilotTelemetryInput,
  emitBlackspotAlert,
} from './safety/copilotSafetyService';

export interface BlackboxTrackPoint {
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
  speedLimitKmh: number | null;
  trafficLevel: number;
}

export interface MotoAtlasBlackBoxLogV3 {
  schemaVersion: '3.0.0';
  appVersion: '4.0.0';
  rideId: string;
  riderProfile: string;
  routeMode: string;
  summary: {
    startTime: string;
    endTime: string;
    durationSeconds: number;
    distanceMeters: number;
    avgSpeedKmh: number;
    maxSpeedKmh: number;
    maxLeanLeftDeg: number;
    maxLeanRightDeg: number;
  };
  appAlerts: BlackboxAlertRecord[];
  telemetryTrack: BlackboxTrackPoint[];
}

interface ActiveAvgSpeedTracking {
  zoneId: string;
  speedLimitKmh: number;
  entryTimestampMs: number;
  entryDistanceM: number;
  totalZoneLengthM: number;
}

class RideOrchestrator {
  private recorderInterval: number | null = null;
  private copilotInterval: number | null = null;
  private isRerouting = false;

  private currentRideId: string | null = null;
  private rideStartTimeMs = 0;
  private trackPoints: BlackboxTrackPoint[] = [];
  private recordedAlerts: BlackboxAlertRecord[] = [];
  private maxSpeedKmh = 0;
  private maxLeanLeftDeg = 0;
  private maxLeanRightDeg = 0;
  private activeAvgZone: ActiveAvgSpeedTracking | null = null;

  constructor() {
    navigationEngine.setRerouteHandler((pos) => {
      this.handleAutomaticReroute(pos);
    });

    copilotSafetyService.configure({
      onAlertLogged: (record) => {
        if (this.currentRideId) {
          this.recordedAlerts.push(record);
        }
      },
    });
  }

  public async startRideSession(
    rideId: string,
    route: ActiveRouteData | null
  ): Promise<void> {
    this.stopIntervals();

    this.currentRideId = rideId;
    this.rideStartTimeMs = Date.now();
    this.trackPoints = [];
    this.recordedAlerts = [];
    this.maxSpeedKmh = 0;
    this.maxLeanLeftDeg = 0;
    this.maxLeanRightDeg = 0;
    this.activeAvgZone = null;

    copilotSafetyService.resetSession();

    this.recorderInterval = window.setInterval(() => {
      this.captureTelemetrySecond();
    }, 1000);

    this.copilotInterval = window.setInterval(() => {
      this.runSafetyEvaluationCycle(route);
    }, 3000);
  }

  public async finishAndSyncRideSession(
    saveToIndexedDbFn: (log: MotoAtlasBlackBoxLogV3) => Promise<void>,
    uploadToDriveFn?: (log: MotoAtlasBlackBoxLogV3) => Promise<boolean>
  ): Promise<MotoAtlasBlackBoxLogV3 | null> {
    this.stopIntervals();

    if (!this.currentRideId) return null;

    const endTimeMs = Date.now();
    const durationSeconds = Math.max(1, Math.round((endTimeMs - this.rideStartTimeMs) / 1000));
    const finalFrame = telemetryBus.getLatest();
    const store = rideStore.getState();

    const totalDistanceM =
      this.trackPoints.length > 1
        ? this.trackPoints.reduce((acc, pt, idx, arr) => {
            if (idx === 0) return 0;
            const dt = pt.t - arr[idx - 1].t;
            return acc + (pt.speedKmh / 3.6) * dt;
          }, 0)
        : finalFrame.distanceAlongRouteM;

    const avgSpeedKmh = (totalDistanceM / durationSeconds) * 3.6;

    const logPayload: MotoAtlasBlackBoxLogV3 = {
      schemaVersion: '3.0.0',
      appVersion: '4.0.0',
      rideId: this.currentRideId,
      riderProfile: store.riderProfile,
      routeMode: store.rideMode,
      summary: {
        startTime: new Date(this.rideStartTimeMs).toISOString(),
        endTime: new Date(endTimeMs).toISOString(),
        durationSeconds,
        distanceMeters: Math.round(totalDistanceM),
        avgSpeedKmh: Math.round(avgSpeedKmh * 10) / 10,
        maxSpeedKmh: Math.round(this.maxSpeedKmh * 10) / 10,
        maxLeanLeftDeg: Math.round(this.maxLeanLeftDeg * 10) / 10,
        maxLeanRightDeg: Math.round(this.maxLeanRightDeg * 10) / 10,
      },
      appAlerts: [...this.recordedAlerts],
      telemetryTrack: [...this.trackPoints],
    };

    await saveToIndexedDbFn(logPayload);

    if (uploadToDriveFn && store.googleAuth.isAuthenticated) {
      try {
        await uploadToDriveFn(logPayload);
      } catch (err) {
        console.warn('[RideOrchestrator] Sync pending:', err);
      }
    }

    this.currentRideId = null;
    return logPayload;
  }

  private captureTelemetrySecond(): void {
    const f = telemetryBus.getLatest();
    const t = Math.floor((Date.now() - this.rideStartTimeMs) / 1000);

    if (f.speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = f.speedKmh;
    if (f.leanAngleDeg < 0 && Math.abs(f.leanAngleDeg) > this.maxLeanLeftDeg) {
      this.maxLeanLeftDeg = Math.abs(f.leanAngleDeg);
    }
    if (f.leanAngleDeg > 0 && f.leanAngleDeg > this.maxLeanRightDeg) {
      this.maxLeanRightDeg = f.leanAngleDeg;
    }

    this.trackPoints.push({
      t,
      lat: Number(f.lat.toFixed(6)),
      lon: Number(f.lon.toFixed(6)),
      alt: Math.round(f.alt * 10) / 10,
      speedKmh: Math.round(f.speedKmh * 10) / 10,
      heading: Math.round(f.heading),
      leanAngleDeg: Math.round(f.leanAngleDeg * 10) / 10,
      accelLongG: Math.round(f.accelLongG * 100) / 100,
      accelLatG: Math.round(f.accelLatG * 100) / 100,
      roadName: f.currentRoadName,
      speedLimitKmh: f.currentSpeedLimitKmh,
      trafficLevel: 1,
    });
  }

  public updateAverageSpeedZone(
    zone: { zoneId: string; speedLimitKmh: number; totalLengthM: number } | null
  ): void {
    const f = telemetryBus.getLatest();

    if (!zone) {
      this.activeAvgZone = null;
      telemetryBus.publish({ averageSpeedZone: null });
      return;
    }

    if (!this.activeAvgZone || this.activeAvgZone.zoneId !== zone.zoneId) {
      this.activeAvgZone = {
        zoneId: zone.zoneId,
        speedLimitKmh: zone.speedLimitKmh,
        entryTimestampMs: Date.now(),
        entryDistanceM: f.distanceAlongRouteM,
        totalZoneLengthM: zone.totalLengthM,
      };
    }

    const elapsedHours = Math.max(1, (Date.now() - this.activeAvgZone.entryTimestampMs) / 1000) / 3600;
    const distanceCoveredKm = Math.max(0, (f.distanceAlongRouteM - this.activeAvgZone.entryDistanceM) / 1000);
    const currentAvgKmh = distanceCoveredKm > 0.05 ? distanceCoveredKm / elapsedHours : f.speedKmh;
    const distanceRemainingM = Math.max(
      0,
      this.activeAvgZone.totalZoneLengthM - distanceCoveredKm * 1000
    );

    telemetryBus.publish({
      averageSpeedZone: {
        zoneId: zone.zoneId,
        speedLimitKmh: zone.speedLimitKmh,
        currentAvgKmh,
        distanceRemainingM,
        isExceedingThreshold: currentAvgKmh >= zone.speedLimitKmh - 2,
      },
    });
  }

  private async runSafetyEvaluationCycle(_route: ActiveRouteData | null): Promise<void> {
    const f = telemetryBus.getLatest();
    const store = rideStore.getState();

    const payload: CopilotTelemetryInput = {
      perfil_conducao: store.riderProfile,
      velocidade_atual_kmh: Math.round(f.speedKmh),
      limite_via_kmh: f.currentSpeedLimitKmh,
      tipo_via:
        (f.currentSpeedLimitKmh ?? 50) >= 100
          ? 'Autoestrada'
          : (f.currentSpeedLimitKmh ?? 50) >= 70
          ? 'IC / Nacional'
          : 'Urbana',
      transito: liveEnvironmentService.getCached().traffic,
      radares: f.averageSpeedZone
        ? {
            id_radar: f.averageSpeedZone.zoneId,
            tipo: 'Velocidade Média',
            distancia_m: Math.round(f.averageSpeedZone.distanceRemainingM),
            limite_radar_kmh: f.averageSpeedZone.speedLimitKmh,
            velocidade_media_trecho_kmh: Math.round(f.averageSpeedZone.currentAvgKmh),
          }
        : f.activeRadarWarning
        ? {
            id_radar: f.activeRadarWarning.radarId,
            tipo: f.activeRadarWarning.type === 'MOBILE' ? 'Móvel' : 'Fixo',
            distancia_m: Math.round(f.activeRadarWarning.distanceM),
            limite_radar_kmh: f.activeRadarWarning.speedLimitKmh,
            velocidade_media_trecho_kmh: null,
          }
        : {
            id_radar: null,
            tipo: 'Nenhum',
            distancia_m: null,
            limite_radar_kmh: null,
            velocidade_media_trecho_kmh: null,
          },
      meteorologia: liveEnvironmentService.getCached().weather,
      tempo_conducao_continua_min: f.continuousRidingMinutes,
    };

    const blackspotMatch = blackspotMatcher.checkProximity(
      f.lat,
      f.lon,
      f.heading,
      f.timestamp
    );
    if (blackspotMatch) {
      const shouldSpeak = blackspotMatcher.shouldSpeakAlert(blackspotMatch.point.id, f.timestamp);
      emitBlackspotAlert({
        id: blackspotMatch.point.id,
        name: blackspotMatch.point.name,
        road: blackspotMatch.point.road,
        distanceMeters: blackspotMatch.distanceMeters,
        severity: blackspotMatch.point.severity,
        reason: blackspotMatch.point.reason,
        speak: shouldSpeak,
      });
    }

    void liveEnvironmentService.refreshIfStale(f.lat, f.lon, f.timestamp);
    await copilotSafetyService.processTelemetrySnapshot(payload);
  }

  private async handleAutomaticReroute(currentPos: RouteCoordinate): Promise<void> {
    const store = rideStore.getState();
    if (this.isRerouting || store.rideMode !== 'TURN_BY_TURN' || !store.activeRoute) return;

    this.isRerouting = true;
    try {
      const newRoute = await calculateDeterministicRoute(
        currentPos,
        store.activeRoute.destinationLabel,
        store.riderProfile
      );
      navigationEngine.resetForNewRoute();
      rideStore.startTurnByTurnRide(newRoute, this.currentRideId ?? `ride_${Date.now()}`);
    } catch (err) {
      console.warn('[RideOrchestrator] Reroute error:', err);
    } finally {
      this.isRerouting = false;
    }
  }

  private stopIntervals(): void {
    if (this.recorderInterval !== null) {
      window.clearInterval(this.recorderInterval);
      this.recorderInterval = null;
    }
    if (this.copilotInterval !== null) {
      window.clearInterval(this.copilotInterval);
      this.copilotInterval = null;
    }
  }
}

export const rideOrchestrator = new RideOrchestrator();
