import { TelemetryFrame } from '../types/state';

type TelemetryListener = (frame: TelemetryFrame) => void;

const INITIAL_FRAME: TelemetryFrame = {
  timestamp: Date.now(),
  lat: 38.7223,
  lon: -9.1393,
  alt: 0,
  speedKmh: 0,
  heading: 0,
  gpsAccuracyM: 99,
  leanAngleDeg: 0,
  accelLongG: 0,
  accelLatG: 0,
  snappedLat: 38.7223,
  snappedLon: -9.1393,
  activeSegmentIndex: 0,
  distanceAlongRouteM: 0,
  distanceToNextManeuverM: 0,
  distanceRemainingM: 0,
  etaSecondsRemaining: 0,
  isOffRoute: false,
  offRouteDistanceM: 0,
  currentRoadName: '',
  currentSpeedLimitKmh: null,
  activeRadarWarning: null,
  averageSpeedZone: null,
  continuousRidingMinutes: 0,
};

class TelemetryBus {
  private latestFrame: TelemetryFrame = { ...INITIAL_FRAME };
  private listeners: Set<TelemetryListener> = new Set();

  public getLatest(): TelemetryFrame {
    return this.latestFrame;
  }

  public publish(partial: Partial<TelemetryFrame>): TelemetryFrame {
    this.latestFrame = {
      ...this.latestFrame,
      ...partial,
      timestamp: partial.timestamp ?? Date.now(),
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

    let lastEmit = 0;
    const throttledListener: TelemetryListener = (frame) => {
      const now = Date.now();
      if (now - lastEmit >= throttleMs) {
        lastEmit = now;
        listener(frame);
      }
    };

    this.listeners.add(throttledListener);
    return () => this.listeners.delete(throttledListener);
  }

  public reset(): void {
    this.latestFrame = { ...INITIAL_FRAME, timestamp: Date.now() };
  }
}

export const telemetryBus = new TelemetryBus();
