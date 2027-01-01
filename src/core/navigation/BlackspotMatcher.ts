import { BlackspotPoint, PONTOS_NEGROS_PT } from '../../data/pontosNegrosPT';
import { RouteCoordinate } from '../../types/state';
import { angleDifference, computeBearing, haversineMeters } from './GeoMath';

export interface BlackspotMatchResult {
  point: BlackspotPoint;
  distanceMeters: number;
}

export class BlackspotMatcher {
  private lastAlertedId: string | null = null;
  private lastAlertedTs = 0;

  constructor(private readonly points: BlackspotPoint[] = PONTOS_NEGROS_PT) {}

  public checkProximity(
    lat: number,
    lon: number,
    heading: number,
    nowMs = Date.now()
  ): BlackspotMatchResult | null {
    const pos: RouteCoordinate = { lat, lon };
    let closest: BlackspotMatchResult | null = null;
    let bestDist = Infinity;

    for (const pt of this.points) {
      const dist = haversineMeters(pos, { lat: pt.lat, lon: pt.lon });
      const alertRange = Math.max(pt.radiusM, 380);
      if (dist > alertRange) continue;

      if (typeof pt.heading === 'number') {
        const bearingToPt = computeBearing(pos, { lat: pt.lat, lon: pt.lon });
        const headingOk =
          angleDifference(heading, pt.heading) <= 65 ||
          angleDifference(heading, bearingToPt) <= 55;
        if (!headingOk) continue;
      }

      if (dist < bestDist) {
        bestDist = dist;
        closest = { point: pt, distanceMeters: dist };
      }
    }

    if (!closest) return null;

    if (
      this.lastAlertedId === closest.point.id &&
      nowMs - this.lastAlertedTs < 90_000
    ) {
      return closest;
    }

    this.lastAlertedId = closest.point.id;
    this.lastAlertedTs = nowMs;
    return closest;
  }

  public shouldSpeakAlert(pointId: string, nowMs = Date.now()): boolean {
    return this.lastAlertedId === pointId && nowMs - this.lastAlertedTs < 1200;
  }
}

export const blackspotMatcher = new BlackspotMatcher();
