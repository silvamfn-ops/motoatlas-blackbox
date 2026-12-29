// src/services/storage/blackboxRecorderService.ts
import { telemetryBus } from '../../store/telemetryBus';
import { RiderProfile, RideMode, TelemetryFrame } from '../../types/state';
import { localDatabase } from './localDatabase';

export interface BlackboxAlertEvent {
  timestamp: number;
  category: string;
  message: string;
  lat: number;
  lon: number;
  speedKmh: number;
}

export interface MotoAtlasBlackBoxLogV3 {
  schemaVersion: '3.0';
  sessionId: string;
  rideMode: RideMode;
  riderProfile: RiderProfile;
  startedAt: number;
  endedAt?: number;
  stats: {
    totalDistanceM: number;
    maxSpeedKmh: number;
    maxLeanLeftDeg: number;
    maxLeanRightDeg: number;
    sampleCount: number;
  };
  samples: Array<{
    t: number;
    lat: number;
    lon: number;
    spd: number;
    hdg: number;
    lean: number;
    gLon: number;
    gLat: number;
    acc: number;
  }>;
  appAlerts: BlackboxAlertEvent[];
}

class BlackboxRecorderService {
  private activeLog: MotoAtlasBlackBoxLogV3 | null = null;
  private unsubscribeBus: (() => void) | null = null;
  private lastRecordedSecond = 0;
  private lastSampleCoords: [number, number] | null = null;
  private dirtySamplesSinceLastFlush = 0;

  public async startSession(
    rideMode: RideMode,
    riderProfile: RiderProfile
  ): Promise<string> {
    const now = Date.now();
    const sessionId = `bbx_${new Date(now).toISOString().replace(/[:.]/g, '-')}`;

    this.activeLog = {
      schemaVersion: '3.0',
      sessionId,
      rideMode,
      riderProfile,
      startedAt: now,
      stats: {
        totalDistanceM: 0,
        maxSpeedKmh: 0,
        maxLeanLeftDeg: 0,
        maxLeanRightDeg: 0,
        sampleCount: 0,
      },
      samples: [],
      appAlerts: [],
    };

    this.lastRecordedSecond = 0;
    this.lastSampleCoords = null;
    this.dirtySamplesSinceLastFlush = 0;

    await localDatabase.saveBlackboxLog(this.activeLog);

    this.unsubscribeBus = telemetryBus.subscribeImmediate((frame) => {
      this.onTelemetryFrame(frame);
    });

    return sessionId;
  }

  public logAppAlert(alert: BlackboxAlertEvent): void {
    if (!this.activeLog) return;
    this.activeLog.appAlerts.push(alert);
  }

  public async stopAndFinalizeSession(): Promise<MotoAtlasBlackBoxLogV3 | null> {
    this.unsubscribeBus?.();
    this.unsubscribeBus = null;

    if (!this.activeLog) return null;

    this.activeLog.endedAt = Date.now();
    const finalized = { ...this.activeLog };
    await localDatabase.saveBlackboxLog(finalized);

    this.activeLog = null;
    return finalized;
  }

  private onTelemetryFrame(frame: TelemetryFrame): void {
    if (!this.activeLog) return;
    if (frame.snappedLat === 0 && frame.snappedLon === 0) return;

    const currentSecond = Math.floor(frame.timestamp / 1000);
    if (currentSecond <= this.lastRecordedSecond) return;
    this.lastRecordedSecond = currentSecond;

    if (this.lastSampleCoords) {
      const dLat = (frame.snappedLat - this.lastSampleCoords[1]) * 111320;
      const dLon =
        (frame.snappedLon - this.lastSampleCoords[0]) *
        111320 *
        Math.cos((frame.snappedLat * Math.PI) / 180);
      const stepDist = Math.hypot(dLat, dLon);
      if (stepDist < 120) {
        this.activeLog.stats.totalDistanceM += stepDist;
      }
    }
    this.lastSampleCoords = [frame.snappedLon, frame.snappedLat];

    if (frame.speedKmh > this.activeLog.stats.maxSpeedKmh) {
      this.activeLog.stats.maxSpeedKmh = Math.round(frame.speedKmh);
    }
    if (frame.leanAngleDeg < 0 && Math.abs(frame.leanAngleDeg) > this.activeLog.stats.maxLeanLeftDeg) {
      this.activeLog.stats.maxLeanLeftDeg = Math.round(Math.abs(frame.leanAngleDeg));
    }
    if (frame.leanAngleDeg > 0 && frame.leanAngleDeg > this.activeLog.stats.maxLeanRightDeg) {
      this.activeLog.stats.maxLeanRightDeg = Math.round(frame.leanAngleDeg);
    }

    this.activeLog.samples.push({
      t: frame.timestamp,
      lat: Number(frame.snappedLat.toFixed(6)),
      lon: Number(frame.snappedLon.toFixed(6)),
      spd: Math.round(frame.speedKmh),
      hdg: Math.round(frame.headingDeg),
      lean: Number(frame.leanAngleDeg.toFixed(1)),
      gLon: Number(frame.gForceLon.toFixed(2)),
      gLat: Number(frame.gForceLat.toFixed(2)),
      acc: Math.round(frame.gpsAccuracyM),
    });

    this.activeLog.stats.sampleCount++;
    this.dirtySamplesSinceLastFlush++;

    if (this.dirtySamplesSinceLastFlush >= 10) {
      this.dirtySamplesSinceLastFlush = 0;
      localDatabase.saveBlackboxLog(this.activeLog).catch(() => {});
    }
  }
}

export const blackboxRecorderService = new BlackboxRecorderService();
