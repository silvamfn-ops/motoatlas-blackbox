// src/store/telemetryBus.ts
import { TelemetryFrame } from '../types/state';

type TelemetryListener = (frame: TelemetryFrame) => void;

const INITIAL_FRAME: TelemetryFrame = {
  timestamp: 0,
  rawLat: 0,
  rawLon: 0,
  snappedLat: 0,
  snappedLon: 0,
  headingDeg: 0,
  speedKmh: 0,
  gpsAccuracyM: 999,
  leanAngleDeg: 0,
  gForceLon: 0,
  gForceLat: 0,
  routeDistanceTraveledM: 0,
  crossTrackErrorM: 0,
  isOffRoute: false,
};

class TelemetryBus {
  private latestFrame: TelemetryFrame = { ...INITIAL_FRAME };
  private immediateListeners = new Set<TelemetryListener>();
  private throttledListeners = new Set<TelemetryListener>();
  private lastUiEmitTime = 0;
  private readonly uiThrottleMs = 250; // Máx. 4Hz para UI React no iPhone 7 Plus

  public getLatest(): TelemetryFrame {
    return this.latestFrame;
  }

  public publish(partial: Partial<TelemetryFrame>): void {
    this.latestFrame = {
      ...this.latestFrame,
      ...partial,
      timestamp: partial.timestamp ?? Date.now(),
    };

    this.immediateListeners.forEach((listener) => {
      try {
        listener(this.latestFrame);
      } catch (err) {
        console.error('[TelemetryBus] Erro num listener imediato:', err);
      }
    });

    const now = performance.now();
    if (now - this.lastUiEmitTime >= this.uiThrottleMs) {
      this.lastUiEmitTime = now;
      this.throttledListeners.forEach((listener) => {
        try {
          listener(this.latestFrame);
        } catch (err) {
          console.error('[TelemetryBus] Erro num listener UI:', err);
        }
      });
    }
  }

  public subscribeImmediate(listener: TelemetryListener): () => void {
    this.immediateListeners.add(listener);
    return () => this.immediateListeners.delete(listener);
  }

  public subscribeUI(listener: TelemetryListener): () => void {
    this.throttledListeners.add(listener);
    listener(this.latestFrame);
    return () => this.throttledListeners.delete(listener);
  }

  public reset(): void {
    this.latestFrame = { ...INITIAL_FRAME };
  }
}

export const telemetryBus = new TelemetryBus();
