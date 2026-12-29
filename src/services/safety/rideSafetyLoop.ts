// src/services/safety/rideSafetyLoop.ts
import { rideStore } from '../../store/rideStore';
import { telemetryBus } from '../../store/telemetryBus';
import { RouteRadarMatcher } from '../../core/navigation/RouteRadarMatcher';
import { copilotSafetyService } from './copilotSafetyService';
import { trafficService } from './trafficService';
import { weatherService } from './weatherService';

class RideSafetyLoop {
  private intervalId: number | null = null;
  private radarMatcher = new RouteRadarMatcher();

  public start(geminiApiKey?: string): void {
    if (this.intervalId !== null) return;
    copilotSafetyService.resetSession();

    this.intervalId = window.setInterval(async () => {
      const { currentScreen, activeRoute, settings } = rideStore.getState();
      if (currentScreen !== 'ACTIVE_RIDE') return;

      const frame = telemetryBus.getLatest();
      if (frame.snappedLat === 0 && frame.snappedLon === 0) return;

      const nearestRadar = this.radarMatcher.findUpcomingRadar(
        [frame.snappedLon, frame.snappedLat],
        frame.headingDeg,
        frame.speedKmh,
        activeRoute,
        settings.radarAlertDistanceM
      );

      rideStore.setState({ activeRadarAlert: nearestRadar });

      const trafficSnapshot = trafficService.getCachedCorridorAlert(
        [frame.snappedLon, frame.snappedLat],
        activeRoute
      );
      const weatherSnapshot = weatherService.getCachedCorridorAlert(
        [frame.snappedLon, frame.snappedLat],
        activeRoute
      );

      await copilotSafetyService.evaluate(
        frame,
        {
          radar: nearestRadar,
          traffic: trafficSnapshot,
          weather: weatherSnapshot,
        },
        geminiApiKey
      );
    }, 2000);
  }

  public stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export const rideSafetyLoop = new RideSafetyLoop();
