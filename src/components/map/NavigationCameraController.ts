// src/components/map/NavigationCameraController.ts
import maplibregl from 'maplibre-gl';
import { telemetryBus } from '../../store/telemetryBus';
import { TelemetryFrame } from '../../types/state';

export class NavigationCameraController {
  private map: maplibregl.Map;
  private unsubscribeBus: (() => void) | null = null;
  private rafId: number | null = null;
  private isFollowingUser = true;

  private targetCenter: [number, number] | null = null;
  private targetBearing = 0;
  private targetZoom = 16.5;
  private targetPitch = 52;

  private currentCenter: [number, number] | null = null;
  private currentBearing = 0;
  private currentZoom = 16.5;
  private currentPitch = 52;

  constructor(map: maplibregl.Map) {
    this.map = map;
    this.map.on('dragstart', () => {
      this.isFollowingUser = false;
    });
  }

  public start(): void {
    if (this.unsubscribeBus) return;

    this.unsubscribeBus = telemetryBus.subscribeImmediate((frame) => {
      this.onTelemetryUpdate(frame);
    });

    const tick = () => {
      this.renderFrame();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    this.unsubscribeBus?.();
    this.unsubscribeBus = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public recenter(): void {
    this.isFollowingUser = true;
    const latest = telemetryBus.getLatest();
    if (latest.snappedLat !== 0 && latest.snappedLon !== 0) {
      this.onTelemetryUpdate(latest);
    }
  }

  private onTelemetryUpdate(frame: TelemetryFrame): void {
    if (frame.snappedLat === 0 && frame.snappedLon === 0) return;

    this.targetCenter = [frame.snappedLon, frame.snappedLat];
    if (!this.currentCenter) {
      this.currentCenter = [...this.targetCenter];
    }

    if (frame.speedKmh > 4) {
      this.targetBearing = frame.headingDeg;
    }

    if (frame.speedKmh > 100) {
      this.targetZoom = 14.8;
      this.targetPitch = 58;
    } else if (frame.speedKmh > 65) {
      this.targetZoom = 15.6;
      this.targetPitch = 55;
    } else {
      this.targetZoom = 16.6;
      this.targetPitch = 48;
    }
  }

  private renderFrame(): void {
    if (!this.isFollowingUser || !this.targetCenter || !this.currentCenter) return;

    const alpha = 0.14;

    this.currentCenter[0] += (this.targetCenter[0] - this.currentCenter[0]) * alpha;
    this.currentCenter[1] += (this.targetCenter[1] - this.currentCenter[1]) * alpha;
    this.currentBearing = this.lerpAngleDeg(this.currentBearing, this.targetBearing, alpha);
    this.currentZoom += (this.targetZoom - this.currentZoom) * 0.08;
    this.currentPitch += (this.targetPitch - this.currentPitch) * 0.08;

    this.map.jumpTo({
      center: this.currentCenter,
      bearing: this.currentBearing,
      zoom: this.currentZoom,
      pitch: this.currentPitch,
    });
  }

  private lerpAngleDeg(current: number, target: number, t: number): number {
    const diff = ((target - current + 540) % 360) - 180;
    return (current + diff * t + 360) % 360;
  }
}
