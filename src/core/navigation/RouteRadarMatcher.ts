import { RadarPoint } from '../../data/radaresPT';
import { RouteCoordinate } from '../../types/state';
import { angleDifference, computeBearing, haversineMeters } from './GeoMath';

export interface RadarMatchResult {
  id: string;
  type: 'FIXED' | 'MOBILE' | 'AVERAGE_SPEED';
  distanceMeters: number;
  speedLimit: number;
  road: string;
  zoneLengthM?: number;
}

export class RouteRadarMatcher {
  constructor(private readonly radars: RadarPoint[]) {}

  public checkProximity(
    lat: number,
    lon: number,
    heading: number,
    _polyline?: RouteCoordinate[]
  ): RadarMatchResult | null {
    const pos: RouteCoordinate = { lat, lon };
    let closest: RadarMatchResult | null = null;
    let bestDist = Infinity;

    for (const radar of this.radars) {
      const radarPos: RouteCoordinate = { lat: radar.lat, lon: radar.lon };
      const dist = haversineMeters(pos, radarPos);
      if (dist > 950) continue;

      const bearingToRadar = computeBearing(pos, radarPos);
      const isAhead = angleDifference(heading, bearingToRadar) <= 55;
      const headingCompatible =
        radar.heading === undefined || angleDifference(heading, radar.heading) <= 50;

      if (isAhead && headingCompatible && dist < bestDist) {
        bestDist = dist;
        closest = {
          id: radar.id,
          type: radar.type,
          distanceMeters: dist,
          speedLimit: radar.speedLimit,
          road: radar.road,
          zoneLengthM: radar.zoneLengthM,
        };
      }
    }

    return closest;
  }
}
