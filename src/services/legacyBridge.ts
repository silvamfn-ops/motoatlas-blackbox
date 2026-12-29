import { buildCumulativeDistances } from './routing/routingService';
import { MotoAtlasBlackBoxLogV3 } from './rideOrchestrator';
import { telemetryBus } from '../store/telemetryBus';
import { ActiveRouteData, ManeuverStep, RouteCoordinate } from '../types/state';
import { GPSKalmanFilter } from '../core/navigation/GPSKalmanFilter';
import { RouteRadarMatcher } from '../core/navigation/RouteRadarMatcher';
import { RADARES_PT } from '../data/radaresPT';
import { localDatabase } from '../db/localDatabase';
import { googleDriveSyncService } from './googleDriveSyncService';

const kalmanFilter = new GPSKalmanFilter();
const radarMatcher = new RouteRadarMatcher(RADARES_PT);

export function filterGpsReading(
  rawLat: number,
  rawLon: number,
  rawAlt: number,
  rawSpeedKmh: number,
  rawHeading: number,
  accuracyM: number,
  timestampMs: number
): { pos: RouteCoordinate; speedKmh: number; heading: number } {
  const filtered = kalmanFilter.process({
    lat: rawLat,
    lon: rawLon,
    speed: rawSpeedKmh / 3.6,
    heading: rawHeading,
    accuracy: accuracyM,
    timestamp: timestampMs,
  });

  return {
    pos: { lat: filtered.lat, lon: filtered.lon, alt: rawAlt },
    speedKmh: filtered.speed !== undefined ? filtered.speed * 3.6 : rawSpeedKmh,
    heading: filtered.heading ?? rawHeading,
  };
}

export function evaluateProximityRadars(
  pos: RouteCoordinate,
  heading: number,
  activePolyline: RouteCoordinate[] | null
): void {
  const match = radarMatcher.checkProximity(
    pos.lat,
    pos.lon,
    heading,
    activePolyline ?? undefined
  );

  if (!match) {
    telemetryBus.publish({ activeRadarWarning: null });
    return;
  }

  telemetryBus.publish({
    activeRadarWarning: {
      radarId: match.id,
      type: match.type,
      distanceM: Math.round(match.distanceMeters),
      speedLimitKmh: match.speedLimit,
      spokenStage: 'NONE',
    },
  });
}

export async function importDriveGpxAsActiveRoute(): Promise<ActiveRouteData | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.gpx,application/gpx+xml';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);

      const text = await file.text();
      const xml = new DOMParser().parseFromString(text, 'application/xml');
      const trkpts = Array.from(xml.querySelectorAll('trkpt, rtept'));
      if (trkpts.length < 2) return resolve(null);

      const coordinates: RouteCoordinate[] = trkpts.map((pt) => ({
        lat: parseFloat(pt.getAttribute('lat') || '0'),
        lon: parseFloat(pt.getAttribute('lon') || '0'),
      }));

      resolve(buildActiveRouteFromGpxCoordinates(file.name.replace(/\.gpx$/i, ''), coordinates));
    };
    input.click();
  });
}

export async function persistAndSyncBlackboxLog(log: MotoAtlasBlackBoxLogV3): Promise<void> {
  await localDatabase.saveBlackboxLog(log);
  if (googleDriveSyncService.isAuthenticated()) {
    await googleDriveSyncService.uploadLogToDrive(log);
  }
}

export function buildActiveRouteFromGpxCoordinates(
  name: string,
  coordinates: RouteCoordinate[]
): ActiveRouteData {
  const cumulativeDistancesM = buildCumulativeDistances(coordinates);
  const totalDistanceM = cumulativeDistancesM[cumulativeDistancesM.length - 1] ?? 0;
  const steps: ManeuverStep[] = [
    {
      index: 0,
      type: 'DEPART',
      instructionRaw: 'Início GPX',
      roadName: name,
      coordinate: coordinates[0] ?? { lat: 0, lon: 0 },
      polylineStartIndex: 0,
      polylineEndIndex: 0,
      distanceFromStartM: 0,
      stepDistanceM: totalDistanceM,
      stepDurationS: Math.round(totalDistanceM / 18),
    },
    {
      index: 1,
      type: 'ARRIVE',
      instructionRaw: 'Destino GPX',
      roadName: name,
      coordinate: coordinates[coordinates.length - 1] ?? { lat: 0, lon: 0 },
      polylineStartIndex: Math.max(0, coordinates.length - 1),
      polylineEndIndex: Math.max(0, coordinates.length - 1),
      distanceFromStartM: totalDistanceM,
      stepDistanceM: 0,
      stepDurationS: 0,
    },
  ];

  return {
    id: `gpx_${Date.now()}`,
    source: 'GPX_DRIVE',
    originLabel: 'Início GPX',
    destinationLabel: name,
    totalDistanceM,
    baseDurationS: Math.round(totalDistanceM / 18),
    calibratedEtaS: Math.round(totalDistanceM / 18),
    polyline: coordinates,
    cumulativeDistancesM,
    steps,
  };
}

export { googleDriveSyncService, localDatabase };
